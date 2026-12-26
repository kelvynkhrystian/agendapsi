import { NextResponse } from "next/server";
import { registrationClientIp } from "@/lib/patient-registration-code";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { newBookingRequestSchema, bookingRequestModalities } from "@/lib/booking-request";
import { getAvailableSlotsForDate } from "@/lib/schedule";
import { isRestoreInProgress, RESTORE_MAINTENANCE_MESSAGE } from "@/lib/backup";
import { buildWhatsAppLink } from "@/lib/phone-utils";
import { formatDate, formatTime, toLocalDateString } from "@/lib/utils";

export async function POST(request: Request) {
  const rate = checkRateLimit("public-booking-request", registrationClientIp(request.headers), { windowMs: 60_000, max: 10 });
  if (!rate.allowed) {
    return NextResponse.json({ error: "Aguarde um minuto para tentar novamente." }, {
      status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) },
    });
  }

  const parsed = newBookingRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Confira o nome, o telefone e o horário selecionado." }, { status: 400 });
  const { id, fullName, phone, serviceId, modality, date, startAt } = parsed.data;

  try {
    if (await isRestoreInProgress()) return NextResponse.json({ error: RESTORE_MAINTENANCE_MESSAGE }, { status: 503 });
    const [site, settings, service, existing] = await Promise.all([
      prisma.siteSettings.findUnique({ where: { id: "default" }, select: { whatsappNumber: true, phone: true } }),
      prisma.systemSettings.findUnique({ where: { id: "default" }, select: { timezone: true, defaultModality: true, maxBookingHorizonDays: true } }),
      prisma.service.findUnique({ where: { id: serviceId }, select: { name: true, isActive: true, modality: true } }),
      prisma.bookingRequest.findUnique({ where: { id } }),
    ]);
    const timezone = settings?.timezone || "America/Sao_Paulo";
    const contact = site?.whatsappNumber || site?.phone;
    if (!contact || !buildWhatsAppLink(contact)) {
      return NextResponse.json({ error: "O WhatsApp do consultório está indisponível. Veja as outras formas de contato no site." }, { status: 503 });
    }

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

      await prisma.bookingRequest.create({
        data: { id, fullName, phone, serviceId, serviceName: service.name, modality, requestedStartAt: requested },
      }).catch((error: unknown) => {
        if ((error as { code?: string })?.code !== "P2002") throw error;
      });
    }

    const saved = await prisma.bookingRequest.findUniqueOrThrow({ where: { id } });
    if (saved.fullName !== fullName || saved.phone !== phone || saved.serviceId !== serviceId || saved.modality !== modality || saved.requestedStartAt.toISOString() !== startAt) {
      return NextResponse.json({ error: "Não foi possível recuperar essa solicitação. Atualize a página para começar novamente." }, { status: 409 });
    }
    const message = `Olá! Fiz uma solicitação pelo site para ${formatDate(saved.requestedStartAt, timezone)} às ${formatTime(saved.requestedStartAt, timezone)}. Código: ${id.slice(0, 8).toUpperCase()}. Aguardo a confirmação.`;
    return NextResponse.json({ whatsappUrl: buildWhatsAppLink(contact, message) }, { status: existing ? 200 : 201 });
  } catch (error) {
    console.error("Erro ao registrar solicitação de agendamento:", (error as { code?: string })?.code || "INTERNAL");
    return NextResponse.json({ error: "Não foi possível registrar sua solicitação. Tente novamente." }, { status: 500 });
  }
}
