"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CalendarCheck, Clock, Plus, Search } from "pulsoicon-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { StepProgress } from "@/components/ui/step-progress";
import { useConfirm, useToast } from "@/components/ui/feedback-provider";
import { formatDate } from "@/lib/utils";

const BILLING_OPTIONS = {
  PER_SESSION: "Por sessão",
  WEEKLY: "Semanal",
  MONTHLY: "Mensal",
} as const;

const WEEKDAYS = [
  { value: 1, short: "Seg", label: "Segunda-feira" },
  { value: 2, short: "Ter", label: "Terça-feira" },
  { value: 3, short: "Qua", label: "Quarta-feira" },
  { value: 4, short: "Qui", label: "Quinta-feira" },
  { value: 5, short: "Sex", label: "Sexta-feira" },
  { value: 6, short: "Sáb", label: "Sábado" },
  { value: 0, short: "Dom", label: "Domingo" },
] as const;

const STEPS = [
  { id: 1, label: "Paciente" },
  { id: 2, label: "Semana" },
  { id: 3, label: "Horários" },
  { id: 4, label: "Pagamento" },
];

type WeeklySlot = { weekday: number; time: string };
type DayAvailability = { weekday: number; date: string; blockedOn?: string; times: string[] };
type BillingFrequency = keyof typeof BILLING_OPTIONS;
type ServiceOption = {
  id: string;
  name: string;
  isActive: boolean;
  modality: "PRESENTIAL" | "ONLINE" | "BOTH";
};

type PatientOption = { id: string; fullName: string };
type FixedSchedule = {
  id: string;
  startsOn: string;
  slots: { startsOn: string; startTime: string }[];
  billingFrequency: BillingFrequency;
  patient: { fullName: string };
  service: { name: string };
};

const schedulesUrl = "/api/admin/fixed-schedules";
const weekdayFormatter = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });

async function fetchList<T>(url: string): Promise<T[]> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Não foi possível carregar os cadastros.");
  return response.json();
}

