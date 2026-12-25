import { prisma } from "@/lib/prisma";

export const ONLINE_PAYMENT_WINDOW_MINUTES = 30;
export const ONLINE_PAYMENT_WINDOW_MS = ONLINE_PAYMENT_WINDOW_MINUTES * 60 * 1000;

export const ONLINE_CHECKOUT_METHODS = [
  "INFINITEPAY",
  "MERCADO_PAGO",
  "PAGBANK",
] as const;

export function isOnlineCheckoutMethod(method?: string | null): boolean {
  if (!method) return false;
  return (ONLINE_CHECKOUT_METHODS as readonly string[]).includes(method);
}

export function getOnlinePaymentExpiresAt(createdAt: Date | string): Date {
  const base = createdAt instanceof Date ? createdAt : new Date(createdAt);
  return new Date(base.getTime() + ONLINE_PAYMENT_WINDOW_MS);
}

/**
 * Cancela automaticamente faturas online não pagas após 30 minutos
 * e libera o horário correspondente na agenda para outros pacientes.
 */
export async function expireStaleOnlinePayments(): Promise<number> {
  const cutoff = new Date(Date.now() - ONLINE_PAYMENT_WINDOW_MS);

  const now = new Date();
  const pending = {
    status: { in: ["PENDING", "REJECTED"] as ("PENDING" | "REJECTED")[] },
    keepsAppointmentReserved: false,
    method: { in: [...ONLINE_CHECKOUT_METHODS] },
    createdAt: { lt: cutoff },
  };
  const stalePayments = await prisma.payment.findMany({
    where: pending, select: { id: true, appointmentId: true }, take: 50,
  });
  if (!stalePayments.length) return 0;

  return prisma.$transaction(async (tx) => {
    let expired = 0;
    const appointmentIdsToCancel: string[] = [];
    for (const payment of stalePayments) {
      const changed = await tx.payment.updateMany({
        where: { ...pending, id: payment.id },
        data: { status: "CANCELLED", gatewayStatus: "EXPIRED_30M" },
      });
      if (changed.count) {
        expired += changed.count;
        if (payment.appointmentId) appointmentIdsToCancel.push(payment.appointmentId);
      }
    }

    if (appointmentIdsToCancel.length > 0) {
      await tx.appointment.updateMany({
        where: {
          id: { in: appointmentIdsToCancel },
          fixedScheduleId: null,
          status: { in: ["PENDING_CONFIRMATION", "CONFIRMED"] },
        },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancelledBy: "SYSTEM",
          cancellationReason:
            "Prazo de 30 minutos para conclusão do pagamento online expirado",
        },
      });
    }
    return expired;
  });
}
