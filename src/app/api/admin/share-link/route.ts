import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { patientContactEmail } from "@/lib/patient-contact";
import { hashPublicFormToken, pendingPublicFormStatuses, publicFormTokenSchema } from "@/lib/public-patient-forms";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { sendNotification } from "@/lib/notifications";

const idSchema = z.string().min(1).max(80);
const shareSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("form"), token: publicFormTokenSchema }),
  z.object({ kind: z.literal("meeting"), appointmentId: idSchema }),
]);

const headers = { "Cache-Control": "no-store" };

function respond(body: object, status = 200) {
  return NextResponse.json(body, { status, headers });
}

async function getMeeting(appointmentId: string) {
  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    select: {
      status: true, startAt: true, patientId: true,
      patient: { select: { email: true } },
      videoMeeting: { select: { provider: true, conferenceUrl: true } },
    },
  });
  if (!appointment || !["PENDING_CONFIRMATION", "CONFIRMED"].includes(appointment.status) || appointment.videoMeeting?.provider !== "GOOGLE_MEET") return null;
  try {
    const url = new URL(appointment.videoMeeting.conferenceUrl ?? "");
    if (url.origin !== "https://meet.google.com" || url.username || url.password || !/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/.test(url.pathname)) return null;
    return {
      link: url.origin + url.pathname,
      appointmentId,
      patientId: appointment.patientId,
      email: patientContactEmail(appointment.patient.email),
      startAt: appointment.startAt,
    };
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const admin = await getSession();
  if (admin?.role !== "ADMIN") return respond({ error: "Acesso restrito." }, 403);
  const parsed = idSchema.safeParse(request.nextUrl.searchParams.get("appointmentId"));
  if (!parsed.success) return respond({ error: "Agendamento inválido." }, 400);
  const meeting = await getMeeting(parsed.data);
  if (!meeting) return respond({ error: "Link do Google Meet indisponível." }, 404);
  return respond({ link: meeting.link, canEmail: Boolean(meeting.email) });
}

export async function POST(request: NextRequest) {
  const admin = await getSession();
  if (admin?.role !== "ADMIN") return respond({ error: "Acesso restrito." }, 403);
  const parsed = shareSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return respond({ error: "Selecione um link válido." }, 400);

  const data = parsed.data;
  const form = data.kind === "form" ? await prisma.patientFormAssignment.findFirst({
    where: {
      publicTokenHash: hashPublicFormToken(data.token),
      expiresAt: { gt: new Date() },
      status: { in: [...pendingPublicFormStatuses] },
    },
    select: { id: true, patientId: true, patient: { select: { email: true } } },
  }) : null;
  const meeting = data.kind === "meeting" ? await getMeeting(data.appointmentId) : null;
  if (!form && !meeting) return respond({ error: "Link indisponível." }, 404);

  const email = patientContactEmail(form?.patient.email ?? meeting?.email);
  if (!email) return respond({ error: "Cadastre um e-mail de contato para este paciente." }, 422);
  const subject = meeting ? "Link da sua consulta no Google Meet" : "Formulário do consultório";
  let message: string;
  if (meeting) {
    const settings = await prisma.systemSettings.findUnique({ where: { id: "default" }, select: { timezone: true } });
    const date = new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "short", timeStyle: "short", timeZone: settings?.timezone ?? "America/Sao_Paulo",
    }).format(meeting.startAt);
    message = `Acesse sua consulta de ${date} pelo Google Meet:\n\n${meeting.link}`;
  } else if (data.kind === "form") {
    const link = `${resolvePublicOrigin(request)}/responder/${data.token}`;
    message = `O consultório disponibilizou um formulário para você responder. O link é válido por até sete dias e permite apenas um envio.\n\n${link}`;
  } else {
    return respond({ error: "Link indisponível." }, 404);
  }

  const sent = await sendNotification({
    recipient: email, channel: "EMAIL", templateType: "APPOINTMENT_CREATED",
    patientId: form?.patientId ?? meeting?.patientId,
    relatedAppointmentId: meeting?.appointmentId,
    messageType: meeting ? "GOOGLE_MEET_LINK_SHARED" : "PUBLIC_FORM_LINK_SHARED",
    variables: {}, subject, customMessage: message, omitMessageFromLog: true,
  });
  if (!sent.success || sent.simulated) return respond({ error: "O e-mail não foi enviado. Você pode copiar o link." }, 502);

  await prisma.auditLog.create({
    data: {
      userId: admin.userId, userRole: admin.role,
      action: meeting ? "GOOGLE_MEET_LINK_SHARED" : "PUBLIC_FORM_LINK_SHARED",
      resource: meeting ? "Appointment" : "PatientFormAssignment",
      resourceId: meeting?.appointmentId ?? form?.id,
    },
  });
  return respond({ sent: true });
}
