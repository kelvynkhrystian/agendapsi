import { prisma } from "./prisma";
import type { FixedSchedule, Prisma } from "@prisma/client";
import { expireStaleOnlinePayments } from "./payments/expiration";
import { provisionVideoMeeting } from "./video-provider";
import { toLocalDateString, zonedTimeToUtc, formatTime } from "./utils";
import { appointmentInvoice } from "./appointment-payment";

export interface TimeSlot {
  startAt: string; // ISO string
  endAt: string;   // ISO string
  formattedTime: string; // "14:00"
  available: boolean;
  reason?: string;
}

/**
 * Verifica se dois intervalos no tempo colidem (incluindo buffer)
 * [startA, endA) colide com [startB, endB) se startA < endB e endA > startB
 */
export function intervalsOverlap(
  startA: Date,
  endA: Date,
  startB: Date,
  endB: Date
): boolean {
  return startA.getTime() < endB.getTime() && endA.getTime() > startB.getTime();
}

/**
 * Adiciona minutos a uma data
 */
export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60000);
}

/**
 * Resolve o buffer efetivo do serviço considerando o padrão global
 */
export function resolveBufferMinutes(
  serviceBufferMinutes?: number | null,
  defaultBufferMinutes: number = 10
): number {
  return typeof serviceBufferMinutes === "number" && serviceBufferMinutes > 0
    ? serviceBufferMinutes
    : defaultBufferMinutes;
}

