import { z } from "zod";
import { normalizeWhatsAppNumber } from "@/lib/phone-utils";
import { formatBRL, formatDate, formatModality, formatTime } from "@/lib/utils";

export const bookingRequestDateSchema = z.string().date();
export const bookingRequestStartSchema = z.string().datetime();
export const bookingRequestModalitySchema = z.enum(["ONLINE", "PRESENTIAL"]);
const contactName = z.string().trim().min(3).max(120);
const contactPhone = z.string().trim().max(35).transform(normalizeWhatsAppNumber)
  .refine((phone) => /^\d{10,15}$/.test(phone));
const contactEmail = z.string().trim().email().max(254).transform((email) => email.toLowerCase()).optional();

export const newBookingRequestSchema = z.object({
  id: z.string().uuid(),
  fullName: contactName,
  phone: contactPhone,
  email: contactEmail,
  serviceId: z.string().min(1).max(191),
  modality: bookingRequestModalitySchema,
  date: bookingRequestDateSchema,
  startAt: bookingRequestStartSchema,
});

export const reviewBookingRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("decline") }),
  z.object({ action: z.literal("reschedule"), startAt: bookingRequestStartSchema }),
  z.object({
    action: z.literal("confirm"), startAt: bookingRequestStartSchema,
    patientId: z.string().min(1).max(191).optional(), createPatient: z.literal(true).optional(),
    newPatient: z.object({ fullName: contactName, phone: contactPhone, email: contactEmail }).optional(),
  }),
]).refine((command) => command.action !== "confirm" || (
  Boolean(command.patientId) !== Boolean(command.createPatient) && (!command.newPatient || command.createPatient)
));

export function bookingRequestModalities(service: string, clinic: string) {
  return bookingRequestModalitySchema.options.filter((value) =>
    (service === "BOTH" || service === value) && (clinic === "BOTH" || clinic === value)
  );
}

export function bookingRequestSummaryDetails(request: {
  id: string;
  modality: string;
  durationMinutes: number | null;
  priceCents: number | null;
}) {
  return [
    formatModality(request.modality),
    request.durationMinutes === null ? null : `${request.durationMinutes} min`,
    request.priceCents === null ? null : request.priceCents ? formatBRL(request.priceCents) : "Gratuito",
    `Código ${request.id.slice(0, 8).toUpperCase()}`,
  ].filter(Boolean).join(" · ");
}

export function formatBookingRequestWhatsAppMessage(request: {
  id: string;
  fullName: string;
  serviceName: string;
  requestedStartAt: Date;
  modality: string;
  durationMinutes: number | null;
  priceCents: number | null;
}, timezone: string) {
  const patient = request.fullName.replace(/\s+/g, " ").trim();
  const service = request.serviceName.replace(/\s+/g, " ").trim();
  const date = formatDate(request.requestedStartAt, timezone);
  const time = formatTime(request.requestedStartAt, timezone);
  const details = [
    "*Resumo da solicitação*",
    `*Paciente:* ${patient}`,
    `*Atendimento:* ${service}`,
    `*Data e horário:* ${date} às ${time}`,
    `*Formato:* ${formatModality(request.modality)}`,
  ];
  if (request.durationMinutes !== null) details.push(`*Duração:* ${request.durationMinutes} minutos`);
  if (request.priceCents !== null) details.push(`*Valor da sessão:* ${request.priceCents ? formatBRL(request.priceCents) : "Gratuito"}`);
  details.push(`*Código da solicitação:* ${request.id.slice(0, 8).toUpperCase()}`);

  return [
    "Olá! Vim pelo site e tenho interesse em agendar a consulta abaixo.",
    details.join("\n"),
    "Esse horário está disponível para confirmação? Aguardo o retorno. Obrigado!",
  ].join("\n\n");
}
