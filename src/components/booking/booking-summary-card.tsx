import { formatBRL } from "@/lib/utils";

interface BookingSummaryCardProps {
  serviceName: string;
  dateTime: string;
  durationMinutes: number;
  modality: string;
  patientName?: string;
  priceCents: number;
}

export function BookingSummaryCard({
  serviceName, dateTime, durationMinutes, modality, patientName, priceCents,
}: BookingSummaryCardProps) {
  const rows = [
    ["Atendimento", serviceName],
    ["Data e horário", dateTime],
    ["Duração", `${durationMinutes} minutos`],
    ["Formato", modality === "ONLINE" ? "Online (Vídeo)" : "Presencial (Consultório)"],
  ];

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
      <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">Resumo do agendamento</h2>
      <dl className="space-y-2.5 text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3">
            <dt className="shrink-0 text-slate-500">{label}:</dt>
            <dd className="min-w-0 wrap-anywhere text-right font-medium text-slate-900">{value}</dd>
          </div>
        ))}
        {patientName && (
          <div className="flex items-baseline justify-between gap-3 border-t border-slate-100 pt-2">
            <dt className="shrink-0 text-slate-500">Paciente:</dt>
            <dd className="min-w-0 wrap-anywhere text-right font-semibold text-slate-900">{patientName}</dd>
          </div>
        )}
        <div className="flex items-baseline justify-between gap-3 border-t border-slate-100 pt-3">
          <dt className="text-sm font-semibold text-slate-700">Valor da sessão:</dt>
          <dd className="text-right text-lg font-bold text-[var(--primary)]">
            {priceCents ? formatBRL(priceCents) : "Gratuito"}
          </dd>
        </div>
      </dl>
    </section>
  );
}