export function shiftCalendarDate(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function firstFixedDate(
  startsOn: string,
  weekday: number,
  time: string,
  timezone: string,
  now: Date,
): string {
  const startWeekday = new Date(`${startsOn}T12:00:00Z`).getUTCDay();
  const first = shiftCalendarDate(startsOn, (weekday - startWeekday + 7) % 7);
  return zonedTimeToUtc(first, time, timezone) <= now ? shiftCalendarDate(first, 7) : first;
}

type FixedScheduleWithBuffer = FixedSchedule & { service: { bufferMinutes: number; priceCents: number; isFree: boolean } };

export class FixedScheduleConflict extends Error {
  constructor(readonly date: string) {
    super("HORARIO_FIXO_OCUPADO");
  }
}

export const FIXED_APPOINTMENT_WINDOW_DAYS = 49;

export async function assertWeeklyFixedScheduleAvailable(
  tx: Prisma.TransactionClient,
  rule: Pick<FixedScheduleWithBuffer, "startsOn" | "startTime" | "timezone" | "durationMinutes" | "service">,
) {
  const isFree = await getWeeklyFixedScheduleCheck(tx, rule.timezone);
  if (!isFree(rule)) throw new FixedScheduleConflict(rule.startsOn);
}

export async function getWeeklyFixedScheduleCheck(tx: Prisma.TransactionClient, timezone: string) {
  const [settings, rules] = await Promise.all([
    tx.systemSettings.findUnique({ where: { id: "default" }, select: { defaultBufferMinutes: true } }),
    tx.fixedSchedule.findMany({
      where: { endedAt: null, timezone, patient: { isActive: true }, service: { isActive: true } },
      include: { service: { select: { bufferMinutes: true } } },
    }),
  ]);
  const defaultBuffer = settings?.defaultBufferMinutes ?? 10;
  const minutesInWeek = 7 * 24 * 60;
  const anchor = (entry: Pick<FixedSchedule, "startsOn" | "startTime">) => {
    const weekday = new Date(`${entry.startsOn}T12:00:00Z`).getUTCDay();
    const [hour, minute] = entry.startTime.split(":").map(Number);
    return new Date((weekday * 1440 + hour * 60 + minute) * 60000);
  };
  const intervals = rules.flatMap((existing) => {
    const otherStart = anchor(existing);
    const otherDuration = existing.durationMinutes + resolveBufferMinutes(existing.service.bufferMinutes, defaultBuffer);
    return [-minutesInWeek, 0, minutesInWeek].map((weekOffset) => {
      const start = addMinutes(otherStart, weekOffset);
      return { start, end: addMinutes(start, otherDuration) };
    });
  });
  return (rule: Pick<FixedScheduleWithBuffer, "startsOn" | "startTime" | "durationMinutes" | "service">) => {
    const start = anchor(rule);
    const end = addMinutes(start, rule.durationMinutes + resolveBufferMinutes(rule.service.bufferMinutes, defaultBuffer));
    return !intervals.some((other) => intervalsOverlap(start, end, other.start, other.end));
  };
}

export async function generateFixedAppointments(
  tx: Prisma.TransactionClient,
  rule: FixedScheduleWithBuffer,
  through: string,
  now: Date,
  rejectConflicts = false,
) {
  const today = toLocalDateString(now, rule.timezone);
  let nextOn = rule.nextOn;
  if (nextOn < today) {
    const elapsedDays = (Date.parse(today) - Date.parse(nextOn)) / 86400000;
    nextOn = shiftCalendarDate(nextOn, Math.ceil(elapsedDays / 7) * 7);
  }

  const [settings, serviceBuffers] = await Promise.all([
    tx.systemSettings.findUnique({ where: { id: "default" }, select: { defaultBufferMinutes: true } }),
    tx.service.aggregate({ _max: { bufferMinutes: true } }),
  ]);
  const defaultBuffer = settings?.defaultBufferMinutes ?? 10;
  const maxBuffer = Math.max(serviceBuffers._max.bufferMinutes ?? 0, defaultBuffer);
  const ruleBuffer = resolveBufferMinutes(rule.service.bufferMinutes, defaultBuffer);

  for (; nextOn <= through; nextOn = shiftCalendarDate(nextOn, 7)) {
    const startAt = zonedTimeToUtc(nextOn, rule.startTime, rule.timezone);
    if (startAt <= now) continue;
    const endAt = addMinutes(startAt, rule.durationMinutes);
    const bufferedEnd = addMinutes(endAt, ruleBuffer);
    const window = { startAt: { lt: bufferedEnd }, endAt: { gt: addMinutes(startAt, -maxBuffer) } };
    const fields = { startAt: true, endAt: true, service: { select: { bufferMinutes: true } } } as const;
    const [appointments, holds] = await Promise.all([
      tx.appointment.findMany({ where: { ...window, status: { notIn: ["CANCELLED", "LATE_CANCELLED"] } }, select: fields }),
      tx.appointmentHold.findMany({ where: { ...window, expiresAt: { gt: now } }, select: fields }),
    ]);
    const occupied = [...appointments, ...holds].some((entry) => intervalsOverlap(
      startAt, bufferedEnd, entry.startAt,
      addMinutes(entry.endAt, resolveBufferMinutes(entry.service.bufferMinutes, defaultBuffer)),
    ));
    if (occupied) {
      if (rejectConflicts) throw new FixedScheduleConflict(nextOn);
      await tx.auditLog.create({ data: {
        action: "FIXED_APPOINTMENT_SKIPPED",
        resource: "FixedSchedule",
        resourceId: rule.id,
        details: JSON.stringify({ date: nextOn, reason: "HORARIO_OCUPADO" }),
      } });
      continue;
    }

    await tx.appointment.create({ data: {
      fixedScheduleId: rule.id,
      patientId: rule.patientId,
      serviceId: rule.serviceId,
      startAt,
      endAt,
      modality: rule.modality,
      status: "CONFIRMED",
      ...(rule.billingFrequency === "PER_SESSION" && !rule.service.isFree && rule.service.priceCents > 0
        ? { payment: { create: appointmentInvoice(rule.patientId, rule.service.priceCents) } }
        : {}),
    } });
  }

  await tx.fixedSchedule.update({ where: { id: rule.id }, data: { nextOn } });
}

/** Preenche as ocorrências até a data consultada, com transações concorrentes serializadas. */
export async function ensureFixedAppointmentsThrough(through: string) {
  const now = new Date();
  const maxDate = shiftCalendarDate(now.toISOString().slice(0, 10), 366);
  if (through > maxDate) return;
  const where = { endedAt: null, nextOn: { lte: through }, patient: { isActive: true }, service: { isActive: true } };
  const pending = await prisma.fixedSchedule.findMany({ where, select: { id: true } });
  for (const { id } of pending) {
    for (let attempt = 0; ; attempt++) {
      try {
        await prisma.$transaction(async (tx) => {
          const rule = await tx.fixedSchedule.findFirst({ where: { id, ...where }, include: { service: { select: { bufferMinutes: true, priceCents: true, isFree: true } } } });
          if (rule) await generateFixedAppointments(tx, rule, through, now);
        }, { isolationLevel: "Serializable", timeout: 20000 });
        break;
      } catch (error) {
        if ((error as { code?: string }).code !== "P2034" || attempt >= 2) throw error;
      }
    }
  }
}

/**
 * Calcula os horários disponíveis em uma determinada data para um determinado serviço
 */
export async function getAvailableSlotsForDate({
  dateStr, // "YYYY-MM-DD"
  serviceId,
  timezone = "America/Sao_Paulo",
  excludeAppointmentId,
  respectMinNotice = true,
  fixedSchedule,
}: {
  dateStr: string;
  serviceId: string;
  timezone?: string;
  excludeAppointmentId?: string;
  respectMinNotice?: boolean;
  fixedSchedule?: { db: Prisma.TransactionClient; now: Date };
}): Promise<TimeSlot[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error("DATA_INVALIDA");
  }

  const db = fixedSchedule?.db ?? prisma;
  const service = await db.service.findUnique({
    where: { id: serviceId },
  });

  if (!service || !service.isActive) {
    throw new Error("SERVICO_INATIVO_OU_INEXISTENTE");
  }

  const settings = await db.systemSettings.findUnique({
    where: { id: "default" },
  });

  const now = fixedSchedule?.now ?? new Date();
  const safeTz = timezone || settings?.timezone || "America/Sao_Paulo";
  if (!fixedSchedule) await ensureFixedAppointmentsThrough(dateStr);
  const minNoticeHours =
    typeof settings?.minBookingNoticeHours === "number"
      ? settings.minBookingNoticeHours
      : 24;
  const maxHorizonDays =
    typeof settings?.maxBookingHorizonDays === "number"
      ? settings.maxBookingHorizonDays
      : 30;

  const minBookingTime = new Date(now.getTime() + minNoticeHours * 3600000);
  const maxBookingTime =
    maxHorizonDays > 0
      ? new Date(now.getTime() + maxHorizonDays * 86400000)
      : null;

  // Monta início e fim do dia no timezone informado
  // dateStr é "YYYY-MM-DD"
  const targetDayStart = zonedTimeToUtc(dateStr, "00:00", safeTz);
  const targetDayEnd = new Date(targetDayStart.getTime() + 86400000 - 1);

  // Verifica dia da semana (0 = Domingo ... 6 = Sábado) de forma independente do fuso do servidor
  const [year, month, day] = dateStr.split("-").map(Number);
  const dayOfWeek = new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).getUTCDay();

  // 1. Busca disponibilidade semanal configurada e ordena horários em memória após descriptografia
  const weeklyRules = await db.weeklyAvailability.findMany({
    where: {
      dayOfWeek,
      isActive: true,
    },
  });
  // 2. Busca aberturas e bloqueios (pontuais, faixas de datas e recorrência anual)
  // Utiliza margem de 24h para contemplar datas salvas em UTC puro (00:00Z) ou no timezone do sistema
  const queryStart = new Date(targetDayStart.getTime() - 86400000);
  const queryEnd = new Date(targetDayEnd.getTime() + 86400000);

  const candidateExceptions = await db.availabilityException.findMany({
    where: {
      OR: [
        {
          endDate: null,
          date: { gte: queryStart, lte: queryEnd },
        },
        {
          date: { lte: queryEnd },
          endDate: { gte: queryStart },
        },
        {
          isYearlyRecurring: true,
        },
      ],
    },
  });

  const exceptions = candidateExceptions.filter((exc) => {
    if (exc.isYearlyRecurring) {
      const excStartMonth = exc.date.getUTCMonth() + 1;
      const excStartDay = exc.date.getUTCDate();
      if (!exc.endDate) {
        return excStartMonth === month && excStartDay === day;
      } else {
        const excEndMonth = exc.endDate.getUTCMonth() + 1;
        const excEndDay = exc.endDate.getUTCDate();
        const targetMMDD = month * 100 + day;
        const startMMDD = excStartMonth * 100 + excStartDay;
        const endMMDD = excEndMonth * 100 + excEndDay;
        if (startMMDD <= endMMDD) {
          return targetMMDD >= startMMDD && targetMMDD <= endMMDD;
        } else {
          return targetMMDD >= startMMDD || targetMMDD <= endMMDD;
        }
      }
    }
    const resolveCalendarDateStr = (d: Date): string => {
      // Se salvo como meia-noite UTC (00:00:00.000Z), preserva a data base UTC
      if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0) {
        return d.toISOString().slice(0, 10);
      }
      return toLocalDateString(d, safeTz);
    };

    const excStartDateStr = resolveCalendarDateStr(exc.date);
    const excEndDateStr = exc.endDate ? resolveCalendarDateStr(exc.endDate) : excStartDateStr;

    return dateStr >= excStartDateStr && dateStr <= excEndDateStr;
  });

  const blockedPeriods = exceptions.filter((exception) => exception.isBlocked);
  if (blockedPeriods.some((exception) => !exception.startTime && !exception.endTime)) return [];

  const workingPeriods = weeklyRules.map(({ startTime, endTime }) => ({ startTime, endTime }));
  for (const { isBlocked, startTime, endTime } of exceptions) {
    if (!isBlocked && startTime && endTime) workingPeriods.push({ startTime, endTime });
  }
  if (workingPeriods.length === 0) return [];

  // Libera horários de pagamentos online expirados (> 30 min) antes de calcular slots livres
  if (!fixedSchedule) await expireStaleOnlinePayments().catch(() => {});

  // 3. Busca agendamentos existentes no entorno do dia que não estejam cancelados
  const existingAppointments = await db.appointment.findMany({
    where: {
      startAt: { lt: new Date(targetDayEnd.getTime() + 86400000) },
      endAt: { gt: new Date(targetDayStart.getTime() - 86400000) },
      status: {
        notIn: ["CANCELLED", "LATE_CANCELLED"],
      },
      ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
    },
    include: {
      service: {
        select: { bufferMinutes: true },
      },
    },
  });

  // 4. Busca holds (reservas temporárias não expiradas)
  const activeHolds = await db.appointmentHold.findMany({
    where: {
      expiresAt: { gt: now },
      startAt: { lt: fixedSchedule ? queryEnd : targetDayEnd },
      endAt: { gt: fixedSchedule ? queryStart : targetDayStart },
    },
    include: { service: { select: { bufferMinutes: true } } },
  });

  const slots = new Map<string, TimeSlot>();
  const duration = service.durationMinutes;
  const defaultBuffer = settings?.defaultBufferMinutes ?? 10;
  const buffer = resolveBufferMinutes(service.bufferMinutes, defaultBuffer);
  const totalSlotDuration = duration + buffer;

  // Itera sobre as faixas de horário de trabalho do dia
  for (const rule of workingPeriods) {
    // Constrói objeto Date em UTC convertendo a hora local no timezone da clínica
    const periodStart = zonedTimeToUtc(dateStr, rule.startTime, safeTz);
    const periodEnd =
      rule.endTime === "24:00" || rule.endTime === "23:59"
        ? new Date(targetDayStart.getTime() + 86400000)
        : zonedTimeToUtc(dateStr, rule.endTime, safeTz);

    let currentCursor = new Date(periodStart);

    while (addMinutes(currentCursor, duration) <= periodEnd) {
      const slotStart = new Date(currentCursor);
      const slotEnd = addMinutes(slotStart, duration);
      // Para fins de colisão com o próximo, considera o buffer do serviço
      const slotEndWithBuffer = addMinutes(slotStart, totalSlotDuration);

      let isAvailable = true;
      let reason: string | undefined;

      // Impede seleção de horários no passado
      if (slotStart <= now) {
        isAvailable = false;
        reason = "Horário já encerrado ou no passado";
      }

      // Valida antecedência mínima quando aplicável (apenas se minNoticeHours > 0)
      if (isAvailable && respectMinNotice && minNoticeHours > 0 && slotStart < minBookingTime) {
        isAvailable = false;
        reason = "Antecedência mínima necessária não atingida";
      }

      // Valida horizonte máximo
      if (isAvailable && !fixedSchedule && maxBookingTime && slotStart > maxBookingTime) {
        isAvailable = false;
        reason = "Data além do horizonte máximo de agendamento";
      }

      // Valida colisão com exceções parciais
      if (isAvailable) {
        for (const exc of blockedPeriods) {
          if (exc.startTime && exc.endTime) {
            const excStart = zonedTimeToUtc(dateStr, exc.startTime, safeTz);
            const excEnd = zonedTimeToUtc(dateStr, exc.endTime, safeTz);

            if (intervalsOverlap(slotStart, slotEndWithBuffer, excStart, excEnd)) {
              isAvailable = false;
              reason = exc.reason || "Horário bloqueado";
              break;
            }
          }
        }
      }

      // Valida colisão com consultas existentes (levando em conta buffers)
      if (isAvailable) {
        for (const appt of existingAppointments) {
          const apptBuffer = resolveBufferMinutes(appt.service?.bufferMinutes, defaultBuffer);
          const apptEndWithBuffer = addMinutes(appt.endAt, apptBuffer);

          if (intervalsOverlap(slotStart, slotEndWithBuffer, appt.startAt, apptEndWithBuffer)) {
            isAvailable = false;
            reason = "Horário já ocupado";
            break;
          }
        }
      }

      // Valida colisão com reservas temporárias ativas (Holds)
      if (isAvailable) {
        for (const hold of activeHolds) {
          const heldEnd = fixedSchedule
            ? addMinutes(hold.endAt, resolveBufferMinutes(hold.service.bufferMinutes, defaultBuffer))
            : hold.endAt;
          if (intervalsOverlap(slotStart, slotEndWithBuffer, hold.startAt, heldEnd)) {
            isAvailable = false;
            reason = "Horário em processo de reserva por outro paciente";
            break;
          }
        }
      }

      const formattedTime = formatTime(slotStart, safeTz);

      const startAt = slotStart.toISOString();
      slots.set(startAt, {
        startAt,
        endAt: slotEnd.toISOString(),
        formattedTime,
        available: isAvailable,
        reason,
      });

      // Avança o cursor para o próximo slot
      currentCursor = addMinutes(currentCursor, totalSlotDuration);
    }
  }

  // Ordena os slots cronologicamente
  return [...slots.values()].sort((a, b) => a.startAt.localeCompare(b.startAt));
}

