import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatActivityDate, readAuditActivities } from "@/lib/audit-activity";

const pageSize = 25;
const paginationLinkClass = "rounded-md px-2 py-1 font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]";

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ pagina?: string | string[] }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "ADMIN") redirect("/paciente");

  const [count, settings] = await Promise.all([
    prisma.auditLog.count(),
    prisma.systemSettings.findUnique({
      where: { id: "default" },
      select: { timezone: true },
    }),
  ]);
  const { pagina } = await searchParams;
  const requestedPage = typeof pagina === "string" && /^\d+$/.test(pagina) ? Number(pagina) : 1;
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  const page = Math.min(Math.max(1, requestedPage), pageCount);
  const activities = await readAuditActivities({ skip: (page - 1) * pageSize, take: pageSize });
  const timezone = settings?.timezone ?? "America/Sao_Paulo";

  return (
    <Card>
      <CardHeader className="border-b border-[#E5E5E5] dark:border-[#333333]">
        <h1 className="font-heading text-lg font-semibold tracking-tight">Histórico de Atividades</h1>
      </CardHeader>
      <CardContent>
        {activities.length ? (
          <ul className="divide-y divide-[#E5E5E5] dark:divide-[#333333]">
            {activities.map((activity) => (
              <li key={activity.id} className="grid gap-2 py-4 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-5">
                <div className="min-w-0 space-y-1">
                  <h2 className="font-semibold">{activity.label}</h2>
                  {(activity.subject || activity.context) && (
                    <p className="break-words text-[#525252] dark:text-[#D0D0D0]">
                      {[activity.subject, activity.context].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {(activity.previousStartAt || activity.newStartAt) && (
                    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#525252] dark:text-[#D0D0D0]">
                      {activity.previousStartAt && <div><dt className="inline font-semibold">Antes </dt><dd className="inline"><time dateTime={activity.previousStartAt}>{formatActivityDate(activity.previousStartAt, timezone)}</time></dd></div>}
                      {activity.newStartAt && <div><dt className="inline font-semibold">{activity.action === "APPOINTMENT_RESCHEDULED" || activity.action === "BOOKING_REQUEST_RESCHEDULED" ? "Novo horário " : "Horário da consulta "}</dt><dd className="inline"><time dateTime={activity.newStartAt}>{formatActivityDate(activity.newStartAt, timezone)}</time></dd></div>}
                    </dl>
                  )}
                </div>
                <div className="flex flex-wrap gap-x-2 gap-y-1 border-t border-dashed border-[#E5E5E5] pt-2 text-xs text-[#666666] sm:max-w-60 sm:flex-col sm:items-end sm:border-0 sm:pt-0 sm:text-right dark:border-[#333333] dark:text-[#A6A6A6]">
                  <span className="break-words font-medium">{activity.actor}</span>
                  <time dateTime={activity.createdAt}>{formatActivityDate(activity.createdAt, timezone)}</time>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-3 text-sm text-[#666666] dark:text-[#A6A6A6]">Nenhuma atividade registrada.</p>
        )}
        {pageCount > 1 && (
          <nav aria-label="Páginas do histórico" className="flex flex-wrap items-center justify-end gap-3 border-t border-[#E5E5E5] pt-4 text-xs dark:border-[#333333]">
            {page > 1 && <Link href={`?pagina=${page - 1}`} className={paginationLinkClass}>Anterior</Link>}
            <span>Página {page} de {pageCount}</span>
            {page < pageCount && <Link href={`?pagina=${page + 1}`} className={paginationLinkClass}>Próxima</Link>}
          </nav>
        )}
      </CardContent>
    </Card>
  );
}
