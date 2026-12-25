import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { isRestoreInProgress, RESTORE_MAINTENANCE_MESSAGE } from "@/lib/backup";
import { prisma } from "@/lib/prisma";
import { assertWeeklyFixedScheduleAvailable, firstFixedDate, FixedScheduleConflict, FIXED_APPOINTMENT_WINDOW_DAYS, generateFixedAppointments, getFixedScheduleTimes, shiftCalendarDate } from "@/lib/schedule";
import { formatTime, toLocalDateString, zonedTimeToUtc } from "@/lib/utils";

const timeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const scheduleFields = z.object({
  patientId: z.string().min(1).max(191),
  serviceId: z.string().min(1).max(191),
  startsOn: z.string().date(),
  modality: z.enum(["PRESENTIAL", "ONLINE"]),
  billingFrequency: z.enum(["PER_SESSION", "WEEKLY", "MONTHLY"]),
});
const weeklySchedule = scheduleFields.extend({
  slots: z.array(z.object({ weekday: z.number().int().min(0).max(6), time: timeSchema })).min(1).max(7)
    .refine((slots) => new Set(slots.map((slot) => slot.weekday)).size === slots.length),
});
const createSchedule = z.union([weeklySchedule.strict(), scheduleFields.extend({ startTime: timeSchema }).strict()]);

const endSchedule = z.object({ id: z.string().min(1).max(191) });
const scheduleRelation = { patient: { select: { fullName: true } }, service: { select: { name: true } } } as const;
type ScheduleRow = Prisma.FixedScheduleGetPayload<{ include: typeof scheduleRelation }>;

function groupSchedules(rows: ScheduleRow[]) {
  const groups = new Map<string, ScheduleRow & { slots: { startsOn: string; startTime: string }[] }>();
  for (const row of rows) {
    const id = row.groupId ?? row.id;
    const group = groups.get(id) ?? { ...row, id, slots: [] };
    group.slots.push({ startsOn: row.startsOn, startTime: row.startTime });
    groups.set(id, group);
  }
  return [...groups.values()];
}

function errorResponse(error: unknown) {
  if (error instanceof FixedScheduleConflict) {
    const [year, month, day] = error.date.split("-");
    return NextResponse.json({ error: `O horário escolhido não está disponível em ${day}/${month}/${year}. Escolha outro horário.` }, { status: 409 });
  }
  const message = error instanceof Error ? error.message : "";
  if (message === "UNAUTHORIZED" || message === "FORBIDDEN") {
    return NextResponse.json({ error: "Acesso não autorizado." }, { status: message === "UNAUTHORIZED" ? 401 : 403 });
  }
  if (message === "CADASTRO_INDISPONIVEL" || message === "HORARIO_INVALIDO" || message === "MODALIDADE_INVALIDA") {
    const descriptions = {
      CADASTRO_INDISPONIVEL: "Selecione um paciente e um serviço ativos.",
      HORARIO_INVALIDO: "Escolha uma data e um horário futuros dentro dos próximos 12 meses.",
      MODALIDADE_INVALIDA: "A modalidade selecionada não está disponível para esse serviço.",
    };
    return NextResponse.json({ error: descriptions[message] }, { status: 400 });
  }
  if ((error as { code?: string } | null)?.code === "P2034") {
    return NextResponse.json({ error: "A agenda mudou durante a operação. Tente novamente." }, { status: 409 });
  }
  console.error("[fixed-schedules]", error);
  return NextResponse.json({ error: "Não foi possível atualizar os horários fixos." }, { status: 500 });
}