export async function getFixedScheduleTimes({
  db, startsOn, serviceId, timezone, now, requiredTime,
}: {
  db: Prisma.TransactionClient;
  startsOn: string;
  serviceId: string;
  timezone: string;
  now: Date;
  requiredTime?: string;
}): Promise<{ times: string[]; blockedOn?: string }> {
  let times: string[] | undefined = requiredTime ? [requiredTime] : undefined;
  const through = shiftCalendarDate(startsOn, FIXED_APPOINTMENT_WINDOW_DAYS);
  for (let date = startsOn; date <= through; date = shiftCalendarDate(date, 7)) {
    const slots = await getAvailableSlotsForDate({
      dateStr: date, serviceId, timezone, respectMinNotice: false, fixedSchedule: { db, now },
    });
    const free = new Set(slots.filter((slot) => slot.available).map((slot) => slot.formattedTime));
    times = times ? times.filter((time) => free.has(time)) : [...free];
    if (!times.length) {
      if (requiredTime) throw new FixedScheduleConflict(date);
      return { times: [], blockedOn: date };
    }
  }
  return { times: times ?? [] };
}

function minNoticeHoursDate(d: Date): Date {
  return d;
}

/**
 * Criação atômica de reserva temporária (AppointmentHold)
 * Garante em transação que nenhum outro hold ou consulta ocupe o mesmo intervalo.
 */
