import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { appointmentInvoice, canCollectAppointmentPayment } from "@/lib/appointment-payment";
import { isRestoreInProgress, RESTORE_MAINTENANCE_MESSAGE } from "@/lib/backup";
import { prisma } from "@/lib/prisma";

const paramsSchema = z.object({ id: z.string().min(1).max(191) });
const openStatuses = ["PENDING", "REJECTED"] as const;

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth();
    if (await isRestoreInProgress()) return NextResponse.json({ error: RESTORE_MAINTENANCE_MESSAGE }, { status: 503 });
    const parsed = paramsSchema.safeParse(await params);
    if (!parsed.success) return NextResponse.json({ error: "Agendamento inválido." }, { status: 400 });
    const { id } = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      const appointment = await tx.appointment.findFirst({
        where: { id, ...(session.role === "PATIENT" ? { patientId: session.userId } : {}) },
        select: {
          patientId: true, status: true, packageId: true,
          service: { select: { priceCents: true, isFree: true } },
          payment: { select: { id: true, status: true, amountCents: true, keepsAppointmentReserved: true } },
        },
      });
      if (!appointment) return "missing";
      if ((!appointment.payment && appointment.packageId) || !canCollectAppointmentPayment(appointment)) return "closed";

      const payment = appointment.payment ?? await tx.payment.upsert({
        where: { appointmentId: id },
        create: { appointmentId: id, ...appointmentInvoice(appointment.patientId, appointment.service.priceCents) },
        update: {},
        select: { id: true, status: true, amountCents: true, keepsAppointmentReserved: true },
      });
      if (!openStatuses.some((status) => status === payment.status)) return "closed";
      // O link gerado a partir de uma consulta existente não controla sua reserva.
      if (!payment.keepsAppointmentReserved && appointment.status !== "PENDING_CONFIRMATION") {
        const updated = await tx.payment.updateMany({
          where: { id: payment.id, status: { in: [...openStatuses] } },
          data: { keepsAppointmentReserved: true },
        });
        if (!updated.count) return "closed";
      }
      return { id: payment.id, status: payment.status, amountCents: payment.amountCents };
    }, { isolationLevel: "Serializable" });

    if (result === "missing") return NextResponse.json({ error: "Consulta não encontrada." }, { status: 404 });
    if (result === "closed") return NextResponse.json({ error: "Esta consulta não possui uma cobrança em aberto." }, { status: 409 });
    return NextResponse.json({ payment: result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Faça login para continuar." }, { status: 401 });
    }
    if ((error as { code?: string } | null)?.code === "P2034") {
      return NextResponse.json({ error: "A cobrança foi alterada. Tente novamente." }, { status: 409 });
    }
    console.error("Erro ao preparar cobrança da consulta:", error);
    return NextResponse.json({ error: "Não foi possível preparar a cobrança." }, { status: 500 });
  }
}