export function AdminFixedSchedules({ services }: { services: ServiceOption[] }) {
  const { toast } = useToast();
  const confirm = useConfirm();
  const [schedules, setSchedules] = useState<FixedSchedule[]>([]);
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [patientId, setPatientId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [modality, setModality] = useState<"PRESENTIAL" | "ONLINE">("PRESENTIAL");
  const [startsOn, setStartsOn] = useState("");
  const [sessionsPerWeek, setSessionsPerWeek] = useState(1);
  const [slots, setSlots] = useState<WeeklySlot[]>([]);
  const [availability, setAvailability] = useState<DayAvailability[] | null>(null);
  const [availabilityError, setAvailabilityError] = useState("");
  const [availabilityAttempt, setAvailabilityAttempt] = useState(0);
  const [timeSearch, setTimeSearch] = useState("");
  const [billingFrequency, setBillingFrequency] = useState<BillingFrequency>("PER_SESSION");
  const [busy, setBusy] = useState(false);
  const availableServices = services.filter((service) => service.isActive);
  const selectedService = availableServices.find((service) => service.id === serviceId);
  const selectedWeekdays = WEEKDAYS.filter((day) => slots.some((slot) => slot.weekday === day.value))
    .map((day) => day.value).join(",");
  const timeQuery = timeSearch.replace(/[:h\s]/gi, "");
  const canAdvance = step === 1 ? Boolean(patientId && serviceId) :
    step === 2 ? Boolean(startsOn && slots.length === sessionsPerWeek) :
      step === 3 ? Boolean(availability && slots.every((slot) =>
        availability.some((day) => day.weekday === slot.weekday && day.times.includes(slot.time)),
      )) : true;

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchList<FixedSchedule>(schedulesUrl),
      fetchList<PatientOption>("/api/patients?status=ACTIVE"),
    ]).then(([rules, patientOptions]) => {
      if (!active) return;
      setSchedules(rules);
      setPatients(patientOptions);
    }).catch(() => {
      if (active) setLoadError(true);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!dialogOpen || step !== 3) return;
    const controller = new AbortController();
    setAvailability(null);
    setAvailabilityError("");
    const query = new URLSearchParams({ serviceId, startsOn, weekdays: selectedWeekdays, modality });
    fetch(`${schedulesUrl}/availability?${query}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok || !Array.isArray(body?.days)) {
          throw new Error(body?.error || "Não foi possível carregar os horários disponíveis.");
        }
        if (!controller.signal.aborted) setAvailability(body.days);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setAvailabilityError(error instanceof Error ? error.message : "Não foi possível carregar os horários disponíveis.");
        }
      });
    return () => controller.abort();
  }, [dialogOpen, step, serviceId, startsOn, selectedWeekdays, modality, availabilityAttempt]);

  function openForm() {
    setStep(1);
    setPatientId("");
    setServiceId("");
    setModality("PRESENTIAL");
    setStartsOn("");
    setSessionsPerWeek(1);
    setSlots([]);
    setTimeSearch("");
    setBillingFrequency("PER_SESSION");
    setDialogOpen(true);
  }

  function toggleDay(weekday: number) {
    setSlots((current) => current.some((slot) => slot.weekday === weekday)
      ? current.filter((slot) => slot.weekday !== weekday)
      : current.length < sessionsPerWeek ? [...current, { weekday, time: "" }] : current);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canAdvance) return;
    if (step < STEPS.length) {
      if (step === 2) {
        setAvailability(null);
        setTimeSearch("");
      }
      setStep((current) => current + 1);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(schedulesUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientId, serviceId, modality, startsOn, slots, billingFrequency }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) {
          setAvailability(null);
          setTimeSearch("");
          setStep(3);
        }
        throw new Error(result.error);
      }
      setSchedules((items) => [...items, result]);
      setDialogOpen(false);
      toast.success("Atendimentos fixos criados na agenda.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar o horário fixo.");
    } finally {
      setBusy(false);
    }
  }

  async function end(rule: FixedSchedule) {
    const accepted = await confirm({
      title: "Encerrar os atendimentos fixos?",
      description: "As sessões futuras sem cobrança nem prontuário serão canceladas.",
      confirmLabel: "Encerrar",
    });
    if (!accepted) return;
    setBusy(true);
    try {
      const response = await fetch(schedulesUrl, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: rule.id }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      setSchedules((items) => items.filter((item) => item.id !== rule.id));
      toast.success("Horário fixo encerrado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível encerrar o horário fixo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="fixed-schedules-heading">
      <Card className="dark:border-[#2A2A2A] dark:bg-[#191919]">
        <CardHeader className="gap-3 space-y-0 rounded-t-2xl border-b border-[#E5E5E5] bg-[#F8F8F8] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4 dark:border-[#242424] dark:bg-[#141414]">
          <div className="min-w-0">
            <h2 id="fixed-schedules-heading" className="font-heading text-lg font-semibold">Horários fixos</h2>
            <CardDescription>Organize a rotina semanal de cada paciente.</CardDescription>
          </div>
          <Button className="w-full shrink-0 sm:w-auto" disabled={loading || loadError} onClick={openForm}>
            <Plus className="size-4" aria-hidden="true" /> Novo fixo
          </Button>
        </CardHeader>

        {loading ? (
          <CardContent>
            <p role="status" className="text-sm text-[#646464] dark:text-[#A6A6A6]">Carregando horários fixos…</p>
          </CardContent>
        ) : loadError ? (
          <CardContent>
            <Alert variant="destructive">Não foi possível carregar os horários fixos.</Alert>
          </CardContent>
        ) : schedules.length === 0 ? (
          <CardContent className="flex flex-col items-center gap-3 px-4 py-10 text-center sm:py-12">
            <span className="grid size-12 place-items-center rounded-xl border border-[#E5E5E5] bg-[#F5F5F5] text-[#646464] dark:border-[#333333] dark:bg-[#242424] dark:text-[#A6A6A6]">
              <CalendarCheck className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-base font-semibold">Nenhum horário fixo cadastrado</h3>
              <p className="mt-1 text-sm text-[#646464] dark:text-[#A6A6A6]">Cadastre um horário fixo para reservar as próximas sessões na agenda.</p>
            </div>
          </CardContent>
        ) : (
          <ul className="divide-y divide-[#E5E5E5] dark:divide-[#242424]">
            {schedules.map((rule) => {
              const date = new Date(`${rule.startsOn}T12:00:00Z`);
              return (
                <li key={rule.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 px-4 py-4 sm:px-5">
                  <span className="grid size-9 place-items-center rounded-xl border border-[#E5E5E5] bg-[#F5F5F5] text-[#646464] dark:border-[#333333] dark:bg-[#242424] dark:text-[#A6A6A6]">
                    <CalendarCheck className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 break-words">
                    <h3 className="text-sm font-semibold sm:text-base">{rule.patient.fullName}</h3>
                    <p className="text-xs text-[#646464] dark:text-[#A6A6A6]">{rule.service.name} · {rule.slots.length}× por semana</p>
                  </div>
                  <Button size="sm" variant="outline" className="col-start-3 row-start-1" disabled={busy} onClick={() => void end(rule)}>Encerrar</Button>
                  <div className="col-span-3 min-w-0 space-y-2 sm:col-start-2 sm:col-end-4">
                    <ul aria-label="Horários da semana" className="flex flex-wrap gap-1.5">
                      {rule.slots.map((slot) => (
                        <li key={slot.startsOn} className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E5E5] bg-[#F8F8F8] px-2 py-1 text-xs tabular-nums dark:border-[#333333] dark:bg-[#202020]">
                          <Clock className="size-3 shrink-0 text-[#646464] dark:text-[#A6A6A6]" aria-hidden="true" />
                          <span>{weekdayFormatter.format(new Date(`${slot.startsOn}T12:00:00Z`))} às {slot.startTime}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-[#646464] dark:text-[#A6A6A6]">
                      Início em <time dateTime={rule.startsOn}>{formatDate(date, "UTC")}</time> · Pagamento {BILLING_OPTIONS[rule.billingFrequency].toLowerCase()}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {dialogOpen && (
        <Modal isOpen onClose={() => !busy && setDialogOpen(false)} title="Novo fixo">
          <form onSubmit={submit} className="space-y-4">
            <StepProgress steps={STEPS} currentStep={step} variant="compact" />
            {step === 1 && (
              <>
                <Select label="Paciente" required value={patientId} onChange={(event) => setPatientId(event.target.value)}>
                  <option value="" disabled>{patients.length ? "Selecione um paciente" : "Nenhum paciente ativo"}</option>
                  {patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.fullName}</option>)}
                </Select>
                <Select label="Serviço" required value={serviceId} onChange={(event) => {
                  const id = event.target.value;
                  setServiceId(id);
                  if (id !== serviceId) setSlots((items) => items.map((item) => ({ ...item, time: "" })));
                  setModality(availableServices.find((item) => item.id === id)?.modality === "ONLINE" ? "ONLINE" : "PRESENTIAL");
                }}>
                  <option value="" disabled>{availableServices.length ? "Selecione um serviço" : "Nenhum serviço ativo"}</option>
                  {availableServices.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
                </Select>
                <Select label="Modalidade" required value={modality} onChange={(event) => setModality(event.target.value === "ONLINE" ? "ONLINE" : "PRESENTIAL")}>
                  {selectedService?.modality !== "ONLINE" && <option value="PRESENTIAL">Presencial</option>}
                  {selectedService?.modality !== "PRESENTIAL" && <option value="ONLINE">Online</option>}
                </Select>
              </>
            )}
            {step === 2 && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input type="date" label="A partir de" required value={startsOn} onChange={(event) => {
                    setStartsOn(event.target.value);
                    setSlots((items) => items.map((item) => ({ ...item, time: "" })));
                  }} />
                  <Select label="Frequência semanal" value={sessionsPerWeek} onChange={(event) => {
                    const count = Number(event.target.value);
                    setSessionsPerWeek(count);
                    setSlots((items) => items.slice(0, count));
                  }}>
                    {WEEKDAYS.map((_, index) => <option key={index + 1} value={index + 1}>{index + 1}× por semana</option>)}
                  </Select>
                </div>
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Dias da semana ({slots.length}/{sessionsPerWeek})</legend>
                  <div className="grid grid-cols-7 gap-1">
                    {WEEKDAYS.map((day) => {
                      const selected = slots.some((slot) => slot.weekday === day.value);
                      return (
                        <Button
                          key={day.value}
                          variant={selected ? "primary" : "outline"}
                          size="sm"
                          aria-label={day.label}
                          aria-pressed={selected}
                          disabled={!selected && slots.length >= sessionsPerWeek}
                          onClick={() => toggleDay(day.value)}
                          className="min-w-0 px-0"
                        >
                          {day.short}
                        </Button>
                      );
                    })}
                  </div>
                </fieldset>
              </>
            )}
            {step === 3 && (
              <div className="space-y-4">
                {availabilityError ? (
                  <Alert variant="destructive">
                    <p>{availabilityError}</p>
                    <button type="button" className="mt-1 font-semibold underline" onClick={() => setAvailabilityAttempt((attempt) => attempt + 1)}>
                      Tentar novamente
                    </button>
                  </Alert>
                ) : !availability ? (
                  <p role="status" className="text-sm text-[#646464] dark:text-[#A6A6A6]">Consultando horários disponíveis…</p>
                ) : (
                  <>
                    <Input
                      type="search"
                      label="Buscar horário"
                      placeholder="Ex.: 14:00"
                      value={timeSearch}
                      leftIcon={<Search className="size-4" aria-hidden="true" />}
                      onChange={(event) => setTimeSearch(event.target.value)}
                      onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
                    />
                    {availability.map((day) => {
                      const selected = slots.find((slot) => slot.weekday === day.weekday)?.time;
                      const times = day.times.filter((time) => time.replace(":", "").includes(timeQuery));
                      return (
                        <fieldset key={day.weekday} className="space-y-2 border-t border-[#E5E5E5] pt-2 dark:border-[#333333]">
                          <legend className="pr-2 text-sm font-semibold">
                            {WEEKDAYS.find((weekday) => weekday.value === day.weekday)?.label}
                          </legend>
                          <p className="text-xs text-[#646464] dark:text-[#A6A6A6]">
                            A partir de {formatDate(new Date(`${day.date}T12:00:00Z`), "UTC")}
                            {selected && day.times.includes(selected) && <span> · Selecionado: {selected}</span>}
                          </p>
                          {times.length > 0 ? (
                            <div className="grid grid-cols-3 gap-2">
                              {times.map((time) => (
                                <Button
                                  key={time}
                                  variant={selected === time ? "primary" : "outline"}
                                  className="min-h-11 px-0 tabular-nums"
                                  aria-pressed={selected === time}
                                  onClick={() => setSlots((items) => items.map((item) => item.weekday === day.weekday ? { ...item, time } : item))}
                                >
                                  {time}
                                </Button>
                              ))}
                            </div>
                          ) : (
                            <p className="text-sm text-[#646464] dark:text-[#A6A6A6]">
                              {day.times.length
                                ? "Nenhum horário corresponde à busca."
                                : day.blockedOn
                                  ? `Nenhum horário livre em comum até ${formatDate(new Date(`${day.blockedOn}T12:00:00Z`), "UTC")}. Volte para ajustar a data inicial ou o dia.`
                                  : "Os horários deste dia já estão reservados por outros fixos. Volte para escolher outro dia."}
                            </p>
                          )}
                        </fieldset>
                      );
                    })}
                  </>
                )}
              </div>
            )}
            {step === 4 && (
              <>
                <Select label="Frequência de pagamento" helperText="Registra o combinado com o paciente." required
                  value={billingFrequency} onChange={(event) => setBillingFrequency(event.target.value as BillingFrequency)}>
                  {Object.entries(BILLING_OPTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
                <div className="rounded-xl border border-current/10 p-3 text-sm">
                  <p className="font-semibold">{patients.find((patient) => patient.id === patientId)?.fullName}</p>
                  <p>{selectedService?.name} · {sessionsPerWeek}× por semana</p>
                  <ul className="mt-2 space-y-1 text-xs">
                    {WEEKDAYS.map((day) => {
                      const slot = slots.find((item) => item.weekday === day.value);
                      return slot && <li key={day.value}>{day.label} às {slot.time}</li>;
                    })}
                  </ul>
                </div>
              </>
            )}
            <div className="flex flex-wrap justify-end gap-2 border-t border-[#E5E5E5] pt-4 dark:border-[#333333]">
              <Button variant="outline" disabled={busy} onClick={() => step === 1 ? setDialogOpen(false) : setStep((current) => current - 1)}>
                {step === 1 ? "Cancelar" : "Voltar"}
              </Button>
              <Button data-save-action={step === STEPS.length ? true : undefined} type="submit" isLoading={busy} disabled={!canAdvance}>
                {step === STEPS.length ? "Salvar fixo" : "Continuar"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
