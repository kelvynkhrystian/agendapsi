"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Calendar, ChevronDown, ClipboardList, RefreshCw } from "pulsoicon-react";
import { BookingDateTimePicker } from "@/components/booking/booking-date-time-picker";
import { useRequestSlots } from "@/components/booking/use-request-slots";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StepProgress } from "@/components/ui/step-progress";
import { Modal } from "@/components/ui/modal";
import { useConfirm } from "@/components/ui/feedback-provider";
import { buildWhatsAppLink, formatPhoneDisplay, normalizeWhatsAppNumber } from "@/lib/phone-utils";
import { formatBRL, formatDate, formatModality, formatTime, toLocalDateString } from "@/lib/utils";

type RequestItem = {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  serviceId: string | null;
  serviceName: string;
  durationMinutes: number | null;
  priceCents: number | null;
  modality: string;
  requestedStartAt: string;
  proposedStartAt: string | null;
};
type PatientItem = { id: string; fullName: string; phone: string; email: string };
type Action = "reschedule" | "confirm" | "decline";

const successCopy = {
  reschedule: "Novo horário proposto salvo. A solicitação continua aguardando confirmação.",
  confirm: "Consulta confirmada e adicionada à agenda.",
  decline: "Solicitação recusada.",
};

const reviewSteps = [{ id: 1, label: "Horário" }, { id: 2, label: "Paciente" }];

