import { NextResponse } from "next/server";
import { registrationClientIp } from "@/lib/patient-registration-code";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { newBookingRequestSchema, bookingRequestModalities, bookingRequestSummaryDetails, formatBookingRequestWhatsAppMessage } from "@/lib/booking-request";
import { getAvailableSlotsForDate } from "@/lib/schedule";
import { isRestoreInProgress, RESTORE_MAINTENANCE_MESSAGE } from "@/lib/backup";
import { buildWhatsAppLink } from "@/lib/phone-utils";
import { toLocalDateString } from "@/lib/utils";
import { dispatchNotification } from "@/lib/notifications";

export async function POST(request: Request) {
  const rate = checkRateLimit("public-booking-request", registrationClientIp(request.headers), { windowMs: 60_000, max: 10 });
  if (!rate.allowed) {
    return NextResponse.json({ error: "Aguarde um minuto para tentar novamente." }, {
      status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) },
    });
  }

  const parsed = newBookingRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Confira o nome, os dados de contato e o horário selecionado." }, { status: 400 });
  const { id, fullName, phone, email, serviceId, modality, date, startAt } = parsed.data;

  try {
    if (await isRestoreInProgress()) return NextResponse.json({ error: RESTORE_MAINTENANCE_MESSAGE }, { status: 503 });
    const [site, settings, service, existing] = await Promise.all([
      prisma.siteSettings.findUnique({ where: { id: "default" }, select: { whatsappNumber: true, phone: true } }),
      prisma.systemSettings.findUnique({ where: { id: "default" }, select: { timezone: true, defaultModality: true, maxBookingHorizonDays: true } }),
      prisma.service.findUnique({
        where: { id: serviceId },
        select: { name: true, isActive: true, modality: true, durationMinutes: true, priceCents: true, isFree: true },
      }),
      prisma.bookingRequest.findUnique({ where: { id } }),
    ]);
    const timezone = settings?.timezone || "America/Sao_Paulo";
    const contact = site?.whatsappNumber || site?.phone;
    if (!contact || !buildWhatsAppLink(contact)) {
      return NextResponse.json({ error: "O WhatsApp do consultório está indisponível. Veja as outras formas de contato no site." }, { status: 503 });
    }

    let created = false;
    if (!existing) {
      if (!service?.isActive || !bookingRequestModalities(service.modality, settings?.defaultModality ?? "BOTH").includes(modality)) {
        return NextResponse.json({ error: "Este serviço ou modalidade não está mais disponível." }, { status: 409 });
      }
      const requested = new Date(startAt);
      const now = Date.now();
      const horizon = settings?.maxBookingHorizonDays || 30;
      if (requested.getTime() <= now || requested.getTime() > now + horizon * 86400000 || toLocalDateString(requested, timezone) !== date) {
        return NextResponse.json({ error: "Escolha uma data dentro do período disponível na agenda." }, { status: 400 });
      }
      const slots = await getAvailableSlotsForDate({ dateStr: date, serviceId, timezone });
      if (!slots.some((slot) => slot.startAt === startAt && slot.available)) {
        return NextResponse.json({ error: "Esse horário não está mais disponível. Escolha outro." }, { status: 409 });
      }

      try {
        await prisma.$transaction(async (tx) => {
          await tx.bookingRequest.create({
            data: {
              id, fullName, phone, email, serviceId, serviceName: service.name, modality, requestedStartAt: requested,
              durationMinutes: service.durationMinutes, priceCents: service.isFree ? 0 : service.priceCents,
            },
          });
          await tx.auditLog.create({ data: {
            userRole: "SYSTEM", action: "BOOKING_REQUEST_RECEIVED", resource: "BookingRequest", resourceId: id,
            details: JSON.stringify({ serviceName: service.name, startAt }),
          } });
        });
        created = true;
      } catch (error) {
        if ((error as { code?: string })?.code !== "P2002") throw error;
      }
    }

    const saved = await prisma.bookingRequest.findUniqueOrThrow({ where: { id } });
    if (saved.fullName !== fullName || saved.phone !== phone || saved.email !== (email ?? null) || saved.serviceId !== serviceId || saved.modality !== modality || saved.requestedStartAt.toISOString() !== startAt) {
      return NextResponse.json({ error: "Não foi possível recuperar essa solicitação. Atualize a página para começar novamente." }, { status: 409 });
    }
    if (created) {
      const admin = await prisma.adminAccount.findFirst({ select: { id: true } }).catch(() => null);
      if (admin) await dispatchNotification({
        recipientId: admin.id, recipientRole: "ADMIN", eventType: "ADMIN_BOOKING_REQUEST_RECEIVED",
        targetUrl: "/admin/solicitacoes", relatedEntityType: "BookingRequest", relatedEntityId: saved.id,
        vars: { patientName: saved.fullName, serviceName: saved.serviceName, date: saved.requestedStartAt, time: saved.requestedStartAt, timezone },
        appDetails: bookingRequestSummaryDetails(saved),
        idempotencyKey: `booking-request-received-${saved.id}`,
      });
    }
    const message = formatBookingRequestWhatsAppMessage(saved, timezone);
    return NextResponse.json({ whatsappUrl: buildWhatsAppLink(contact, message) }, { status: created ? 201 : 200 });
  } catch (error) {
    console.error("Erro ao registrar solicitação de agendamento:", (error as { code?: string })?.code || "INTERNAL");
    return NextResponse.json({ error: "Não foi possível registrar sua solicitação. Tente novamente." }, { status: 500 });
  }
}
