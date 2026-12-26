import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { isRestoreInProgress, RESTORE_MAINTENANCE_MESSAGE } from "@/lib/backup";
import { prisma } from "@/lib/prisma";
import { bookingRequestModalities, reviewBookingRequestSchema } from "@/lib/booking-request";
import { ensureFixedAppointmentsThrough, getAvailableSlotsForDate } from "@/lib/schedule";
import { expireStaleOnlinePayments } from "@/lib/payments/expiration";
import { appointmentInvoice } from "@/lib/appointment-payment";
import { provisionVideoMeeting } from "@/lib/video-provider";
import { toLocalDateString } from "@/lib/utils";

const idSchema = z.string().uuid();
const errors: Record<string, string> = {
  REQUEST_NOT_FOUND: "Solicitação não encontrada.",
  REQUEST_REVIEWED: "Essa solicitação já foi analisada. Atualize a lista.",
  SERVICE_UNAVAILABLE: "O serviço ou a modalidade da solicitação está indisponível.",
  SLOT_UNAVAILABLE: "Esse horário não está mais disponível. Selecione outra data ou horário.",
  PATIENT_UNAVAILABLE: "Selecione um paciente ativo para confirmar.",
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
          const patient = await tx.patient.findFirst({
            where: { id: command.patientId, isActive: true }, select: { id: true, fullName: true },
          });
          if (!patient) throw new Error("PATIENT_UNAVAILABLE");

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
      const details = JSON.stringify({ requestId: pending.id, previousStartAt: pending.proposedStartAt ?? pending.requestedStartAt, newStartAt: startAt });
      await tx.auditLog.create({
        data: {
          userId: admin.userId, userRole: "ADMIN",
          action: appointmentId ? "APPOINTMENT_CREATED" : status === "DECLINED" ? "BOOKING_REQUEST_DECLINED" : "BOOKING_REQUEST_RESCHEDULED",
          resource: appointmentId ? "Appointment" : "BookingRequest",
          resourceId: appointmentId ?? pending.id,
          details,
        },
      });
      return { status, appointmentId, proposedStartAt: startAt?.toISOString() };
    }, { isolationLevel: "Serializable" });

    return NextResponse.json(result);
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