export async function GET() {
  try {
    await requireAdmin();
    const items = await prisma.fixedSchedule.findMany({
      where: { endedAt: null },
      include: scheduleRelation,
      orderBy: [{ startsOn: "asc" }, { startTime: "asc" }],
    });
    return NextResponse.json(groupSchedules(items));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (await isRestoreInProgress()) {
      return NextResponse.json({ error: RESTORE_MAINTENANCE_MESSAGE }, { status: 503 });
    }
    const parsed = createSchedule.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Confira os dados do horário fixo." }, { status: 400 });
    const input = parsed.data;
    const groupId = "slots" in input ? randomUUID() : null;
    const now = new Date();

    const created = await prisma.$transaction(async (tx) => {
      const [patient, service, settings] = await Promise.all([
        tx.patient.findFirst({ where: { id: input.patientId, isActive: true }, select: { id: true } }),
        tx.service.findFirst({ where: { id: input.serviceId, isActive: true } }),
        tx.systemSettings.findUnique({ where: { id: "default" }, select: { timezone: true } }),
      ]);
      if (!patient || !service) throw new Error("CADASTRO_INDISPONIVEL");
      if (service.modality !== "BOTH" && input.modality !== service.modality) throw new Error("MODALIDADE_INVALIDA");
      const timezone = settings?.timezone || "America/Sao_Paulo";
      const today = toLocalDateString(now, timezone);
      if (input.startsOn < today || input.startsOn > shiftCalendarDate(today, 365)) {
        throw new Error("HORARIO_INVALIDO");
      }
      const dates = "slots" in input
        ? input.slots.map(({ weekday, time }) => ({
            startsOn: firstFixedDate(input.startsOn, weekday, time, timezone, now),
            startTime: time,
          }))
        : [{ startsOn: input.startsOn, startTime: input.startTime }];
      const rows: ScheduleRow[] = [];
      for (const date of dates.sort((a, b) => a.startsOn.localeCompare(b.startsOn))) {
        const start = zonedTimeToUtc(date.startsOn, date.startTime, timezone);
        if (start <= now || formatTime(start, timezone) !== date.startTime) throw new Error("HORARIO_INVALIDO");
        await assertWeeklyFixedScheduleAvailable(tx, { ...date, timezone, durationMinutes: service.durationMinutes, service });
        if ("slots" in input) {
          await getFixedScheduleTimes({
            db: tx, startsOn: date.startsOn, serviceId: service.id, timezone, now, requiredTime: date.startTime,
          });
        }
        const rule = await tx.fixedSchedule.create({
          data: {
            ...date,
            groupId,
            patientId: patient.id,
            serviceId: service.id,
            nextOn: date.startsOn,
            timezone,
            durationMinutes: service.durationMinutes,
            modality: input.modality,
            billingFrequency: input.billingFrequency,
          },
          include: { ...scheduleRelation, service: { select: { name: true, bufferMinutes: true, priceCents: true, isFree: true } } },
        });
        await generateFixedAppointments(tx, rule, shiftCalendarDate(date.startsOn, FIXED_APPOINTMENT_WINDOW_DAYS), now, true);
        rows.push(rule);
      }
      await tx.auditLog.create({
        data: {
          userId: admin.userId, userRole: "ADMIN", action: "FIXED_SCHEDULE_CREATED", resource: "FixedSchedule",
          resourceId: groupId ?? rows[0].id,
          details: JSON.stringify({ scheduleIds: rows.map((row) => row.id) }),
        },
      });
      return groupSchedules(rows)[0];
    }, { isolationLevel: "Serializable", timeout: 30000 });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireAdmin();
    if (await isRestoreInProgress()) {
      return NextResponse.json({ error: RESTORE_MAINTENANCE_MESSAGE }, { status: 503 });
    }
    const parsed = endSchedule.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Horário fixo inválido." }, { status: 400 });
    const id = parsed.data.id;
    const now = new Date();
    const ended = await prisma.$transaction(async (tx) => {
      const rules = await tx.fixedSchedule.findMany({
        where: { endedAt: null, OR: [{ id, groupId: null }, { groupId: id }] },
        select: { id: true },
      });
      if (!rules.length) return false;
      const ids = rules.map((rule) => rule.id);
      await tx.fixedSchedule.updateMany({ where: { id: { in: ids } }, data: { endedAt: now } });
      const unissuedInvoice = {
        keepsAppointmentReserved: true, status: "PENDING", gatewayProvider: null, checkoutUrl: null,
      } satisfies Prisma.PaymentWhereInput;
      const disposableAppointments = await tx.appointment.findMany({
        where: {
          fixedScheduleId: { in: ids }, startAt: { gt: now }, status: "CONFIRMED", clinicalRecord: null,
          OR: [{ payment: null }, { payment: unissuedInvoice }],
        },
        select: { id: true },
      });
      const appointmentIds = disposableAppointments.map((item) => item.id);
      await tx.payment.updateMany({
        where: { appointmentId: { in: appointmentIds }, ...unissuedInvoice },
        data: { status: "CANCELLED" },
      });
      await tx.appointment.updateMany({
        where: { id: { in: appointmentIds } },
        data: { status: "CANCELLED", cancelledAt: now, cancelledBy: admin.userId, cancellationReason: "Horário fixo encerrado" },
      });
      await tx.auditLog.create({
        data: {
          userId: admin.userId, userRole: "ADMIN", action: "FIXED_SCHEDULE_ENDED", resource: "FixedSchedule",
          resourceId: id, details: JSON.stringify({ scheduleIds: ids }),
        },
      });
      return true;
    }, { isolationLevel: "Serializable" });
    if (!ended) return NextResponse.json({ error: "Horário fixo ativo não encontrado." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