export function RequestQueue({ requests, patients, timezone, today, lastDay }: {
  requests: RequestItem[];
  patients: PatientItem[];
  timezone: string;
  today: string;
  lastDay: string;
}) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [selected, setSelected] = useState<RequestItem | null>(null);
  const [notice, setNotice] = useState<{ message: string; whatsappUrl?: string | null } | null>(null);

  useEffect(() => {
    window.dispatchEvent(new Event("psi:booking-requests-changed"));
  }, [requests.length]);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    window.addEventListener("focus", refreshWhenVisible);
    return () => window.removeEventListener("focus", refreshWhenVisible);
  }, [router]);

  const dateTime = (value: string) => `${formatDate(value, timezone)} às ${formatTime(value, timezone)}`;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-heading font-bold">Solicitações</h1>
          <p className="mt-1 text-sm text-muted-foreground">Revise os pedidos de agendamento pelo WhatsApp antes de incluí-los na agenda.</p>
        </div>
        <Button variant="outline" size="sm" className="hidden sm:inline-flex" isLoading={isRefreshing} onClick={() => startRefresh(() => router.refresh())}>
          <RefreshCw className="size-4" aria-hidden="true" /> Atualizar
        </Button>
      </div>

      {notice && (
        <Alert variant="success">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span>{notice.message}</span>
            {notice.whatsappUrl && <a href={notice.whatsappUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4">Avisar no WhatsApp</a>}
          </div>
        </Alert>
      )}

      <section aria-labelledby="pending-heading" className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900">
        <header className="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 dark:border-neutral-700 sm:px-6">
          <h2 id="pending-heading" className="font-heading font-semibold">Aguardando confirmação</h2>
          <Badge variant="default">{requests.length}</Badge>
        </header>
        {requests.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-8 text-center">
            <ClipboardList className="size-6 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-semibold">Nenhuma solicitação pendente</p>
            <p className="text-sm text-muted-foreground">Os pedidos registrados no site aparecem aqui.</p>
          </div>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-700">
            {requests.map((item) => (
              <li key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="min-w-0 space-y-1">
                  <h3 className="wrap-anywhere font-heading font-semibold">{item.fullName}</h3>
                  <p className="wrap-anywhere text-sm text-muted-foreground">{item.serviceName} · {formatModality(item.modality)}</p>
                  <p className="flex items-center gap-1.5 text-sm">
                    <Calendar className="size-4 shrink-0" aria-hidden="true" /> {dateTime(item.proposedStartAt || item.requestedStartAt)}
                  </p>
                  {item.proposedStartAt && <p className="text-xs text-muted-foreground">Horário proposto · Original {dateTime(item.requestedStartAt)}</p>}
                  <p className="text-xs text-muted-foreground">Código {item.id.slice(0, 8).toUpperCase()}</p>
                </div>
                <Button className="dark:bg-[var(--configured-panel-highlight,var(--primary))]" onClick={() => setSelected(item)}>
                  Analisar solicitação
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {selected && (
        <ReviewRequest key={selected.id} request={selected} patients={patients} timezone={timezone} today={today} lastDay={lastDay}
          onClose={() => setSelected(null)}
          onDone={(action, startAt) => {
            setSelected(null);
            router.refresh();
            const date = startAt ? dateTime(startAt) : "";
            const message = action === "confirm"
              ? `Olá! Sua consulta foi confirmada para ${date}.`
              : action === "reschedule" ? `Olá! Podemos propor o horário de ${date} para sua consulta?` : null;
            setNotice({ message: successCopy[action], whatsappUrl: message ? buildWhatsAppLink(selected.phone, message) : null });
          }}
        />
      )}
    </div>
  );
}

function ReviewRequest({ request, patients, timezone, today, lastDay, onClose, onDone }: {
  request: RequestItem; patients: PatientItem[]; timezone: string; today: string; lastDay: string;
  onClose: () => void; onDone: (action: Action, startAt?: string) => void;
}) {
  const current = request.proposedStartAt ?? request.requestedStartAt;
  const currentDate = toLocalDateString(current, timezone);
  const originalDate = toLocalDateString(request.requestedStartAt, timezone);
  const [timeChoice, setTimeChoice] = useState<"original" | "other">(request.proposedStartAt && request.proposedStartAt !== request.requestedStartAt ? "other" : "original");
  const [step, setStep] = useState<1 | 2>(1);
  const [date, setDate] = useState(currentDate < today ? today : currentDate);
  const [startAt, setStartAt] = useState(current);
  const [patientId, setPatientId] = useState("");
  const [query, setQuery] = useState("");
  const [patientPickerOpen, setPatientPickerOpen] = useState(false);
  const patientPickerId = useId();
  const patientPickerButton = useRef<HTMLButtonElement>(null);
  const [patientChoice, setPatientChoice] = useState<"existing" | "new">("existing");
  const [newName, setNewName] = useState(request.fullName);
  const [newPhone, setNewPhone] = useState(formatPhoneDisplay(request.phone));
  const [newEmail, setNewEmail] = useState(request.email ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const submitting = useRef(false);
  const confirm = useConfirm();
  const slotDate = timeChoice === "original" ? originalDate : date;
  const chosenStartAt = timeChoice === "original" ? request.requestedStartAt : startAt;
  const availability = useRequestSlots(request.serviceId ?? "", slotDate >= today && slotDate <= lastDay ? slotDate : "", true, revision);
  const selectedSlot = availability.slots.find((slot) => slot.startAt === chosenStartAt) ?? null;
  const selectedPatient = patients.find((patient) => patient.id === patientId);
  const baseDate = new Date(today);
  const daysToLimit = (new Date(lastDay).getTime() - baseDate.getTime()) / 86400000;
  const maxWeeks = Math.floor((daysToLimit + (baseDate.getUTCDay() + 6) % 7) / 7);
  const term = query.trim().toLowerCase();
  const candidates = patients.filter((patient) => {
    const patientPhone = normalizeWhatsAppNumber(patient.phone);
    return !term ||
      patient.fullName.toLowerCase().includes(term) || (patient.email && patient.email.toLowerCase().includes(term)) ||
      (!!term.match(/^\d+$/) && patientPhone.includes(term));
  });

  async function save(action: Action) {
    if (submitting.current) return;
    if (action === "decline" && !(await confirm({
      title: "Recusar solicitação?", description: "O pedido sairá da lista de pendências.", confirmLabel: "Recusar",
    }))) return;
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const payload = action === "decline" ? { action } : action === "reschedule"
        ? { action, startAt: chosenStartAt }
        : { action, startAt: chosenStartAt, ...(patientChoice === "new"
          ? { createPatient: true, newPatient: { fullName: newName, phone: newPhone, email: newEmail.trim() || undefined } }
          : { patientId }) };
      const response = await fetch(`/api/admin/booking-requests/${request.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 409) setRevision((value) => value + 1);
        throw new Error(data.error || "Não foi possível atualizar a solicitação.");
      }
      window.dispatchEvent(new Event("psi:notifications-changed"));
      onDone(action, data.proposedStartAt);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Tente novamente.");
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="Analisar solicitação" maxWidth="lg" preventClose={busy}>
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (step === 2 && selectedSlot && (patientChoice === "new" || patientId)) void save("confirm");
      }}>
        <StepProgress steps={reviewSteps} currentStep={step} variant="compact" />
        <div className="space-y-1">
          <p className="wrap-anywhere font-semibold">{request.fullName}</p>
          <p className="wrap-anywhere text-sm text-muted-foreground">
            {request.serviceName} · {formatModality(request.modality)}
            {request.durationMinutes !== null && ` · ${request.durationMinutes} min`}
            {request.priceCents !== null && ` · ${request.priceCents ? formatBRL(request.priceCents) : "Gratuito"}`}
          </p>
          <p className="text-sm text-muted-foreground">{formatPhoneDisplay(request.phone)}</p>
          {request.email && <p className="wrap-anywhere text-sm text-muted-foreground">{request.email}</p>}
          {step === 1 ? (
            <p className="text-sm text-muted-foreground">Pedido original em {formatDate(request.requestedStartAt, timezone)} às {formatTime(request.requestedStartAt, timezone)}</p>
          ) : (
            <p className="text-sm text-muted-foreground">Horário selecionado em {formatDate(chosenStartAt, timezone)} às {formatTime(chosenStartAt, timezone)}</p>
          )}
        </div>
        {!request.serviceId && <Alert variant="destructive">O serviço foi removido. Recuse esta solicitação e combine outra opção com o paciente.</Alert>}
        {request.serviceId && step === 1 && (
          <fieldset disabled={busy} className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Horário da consulta</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button type="button" aria-pressed={timeChoice === "original"} variant={timeChoice === "original" ? "primary" : "outline"} onClick={() => setTimeChoice("original")}>Aceitar horário pedido</Button>
              <Button type="button" aria-pressed={timeChoice === "other"} variant={timeChoice === "other" ? "primary" : "outline"} onClick={() => setTimeChoice("other")}>Escolher outro horário</Button>
            </div>
            {timeChoice === "original" ? (
              <p className="text-xs text-muted-foreground" role="status">
                {availability.loading ? "Conferindo o horário pedido…" : selectedSlot ? "O horário pedido está disponível." : "O horário pedido está indisponível. Escolha outro horário."}
              </p>
            ) : (
              <BookingDateTimePicker
                compact selectedDate={date} onSelectDate={(nextDate) => {
                  setDate(nextDate);
                  setStartAt("");
                }} slots={availability.slots} selectedSlot={selectedSlot} onSelectSlot={(slot) => setStartAt(slot.startAt)}
                isLoadingSlots={availability.loading} slotError={availability.error || null} timezone={timezone}
                availabilityServiceId={request.serviceId} lastDate={lastDay} maxWeeks={maxWeeks} forAdmin
              />
            )}
          </fieldset>
        )}
        {availability.error && (timeChoice === "original" || step === 2) && <Alert variant="destructive">{availability.error}</Alert>}
        {request.serviceId && step === 2 && (
          <fieldset disabled={busy} className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Paciente da consulta</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button type="button" aria-pressed={patientChoice === "existing"} variant={patientChoice === "existing" ? "primary" : "outline"} onClick={() => setPatientChoice("existing")}>Vincular existente</Button>
              <Button type="button" aria-pressed={patientChoice === "new"} variant={patientChoice === "new" ? "primary" : "outline"} onClick={() => setPatientChoice("new")}>Criar novo paciente</Button>
            </div>
            {patientChoice === "existing" ? (
              <div>
                <Button ref={patientPickerButton} variant="outline" className="w-full justify-between gap-3" aria-expanded={patientPickerOpen} aria-controls={patientPickerOpen ? patientPickerId : undefined} onClick={() => {
                  setQuery("");
                  setPatientPickerOpen(!patientPickerOpen);
                }}>
                  <span className="truncate">{selectedPatient?.fullName ?? "Selecionar paciente"}</span><ChevronDown className="size-4 shrink-0" aria-hidden="true" />
                </Button>
                {patientPickerOpen && (
                  <div id={patientPickerId} className="mt-2 space-y-2 rounded-xl border border-neutral-200 p-2.5 dark:border-neutral-700">
                    <Input aria-label="Filtrar por nome, telefone ou e-mail" placeholder="Nome, telefone ou e-mail" autoFocus value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => {
                      if (event.key === "Enter") event.preventDefault();
                    }} />
                    <ul className="max-h-44 space-y-0.5 overflow-y-auto" aria-label="Pacientes disponíveis">
                      {candidates.map((patient) => <li key={patient.id}>
                        <Button variant="ghost" className="w-full justify-start gap-2 text-left" onClick={() => {
                          setPatientId(patient.id);
                          setPatientPickerOpen(false);
                          patientPickerButton.current?.focus();
                        }}><span className="truncate">{patient.fullName}</span>{patient.phone && <span className="shrink-0 text-xs opacity-75">{formatPhoneDisplay(patient.phone)}</span>}</Button>
                      </li>)}
                      {!candidates.length && <li className="p-2 text-sm text-muted-foreground">Nenhum paciente encontrado.</li>}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Input label="Nome completo" value={newName} required minLength={3} maxLength={120} onChange={(event) => setNewName(event.target.value)} />
                <Input label="Telefone" type="tel" value={newPhone} required maxLength={35} onChange={(event) => setNewPhone(event.target.value)} />
                <Input label="E-mail (opcional)" type="email" value={newEmail} maxLength={254} onChange={(event) => setNewEmail(event.target.value)} />
                <p className="text-xs text-muted-foreground">O cadastro será criado ao confirmar a consulta. Para menores de idade, vincule um cadastro com responsável legal.</p>
              </>
            )}
          </fieldset>
        )}
        {error && <Alert variant="destructive">{error}</Alert>}
        <div className="grid grid-cols-2 gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-700">
          {step === 1 ? <>
            <Button variant="ghost" disabled={busy} onClick={() => save("decline")}>Recusar solicitação</Button>
            <Button disabled={busy || !selectedSlot} onClick={() => { setError(""); setStep(2); }}>Próximo</Button>
          </> : <>
            <Button variant="outline" disabled={busy} onClick={() => { setError(""); setStep(1); }}>Voltar</Button>
            <Button type="submit" disabled={busy || !selectedSlot || (patientChoice === "existing" && !patientId)}>Confirmar consulta</Button>
            {timeChoice === "other" && chosenStartAt !== current && <Button className="col-span-2" variant="outline" disabled={busy || !selectedSlot} onClick={() => save("reschedule")}>Propor novo horário</Button>}
          </>}
        </div>
      </form>
    </Modal>
  );
}
