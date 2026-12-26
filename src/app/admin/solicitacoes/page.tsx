import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { shiftCalendarDate } from "@/lib/schedule";
import { toLocalDateString } from "@/lib/utils";
import { patientContactEmail } from "@/lib/patient-contact";
import { RequestQueue } from "./request-queue";

export const dynamic = "force-dynamic";

export default async function BookingRequestsPage() {
  await requireAdmin();
  const [requests, patients, settings] = await Promise.all([
    prisma.bookingRequest.findMany({
      where: { status: "PENDING" },
      orderBy: [{ requestedStartAt: "asc" }, { createdAt: "asc" }],
      select: {
        id: true, fullName: true, phone: true, email: true, serviceId: true, serviceName: true,
        durationMinutes: true, priceCents: true, modality: true, requestedStartAt: true, proposedStartAt: true,
      },
    }),
    prisma.patient.findMany({ where: { isActive: true }, select: { id: true, fullName: true, phone: true, email: true } }),
    prisma.systemSettings.findUnique({ where: { id: "default" }, select: { timezone: true, maxBookingHorizonDays: true } }),
  ]);
  const timezone = settings?.timezone || "America/Sao_Paulo";
  const today = toLocalDateString(new Date(), timezone);
  return <RequestQueue timezone={timezone} today={today} lastDay={shiftCalendarDate(today, settings?.maxBookingHorizonDays || 30)}
    patients={patients.map((patient) => ({ ...patient, email: patientContactEmail(patient.email) })).sort((a, b) => a.fullName.localeCompare(b.fullName, "pt-BR"))}
    requests={requests.map((item) => ({
      ...item,
      requestedStartAt: item.requestedStartAt.toISOString(),
      proposedStartAt: item.proposedStartAt?.toISOString() ?? null,
    }))} />;
}
