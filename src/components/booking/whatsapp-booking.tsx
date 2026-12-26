import { prisma } from "@/lib/prisma";
import { bookingRequestModalities } from "@/lib/booking-request";
import { buildWhatsAppLink } from "@/lib/phone-utils";
import { shiftCalendarDate } from "@/lib/schedule";
import { toLocalDateString } from "@/lib/utils";
import { WhatsAppRequestForm } from "./whatsapp-request-form";

export async function WhatsAppBooking() {
  const [services, settings, site] = await Promise.all([
    prisma.service.findMany({ where: { isActive: true }, select: { id: true, name: true, durationMinutes: true, modality: true }, orderBy: { createdAt: "asc" } }),
    prisma.systemSettings.findUnique({ where: { id: "default" }, select: { timezone: true, defaultModality: true, maxBookingHorizonDays: true } }),
    prisma.siteSettings.findUnique({ where: { id: "default" }, select: { whatsappNumber: true, phone: true } }),
  ]);

  const today = toLocalDateString(new Date(), settings?.timezone || "America/Sao_Paulo");
  const choices = services.map(({ modality, ...service }) => ({
    ...service, modalities: bookingRequestModalities(modality, settings?.defaultModality ?? "BOTH"),
  })).filter((service) => service.modalities.length > 0);

  return <WhatsAppRequestForm services={choices} today={today}
    lastDay={shiftCalendarDate(today, settings?.maxBookingHorizonDays || 30)}
    contactReady={Boolean(buildWhatsAppLink(site?.whatsappNumber || site?.phone || ""))} />;
}
