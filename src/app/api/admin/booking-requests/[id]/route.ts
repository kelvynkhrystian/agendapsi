import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { isRestoreInProgress, RESTORE_MAINTENANCE_MESSAGE } from "@/lib/backup";
import { prisma } from "@/lib/prisma";
import { bookingRequestModalities, bookingRequestSummaryDetails, reviewBookingRequestSchema } from "@/lib/booking-request";
import { ensureFixedAppointmentsThrough, getAvailableSlotsForDate } from "@/lib/schedule";
import { expireStaleOnlinePayments } from "@/lib/payments/expiration";
import { appointmentInvoice } from "@/lib/appointment-payment";
import { provisionVideoMeeting } from "@/lib/video-provider";
import { INTERNAL_PATIENT_EMAIL_SUFFIX, patientContactEmail } from "@/lib/patient-contact";
import { dispatchNotification } from "@/lib/notifications";
import { toLocalDateString } from "@/lib/utils";

const idSchema = z.string().uuid();
const errors: Record<string, string> = {
  REQUEST_NOT_FOUND: "Solicitação não encontrada.",
  REQUEST_REVIEWED: "Essa solicitação já foi analisada. Atualize a lista.",
  SERVICE_UNAVAILABLE: "O serviço ou a modalidade da solicitação está indisponível.",
  SLOT_UNAVAILABLE: "Esse horário não está mais disponível. Selecione outra data ou horário.",
  PATIENT_UNAVAILABLE: "Selecione um paciente ativo para confirmar.",
  PATIENT_EMAIL_IN_USE: "Esse e-mail já está cadastrado. Vincule o paciente existente ou informe outro e-mail.",
  P2034: "A agenda mudou durante a operação. Atualize os horários e tente novamente.",
};

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    if (await isRestoreInProgress()) return NextResponse.json({ error: RESTORE_MAINTENANCE_MESSAGE }, { status: 503 });
    const id = idSchema.safeParse((await params).id);
    const parsed = reviewBookingRequestSchema.safeParse(await request.json().catch(() => null));
    if (!id.success || !parsed.success) return NextResponse.json({ error: "Confira os dados da solicitação." }, { status: 400 });

    const command = parsed.data;
    const now = new Date();
    const settings = await prisma.systemSettings.findUnique({
      where: { id: "default" }, select: { timezone: true, maxBookingHorizonDays: true },
    });
    const timezone = settings?.timezone || "America/Sao_Paulo";
    const startAt = command.action === "decline" ? null : new Date(command.startAt);
    const date = startAt ? toLocalDateString(startAt, timezone) : null;
    if (startAt && date) {
      if (startAt <= now || startAt.getTime() > now.getTime() + (settings?.maxBookingHorizonDays || 30) * 86400000) {
        throw new Error("SLOT_UNAVAILABLE");
      }
      await expireStaleOnlinePayments();
      await ensureFixedAppointmentsThrough(date);
    }

    const result = await prisma.$transaction(async (tx) => {
      const pending = await tx.bookingRequest.findUnique({ where: { id: id.data }, include: { service: true } });
      if (!pending) throw new Error("REQUEST_NOT_FOUND");
      if (pending.status !== "PENDING") throw new Error("REQUEST_REVIEWED");
      const previousStartAt = pending.proposedStartAt ?? pending.requestedStartAt;
      let appointmentId: string | undefined;

      if (command.action !== "decline" && startAt && date) {
        const service = pending.service;
        const current = await tx.systemSettings.findUnique({ where: { id: "default" }, select: { defaultModality: true } });
        if (pending.modality === "BOTH" || !service?.isActive ||
          !bookingRequestModalities(service.modality, current?.defaultModality ?? "BOTH").includes(pending.modality)) {
          throw new Error("SERVICE_UNAVAILABLE");
        }

        const slots = await getAvailableSlotsForDate({
          dateStr: date, serviceId: service.id, timezone, respectMinNotice: false,
          fixedSchedule: { db: tx, now },
        });
        const slot = slots.find((candidate) => candidate.available && candidate.startAt === startAt.toISOString());
        if (!slot) throw new Error("SLOT_UNAVAILABLE");

        if (command.action === "confirm") {
          const contact = command.newPatient;
          const email = patientContactEmail(contact?.email);
          if (command.createPatient && email) {
            const [patientOwner, adminOwner] = await Promise.all([
              tx.patient.findUnique({ where: { email }, select: { id: true } }),
              tx.adminAccount.findUnique({ where: { email }, select: { id: true } }),
            ]);
            if (patientOwner || adminOwner) throw new Error("PATIENT_EMAIL_IN_USE");
          }
          const patient = command.createPatient
            ? await tx.patient.create({
                data: {
                  fullName: contact?.fullName ?? pending.fullName,
                  phone: contact?.phone ?? "",
                  email: email || randomUUID() + INTERNAL_PATIENT_EMAIL_SUFFIX,
                },
                select: { id: true, fullName: true },
              })
            : await tx.patient.findFirst({
                where: { id: command.patientId, isActive: true }, select: { id: true, fullName: true },
              });
          if (!patient) throw new Error("PATIENT_UNAVAILABLE");

          if (command.createPatient) {
            await tx.notification.create({ data: {
              recipientId: admin.userId, recipientRole: "ADMIN", eventType: "PATIENT_PROFILE_INCOMPLETE",
              title: "Completar cadastro do paciente",
              message: `Revise os dados e complete o perfil de ${patient.fullName}.`,
              targetUrl: `/admin/pacientes/${patient.id}/editar`,
              relatedEntityType: "Patient", relatedEntityId: patient.id,
            } });
            await tx.auditLog.create({ data: {
              userId: admin.userId, userRole: "ADMIN", action: "PATIENT_CREATED_BY_ADMIN",
              resource: "Patient", resourceId: patient.id, details: JSON.stringify({ requestId: pending.id }),
            } });
          }

          const appointment = await tx.appointment.create({
            data: {
              patientId: patient.id, serviceId: service.id, startAt, endAt: new Date(slot.endAt),
              modality: pending.modality, status: "CONFIRMED",
              payment: !service.isFree && service.priceCents > 0
                ? { create: appointmentInvoice(patient.id, service.priceCents) }
                : undefined,
            },
          });
          appointmentId = appointment.id;
          if (pending.modality === "ONLINE") {
            await provisionVideoMeeting({
              tx, appointmentId, patientName: patient.fullName, serviceName: service.name,
              startAt: appointment.startAt, endAt: appointment.endAt,
            });
          }
        }
      }

      const status = command.action === "confirm" ? "CONFIRMED" : command.action === "decline" ? "DECLINED" : "PENDING";
      const changed = await tx.bookingRequest.updateMany({
        where: { id: pending.id, status: "PENDING" },
        data: {
          status, appointmentId,
          ...(startAt ? { proposedStartAt: startAt } : {}),
          ...(status !== "PENDING" ? { reviewedAt: now } : {}),
        },
      });
      if (!changed.count) throw new Error("REQUEST_REVIEWED");
      const details = JSON.stringify({ appointmentId, serviceName: pending.serviceName, startAt: pending.requestedStartAt, previousStartAt, newStartAt: startAt });
      const audit = await tx.auditLog.create({
        data: {
          userId: admin.userId, userRole: "ADMIN",
          action: appointmentId ? "BOOKING_REQUEST_ACCEPTED" : status === "DECLINED" ? "BOOKING_REQUEST_DECLINED" : "BOOKING_REQUEST_RESCHEDULED",
          resource: "BookingRequest",
          resourceId: pending.id,
          details,
        },
      });
      return { status, appointmentId, proposedStartAt: startAt?.toISOString(), pending, auditId: audit.id };
    }, { isolationLevel: "Serializable" });

    const { pending, auditId, ...response } = result;
    const eventType = {
      confirm: "ADMIN_BOOKING_REQUEST_ACCEPTED",
      decline: "ADMIN_BOOKING_REQUEST_DECLINED",
      reschedule: "ADMIN_BOOKING_REQUEST_RESCHEDULED",
    }[command.action];
    const time = startAt ?? pending.proposedStartAt ?? pending.requestedStartAt;
    await dispatchNotification({
      recipientId: admin.userId, recipientRole: "ADMIN", eventType,
      targetUrl: response.appointmentId ? "/admin/agenda" : "/admin/solicitacoes",
      relatedEntityType: "BookingRequest", relatedEntityId: pending.id,
      vars: { patientName: pending.fullName, serviceName: pending.serviceName, date: time, time, timezone },
      appDetails: bookingRequestSummaryDetails(pending),
      idempotencyKey: `${eventType}-${command.action === "reschedule" ? auditId : pending.id}`,
    });
    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHORIZED" || message === "FORBIDDEN") {
      return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
    }
    const key = (error as { code?: string })?.code || message;
    if (errors[key]) return NextResponse.json({ error: errors[key] }, { status: key === "REQUEST_NOT_FOUND" ? 404 : 409 });
    console.error("Erro ao analisar solicitação:", (error as { code?: string })?.code || "INTERNAL");
    return NextResponse.json({ error: "Não foi possível atualizar a solicitação." }, { status: 500 });
  }
}