export async function createAtomicHold({
  serviceId,
  startAt,
  endAt,
  patientId,
  packageId,
  holdToken,
  holdExpiryMinutes = 15,
  reason = "BOOKING_DRAFT",
}: {
  serviceId: string;
  startAt: Date;
  endAt: Date;
  patientId?: string;
  packageId?: string;
  holdToken: string;
  holdExpiryMinutes?: number;
  reason?: string;
}) {
  await expireStaleOnlinePayments().catch(() => {});
  await prisma.appointmentHold.deleteMany({ where: { expiresAt: { lte: new Date() } } }).catch(() => {});
  if (!Number.isNaN(startAt.getTime())) {
    await ensureFixedAppointmentsThrough(shiftCalendarDate(startAt.toISOString().slice(0, 10), 1));
  }

  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const now = new Date();
        if (startAt <= now || endAt <= startAt) throw new Error("HORARIO_INVALIDO");

        const existing = await tx.appointmentHold.findUnique({ where: { holdToken } });
        if (existing?.patientId && existing.patientId !== patientId) throw new Error("RESERVA_DE_OUTRO_PACIENTE");
        if (existing && existing.expiresAt > now && existing.serviceId === serviceId &&
            existing.startAt.getTime() === startAt.getTime() && existing.endAt.getTime() === endAt.getTime()) {
          return existing;
        }

        const service = await tx.service.findFirst({ where: { id: serviceId, isActive: true }, select: { id: true } });
        if (!service) throw new Error("SERVICO_INATIVO_OU_INEXISTENTE");

        const conflictingAppointment = await tx.appointment.findFirst({
          where: {
            status: { notIn: ["CANCELLED", "LATE_CANCELLED"] },
            startAt: { lt: endAt },
            endAt: { gt: startAt },
          },
        });
        if (conflictingAppointment) throw new Error("HORARIO_JA_OCUPADO");

        const conflictingHold = await tx.appointmentHold.findFirst({
          where: {
            expiresAt: { gt: now },
            startAt: { lt: endAt },
            endAt: { gt: startAt },
            holdToken: { not: holdToken },
          },
        });
        if (conflictingHold) throw new Error("HORARIO_EM_RESERVA");

        const data = {
          serviceId, startAt, endAt, patientId, packageId, reason,
          expiresAt: new Date(now.getTime() + holdExpiryMinutes * 60000),
        };
        return tx.appointmentHold.upsert({ where: { holdToken }, update: data, create: { holdToken, ...data } });
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? error.code : null;
      if (attempt >= 2 || (code !== "P2034" && code !== "P2002")) throw error;
      await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
}

