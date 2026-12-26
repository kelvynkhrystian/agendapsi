import { z } from "zod";
import { normalizeWhatsAppNumber } from "@/lib/phone-utils";

export const bookingRequestDateSchema = z.string().date();
export const bookingRequestStartSchema = z.string().datetime();
export const bookingRequestModalitySchema = z.enum(["ONLINE", "PRESENTIAL"]);

export const newBookingRequestSchema = z.object({
  id: z.string().uuid(),
  fullName: z.string().trim().min(3).max(120),
  phone: z.string().trim().max(35).transform(normalizeWhatsAppNumber)
    .refine((phone) => /^\d{10,15}$/.test(phone)),
  serviceId: z.string().min(1).max(191),
  modality: bookingRequestModalitySchema,
  date: bookingRequestDateSchema,
  startAt: bookingRequestStartSchema,
});

export const reviewBookingRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("decline") }),
  z.object({ action: z.literal("reschedule"), startAt: bookingRequestStartSchema }),
  z.object({ action: z.literal("confirm"), startAt: bookingRequestStartSchema, patientId: z.string().min(1).max(191) }),
]);

export function bookingRequestModalities(service: string, clinic: string) {
  return bookingRequestModalitySchema.options.filter((value) =>
    (service === "BOTH" || service === value) && (clinic === "BOTH" || clinic === value)
  );
}
