import { Check, CheckCircle, Clock, MapPin, Video, XCircle } from "pulsoicon-react";


const statuses = {
  CONFIRMED: ["Confirmado", CheckCircle, "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"],
  COMPLETED: ["Realizado", Check, "bg-neutral-200 text-neutral-800 dark:bg-neutral-700 dark:text-neutral-100"],
  PENDING_CONFIRMATION: ["Aguardando", Clock, "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"],
  NO_SHOW: ["Faltou", XCircle, "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"],
  CANCELLED: ["Cancelado", XCircle, "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200"],
  LATE_CANCELLED: ["Canc. tardio", XCircle, "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200"],
} as const;

export function WeekAppointment({ name, service, status, modality }: {
  name: string;
  service: string;
  status: keyof typeof statuses;
  modality: "ONLINE" | "PRESENTIAL" | "BOTH";
}) {
  const [label, Icon, colors] = statuses[status];
  const shortService = service.split(/\s+[—–-]\s+|\s*\(/)[0].trim() || service;
  const online = modality === "ONLINE";
  const Mode = online ? Video : MapPin;
  return (
    <div className="grid min-w-0 justify-items-start gap-1 text-[11px] leading-4 text-neutral-700 dark:text-neutral-200">
      <strong className="text-xs wrap-anywhere text-neutral-950 dark:text-white">{name.trim().split(/\s+/)[0]}{name.endsWith(" · Demo") && <small className="font-medium"> · Demo</small>}</strong>
      <span className="wrap-anywhere">{shortService.length > 20 ? shortService.split(/\s+/)[0] : shortService}</span>
      <span className="flex flex-wrap items-center gap-1 font-medium">
        <Mode aria-hidden="true" className="size-3 shrink-0" />
        {online ? "Online" : modality === "PRESENTIAL" ? "Presencial" : "Ambos"}
      </span>
      <span data-week-status={status}
        className={"inline-flex max-w-full flex-wrap items-center gap-x-0.5 rounded-lg px-1 py-0.5 text-[10px] font-semibold leading-4 " + colors}>
        <Icon aria-hidden="true" className="size-3 shrink-0" />
        {label}
      </span>
    </div>
  );
}