/**
 * Confirmação atômica de agendamento a partir de um hold ou criação direta
 */
export async function createAtomicAppointment({
  patientId,
  serviceId,
  packageId,
  startAt,
  endAt,
  modality,
  status = "CONFIRMED",
  isAdminOverride = false,
  holdToken,
  payment,
  auditActor,
}: {
  patientId: string;
  serviceId: string;
  packageId?: string;
  startAt: Date;
  endAt: Date;
  modality: "PRESENTIAL" | "ONLINE" | "BOTH";
  status?: "PENDING_CONFIRMATION" | "CONFIRMED";
  isAdminOverride?: boolean;
  holdToken?: string;
  payment?: Omit<Prisma.PaymentUncheckedCreateWithoutAppointmentInput, "patientId">;
  auditActor?: { userId: string; role: "ADMIN" | "PATIENT" };
}) {
  // Libera horários de pagamentos online expirados (> 30 min) antes de reservar
  await expireStaleOnlinePayments().catch(() => {});
  if (!Number.isNaN(startAt.getTime())) {
    await ensureFixedAppointmentsThrough(shiftCalendarDate(startAt.toISOString().slice(0, 10), 1));
  }

  return prisma.$transaction(async (tx) => {
    // Nunca permite agendar em cima de um horário já ocupado (mesmo para solicitações administrativas)
    const conflicting = await tx.appointment.findFirst({
      where: {
        status: { notIn: ["CANCELLED", "LATE_CANCELLED"] },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
    });

    if (conflicting) {
      throw new Error("HORARIO_JA_OCUPADO");
    }

    const [bookingService, settings, fixedAppointments] = await Promise.all([
      tx.service.findUnique({ where: { id: serviceId }, select: { bufferMinutes: true } }),
      tx.systemSettings.findUnique({ where: { id: "default" }, select: { defaultBufferMinutes: true } }),
      tx.appointment.findMany({
        where: {
          fixedScheduleId: { not: null },
          status: { notIn: ["CANCELLED", "LATE_CANCELLED"] },
          startAt: { lt: addMinutes(endAt, 1440) },
          endAt: { gt: addMinutes(startAt, -1440) },
        },
        select: { startAt: true, endAt: true, service: { select: { bufferMinutes: true } } },
      }),
    ]);
    const defaultBuffer = settings?.defaultBufferMinutes ?? 10;
    const bufferedEnd = addMinutes(endAt, resolveBufferMinutes(bookingService?.bufferMinutes, defaultBuffer));
    if (fixedAppointments.some((entry) => intervalsOverlap(
      startAt, bufferedEnd, entry.startAt,
      addMinutes(entry.endAt, resolveBufferMinutes(entry.service.bufferMinutes, defaultBuffer)),
    ))) throw new Error("HORARIO_JA_OCUPADO");

    // Verifica também reservas temporárias ativas (Holds) de outros fluxos/pacotes
    const conflictingHold = await tx.appointmentHold.findFirst({
      where: {
        expiresAt: { gt: new Date() },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
        ...(holdToken ? { holdToken: { not: holdToken } } : {}),
      },
    });

    if (conflictingHold) {
      throw new Error("HORARIO_JA_OCUPADO");
    }

    // Cria o agendamento (encaixe com sobrescrita de horário ocupado é desabilitado)
    const appointment = await tx.appointment.create({
      data: {
        patientId,
        serviceId,
        packageId,
        startAt,
        endAt,
        modality,
        status,
        isAdminOverride: false,
        payment: payment ? { create: { ...payment, patientId } } : undefined,
      },
      include: {
        patient: true,
        service: true,
        payment: true,
      },
    });

    // Se o agendamento for virtual, provisiona sala com o provedor de vídeo ativo exclusivo
    if (modality === "ONLINE") {
      await provisionVideoMeeting({
        tx,
        appointmentId: appointment.id,
        patientName: appointment.patient?.fullName || "Paciente",
        serviceName: appointment.service?.name || "Consulta",
        startAt: appointment.startAt,
        endAt: appointment.endAt,
      });
    }

    // Se havia hold associado, remove-o
    if (holdToken) {
      await tx.appointmentHold.deleteMany({
        where: { holdToken },
      });
    }

    if (auditActor) {
      await tx.auditLog.create({ data: {
        userId: auditActor.userId,
        userRole: auditActor.role,
        action: "APPOINTMENT_CREATED",
        resource: "Appointment",
        resourceId: appointment.id,
        details: JSON.stringify({ patientId, patientName: appointment.patient.fullName, serviceName: appointment.service.name, startAt, status }),
      } });
    }

    return appointment;
  }, { isolationLevel: "Serializable" });
}

/**
 * Remarcação atômica de agendamento administrativo com validação completa de grade,
 * bloqueios, buffers, conflitos, preservação de entidade/pagamento e invalidação de lembretes antigos.
 */
export async function rescheduleAppointmentAtomic({
  appointmentId,
  newStartAt,
  adminUserId,
  adminRole = "ADMIN",
  ipAddress = "127.0.0.1",
  reason,
  appUrl = process.env.APP_URL || "http://localhost:3000",
}: {
  appointmentId: string;
  newStartAt: Date;
  adminUserId: string;
  adminRole?: string;
  ipAddress?: string;
  reason?: string;
  appUrl?: string;
}) {
  if (Number.isNaN(newStartAt.getTime())) {
    throw new Error("DATA_INVALIDA");
  }

  if (newStartAt.getTime() <= Date.now()) {
    throw new Error("HORARIO_NO_PASSADO");
  }

  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      service: true,
      patient: {
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          isMinor: true,
        },
      },
      payment: true,
      videoMeeting: true,
    },
  });

  if (!appointment) {
    throw new Error("AGENDAMENTO_NAO_ENCONTRADO");
  }

  const reschedulableStatuses = new Set(["CONFIRMED", "PENDING_CONFIRMATION", "NO_SHOW"]);
  if (!reschedulableStatuses.has(appointment.status)) {
    throw new Error("STATUS_NAO_PERMITE_REMARCACAO");
  }

  if (!appointment.service || !appointment.service.isActive) {
    throw new Error("SERVICO_INATIVO_OU_INEXISTENTE");
  }

  if (
    appointment.service.modality !== "BOTH" &&
    appointment.service.modality !== appointment.modality
  ) {
    throw new Error("MODALIDADE_INCOMPATIVEL");
  }

  const computedEndAt = addMinutes(newStartAt, appointment.service.durationMinutes);
  if (
    newStartAt.getTime() === appointment.startAt.getTime() &&
    computedEndAt.getTime() === appointment.endAt.getTime()
  ) {
    throw new Error("HORARIO_IDENTICO_ATUAL");
  }

  const settings = await prisma.systemSettings.findUnique({
    where: { id: "default" },
  });

  const safeTz = settings?.timezone || "America/Sao_Paulo";

  // Validação da grade oficial de disponibilidade antes da transação
  const dateStr = toLocalDateString(newStartAt, safeTz);
  const availableSlots = await getAvailableSlotsForDate({
    dateStr,
    serviceId: appointment.serviceId,
    timezone: safeTz,
    excludeAppointmentId: appointmentId,
    respectMinNotice: false,
  });

  const matchedSlot = availableSlots.find(
    (s) => new Date(s.startAt).getTime() === newStartAt.getTime()
  );

  if (!matchedSlot || !matchedSlot.available) {
    throw new Error(
      `HORARIO_INDISPONIVEL:${matchedSlot?.reason || "Horário fora da grade de atendimento ou indisponível"}`
    );
  }

  const defaultBuffer = settings?.defaultBufferMinutes ?? 10;

  // Libera horários de pagamentos online expirados (> 30 min) antes de reservar
  await expireStaleOnlinePayments().catch(() => {});

  return prisma.$transaction(async (tx) => {
    const current = await tx.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        service: true,
        patient: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            email: true,
            isMinor: true,
          },
        },
        payment: true,
        videoMeeting: true,
      },
    });

    if (!current) {
      throw new Error("AGENDAMENTO_NAO_ENCONTRADO");
    }

    if (!reschedulableStatuses.has(current.status)) {
      throw new Error("STATUS_NAO_PERMITE_REMARCACAO");
    }

    const txEndAt = addMinutes(newStartAt, current.service.durationMinutes);
    const requestedBuffer = resolveBufferMinutes(current.service.bufferMinutes, defaultBuffer);
    const newEndWithBuffer = addMinutes(txEndAt, requestedBuffer);

    // Garantia atômica anti-dupla reserva considerando buffers dos atendimentos vizinhos
    const candidateAppts = await tx.appointment.findMany({
      where: {
        id: { not: appointmentId },
        status: { notIn: ["CANCELLED", "LATE_CANCELLED"] },
        startAt: { lt: newEndWithBuffer },
        endAt: { gt: addMinutes(newStartAt, -1440) },
      },
      include: {
        service: {
          select: { bufferMinutes: true },
        },
      },
    });

    const hasApptConflict = candidateAppts.some((other) => {
      const otherBuffer = resolveBufferMinutes(other.service?.bufferMinutes, defaultBuffer);
      const otherEndWithBuffer = addMinutes(other.endAt, otherBuffer);
      return intervalsOverlap(newStartAt, newEndWithBuffer, other.startAt, otherEndWithBuffer);
    });

    if (hasApptConflict) {
      throw new Error("HORARIO_JA_OCUPADO");
    }

    const activeHoldConflict = await tx.appointmentHold.findFirst({
      where: {
        expiresAt: { gt: new Date() },
        startAt: { lt: newEndWithBuffer },
        endAt: { gt: newStartAt },
      },
    });

    if (activeHoldConflict) {
      throw new Error("HORARIO_JA_OCUPADO");
    }

    const nextStatus = current.status === "NO_SHOW" ? "CONFIRMED" : current.status;
    const restoredSnapshot =
      current.modality === "PRESENTIAL"
        ? null
        : current.meetingUrlSnapshot ||
          (current.videoMeeting?.psiEntryToken
            ? `${appUrl}/consulta-virtual/${current.videoMeeting.psiEntryToken}`
            : undefined);

    await tx.appointment.update({
      where: { id: appointmentId },
      data: {
        startAt: newStartAt,
        endAt: txEndAt,
        status: nextStatus,
        isAdminOverride: false,
        ...(current.status === "NO_SHOW"
          ? { noShowRecordedAt: null, noShowHandled: false }
          : {}),
        ...(restoredSnapshot !== undefined
          ? { meetingUrlSnapshot: restoredSnapshot }
          : {}),
      },
    });

    // Se for consulta online sem sala provisionada ainda, cria respeitando o provedor configurado
    if (current.modality === "ONLINE" && !current.videoMeeting) {
      await provisionVideoMeeting({
        tx,
        appointmentId,
        patientName: current.patient?.fullName || "Paciente",
        serviceName: current.service?.name || "Consulta",
        startAt: newStartAt,
        endAt: txEndAt,
        appUrl,
      });
    }

    // Invalida lembretes pendentes obsoletos e libera chaves de idempotência para os novos lembretes
    await tx.notificationDelivery.updateMany({
      where: {
        relatedAppointmentId: appointmentId,
        templateType: { in: ["REMINDER_24H", "REMINDER_2H"] },
        status: { in: ["PENDING", "QUEUED", "PROCESSING"] },
      },
      data: {
        status: "CANCELLED",
        errorDetails: "Lembrete invalidado devido à remarcação da consulta.",
      },
    });

    const prevDeliveries = await tx.notificationDelivery.findMany({
      where: {
        relatedAppointmentId: appointmentId,
      },
      select: { id: true, idempotencyKey: true },
    });
    const prevReminders = prevDeliveries.filter(
      (rem) =>
        typeof rem.idempotencyKey === "string" &&
        (rem.idempotencyKey.startsWith(`reminder_24h_${appointmentId}`) ||
          rem.idempotencyKey.startsWith(`reminder_2h_${appointmentId}`))
    );

    for (const rem of prevReminders) {
      await tx.notificationDelivery.update({
        where: { id: rem.id },
        data: {
          idempotencyKey: `superseded_${Date.now()}_${rem.idempotencyKey}`,
        },
      });
    }

    // Registro de auditoria preservando datas anterior e nova (sem expor dados clínicos)
    const auditLog = await tx.auditLog.create({
      data: {
        userId: adminUserId,
        userRole: adminRole,
        action: "APPOINTMENT_RESCHEDULED",
        resource: "Appointment",
        resourceId: appointmentId,
        details: JSON.stringify({
          patientId: current.patientId,
          previousStartAt: current.startAt.toISOString(),
          previousEndAt: current.endAt.toISOString(),
          newStartAt: newStartAt.toISOString(),
          newEndAt: txEndAt.toISOString(),
          previousStatus: current.status,
          newStatus: nextStatus,
          modality: current.modality,
          reason: reason || null,
        }),
        ipAddress,
      },
    });

    const finalAppointment = await tx.appointment.findUniqueOrThrow({
      where: { id: appointmentId },
      include: {
        patient: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            email: true,
            isMinor: true,
          },
        },
        service: true,
        payment: true,
        videoMeeting: true,
      },
    });

    return {
      appointment: finalAppointment,
      previousStartAt: current.startAt,
      previousEndAt: current.endAt,
      auditLogId: auditLog.id,
    };
  });
}
