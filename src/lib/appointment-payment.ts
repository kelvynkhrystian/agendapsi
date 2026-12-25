import type { Prisma } from "@prisma/client";

export function isAppointmentPaymentOutstanding(payment?: { amountCents: number; status: string } | null) {
  return Boolean(payment && payment.amountCents > 0 && payment.status !== "APPROVED");
}

export const billableAppointmentStatuses = ["PENDING_CONFIRMATION", "CONFIRMED", "COMPLETED"] as const;

export function canCollectAppointmentPayment(appointment: {
  status: string;
  service: { priceCents?: number; isFree?: boolean };
  payment?: { status: string; amountCents: number } | null;
}) {
  const { status, service, payment } = appointment;
  if (!billableAppointmentStatuses.some((value) => value === status)) return false;
  return payment
    ? payment.amountCents > 0 && (payment.status === "PENDING" || payment.status === "REJECTED")
    : !service.isFree && (service.priceCents ?? 0) > 0;
}

export function appointmentInvoice(patientId: string, amountCents: number) {
  return {
    patientId,
    amountCents,
    status: "PENDING",
    method: "IN_PERSON",
    isSimulated: false,
    keepsAppointmentReserved: true,
  } as const;
}

export function allowsAutomaticConfirmation(policy: string) {
  return policy === "AUTOMATIC" || policy === "UPON_PAYMENT";
}

export async function confirmAppointmentAfterPayment(tx: Prisma.TransactionClient, appointmentId: string) {
  await tx.appointment.updateMany({
    where: {
      id: appointmentId,
      status: "PENDING_CONFIRMATION",
      service: { confirmationPolicy: { in: ["AUTOMATIC", "UPON_PAYMENT"] } },
    },
    data: { status: "CONFIRMED" },
  });
}
