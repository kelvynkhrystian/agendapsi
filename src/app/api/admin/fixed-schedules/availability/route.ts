import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { firstFixedDate, getFixedScheduleTimes, getWeeklyFixedScheduleCheck, shiftCalendarDate } from "@/lib/schedule";
import { toLocalDateString } from "@/lib/utils";

const availabilityQuery = z.object({
  serviceId: z.string().min(1).max(191),
  startsOn: z.string().date(),
  weekdays: z.string().regex(/^[0-6](,[0-6]){0,6}$/).transform((value) => value.split(",").map(Number))
    .refine((days) => new Set(days).size === days.length),
  modality: z.enum(["PRESENTIAL", "ONLINE"]),
});

export async function GET(request: NextRequest) {
  try {
    await requireAdmin();
    const parsed = availabilityQuery.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!parsed.success) {
      return NextResponse.json({ error: "Confira a data inicial, o serviço e os dias selecionados." }, { status: 400 });
    }
    const { serviceId, startsOn, weekdays, modality } = parsed.data;
    const [service, settings] = await Promise.all([
      prisma.service.findFirst({ where: { id: serviceId, isActive: true } }),
      prisma.systemSettings.findUnique({ where: { id: "default" }, select: { timezone: true } }),
    ]);
    if (!service || (service.modality !== "BOTH" && service.modality !== modality)) {
      return NextResponse.json({ error: "Serviço ou modalidade indisponível." }, { status: 400 });
    }
    const timezone = settings?.timezone || "America/Sao_Paulo";
    const now = new Date();
    const today = toLocalDateString(now, timezone);
    if (startsOn < today || startsOn > shiftCalendarDate(today, 365)) {
      return NextResponse.json({ error: "Escolha uma data inicial dentro dos próximos 12 meses." }, { status: 400 });
    }

    const isWeeklyFree = await getWeeklyFixedScheduleCheck(prisma, timezone);
    const days = await Promise.all(weekdays.map(async (weekday) => {
      const date = firstFixedDate(startsOn, weekday, "23:59", timezone, now);
      const { times, blockedOn } = await getFixedScheduleTimes({ db: prisma, startsOn: date, serviceId, timezone, now });
      return {
        weekday, date, blockedOn,
        times: times.filter((startTime) => isWeeklyFree({
          startsOn: date, startTime, durationMinutes: service.durationMinutes, service,
        })),
      };
    }));
    return NextResponse.json({ days }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) {
      return NextResponse.json({ error: "Acesso não autorizado." }, { status: error.message === "UNAUTHORIZED" ? 401 : 403 });
    }
    console.error("[fixed-schedules availability]", error);
    return NextResponse.json({ error: "Não foi possível carregar os horários disponíveis." }, { status: 500 });
  }
}
