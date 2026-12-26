"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Calendar, ClipboardList, RefreshCw } from "pulsoicon-react";
import { AdminPatientRegistrationForm } from "@/components/admin/patient-registration-form";
import { useRequestSlots } from "@/components/booking/use-request-slots";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/modal";
import { useConfirm } from "@/components/ui/feedback-provider";
import { buildWhatsAppLink, formatPhoneDisplay, normalizeWhatsAppNumber } from "@/lib/phone-utils";
import { formatDate, formatModality, formatTime, toLocalDateString } from "@/lib/utils";

type RequestItem = {
  id: string;
  fullName: string;
  phone: string;
  serviceId: string | null;
  serviceName: string;
  modality: string;
  requestedStartAt: string;
  proposedStartAt: string | null;
};
type PatientItem = { id: string; fullName: string; phone: string };
type Action = "reschedule" | "confirm" | "decline";

const successCopy = {
  reschedule: "Novo horário proposto salvo. A solicitação continua aguardando confirmação.",
  confirm: "Consulta confirmada e adicionada à agenda.",
  decline: "Solicitação recusada.",
};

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
        <Button variant="outline" size="sm" isLoading={isRefreshing} onClick={() => startRefresh(() => router.refresh())}>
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
                <Button variant="outline" onClick={() => setSelected(item)}>Analisar solicitação</Button>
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
  const [date, setDate] = useState(currentDate < today ? today : currentDate);
  const [startAt, setStartAt] = useState(current);
  const [patientId, setPatientId] = useState("");
  const [query, setQuery] = useState(request.fullName);
  const [createdPatient, setCreatedPatient] = useState<PatientItem | null>(null);
  const [registering, setRegistering] = useState(false);
  const [registrationBusy, setRegistrationBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const submitting = useRef(false);
  const confirm = useConfirm();
  const availability = useRequestSlots(request.serviceId ?? "", date >= today && date <= lastDay ? date : "", true, revision);
  const slotAvailable = availability.slots.some((slot) => slot.startAt === startAt);
  const phone = normalizeWhatsAppNumber(request.phone);
  const term = query.trim().toLowerCase();
  const candidateIds = new Set<string>();
  const candidates = [...(createdPatient ? [createdPatient] : []), ...patients].filter((patient) => {
    if (candidateIds.has(patient.id)) return false;
    candidateIds.add(patient.id);
    const patientPhone = normalizeWhatsAppNumber(patient.phone);
    return patient.id === patientId || patientPhone === phone || patient.fullName.toLowerCase().includes(term) ||
      (!!term.match(/^\d+$/) && patientPhone.includes(term));
  }).slice(0, 40);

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
      const response = await fetch(`/api/admin/booking-requests/${request.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "decline" ? { action } : { action, startAt, patientId }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 409) setRevision((value) => value + 1);
        throw new Error(data.error || "Não foi possível atualizar a solicitação.");
      }
      onDone(action, data.proposedStartAt);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Tente novamente.");
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  return (
    <Modal isOpen onClose={onClose} title={registrationBusy || registering ? "Cadastrar paciente" : "Analisar solicitação"} maxWidth="lg" preventClose={busy || registrationBusy}>
      {registering ? (
        <AdminPatientRegistrationForm embedded contactOnly initialContact={{ fullName: request.fullName, phone: request.phone }} onCancel={() => setRegistering(false)}
          onSubmittingChange={setRegistrationBusy}
          onCreated={(patient) => {
            setCreatedPatient({ id: patient.id, fullName: patient.fullName, phone: request.phone });
            setPatientId(patient.id);
            setRegistering(false);
          }} />
      ) : (
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="wrap-anywhere font-semibold">{request.fullName}</p>
            <p className="wrap-anywhere text-sm text-muted-foreground">{request.serviceName} · {formatPhoneDisplay(request.phone)}</p>
            <p className="text-sm text-muted-foreground">Pedido original em {formatDate(request.requestedStartAt, timezone)} às {formatTime(request.requestedStartAt, timezone)}</p>
          </div>
          {!request.serviceId ? <Alert variant="destructive">O serviço foi removido. Recuse esta solicitação e combine outra opção com o paciente.</Alert> : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Data" type="date" min={today} max={lastDay} value={date} disabled={busy} onChange={(event) => {
                setDate(event.target.value);
                setStartAt("");
              }} />
              <Select label="Horário disponível" value={slotAvailable ? startAt : ""} disabled={busy || availability.loading || !availability.slots.length} onChange={(event) => setStartAt(event.target.value)}>
                <option value="">{availability.loading ? "Buscando horários…" : availability.slots.length ? "Escolha um horário" : "Sem horários disponíveis"}</option>
                {availability.slots.map((slot) => <option key={slot.startAt} value={slot.startAt}>{slot.formattedTime}</option>)}
              </Select>
            </div>
          )}
          {availability.error && <Alert variant="destructive">{availability.error}</Alert>}
          {request.serviceId && (
            <fieldset disabled={busy} className="space-y-2">
              <Input label="Buscar paciente" value={query} onChange={(event) => setQuery(event.target.value)} />
              <Select label="Paciente da consulta" value={patientId} onChange={(event) => setPatientId(event.target.value)}>
                <option value="">Selecione um cadastro</option>
                {candidates.map((patient) => <option key={patient.id} value={patient.id}>{patient.fullName}{patient.phone ? ` · ${formatPhoneDisplay(patient.phone)}` : ""}</option>)}
              </Select>
              <Button variant="link" onClick={() => setRegistering(true)}>Cadastrar novo paciente</Button>
            </fieldset>
          )}
          {error && <Alert variant="destructive">{error}</Alert>}
          <div className="grid gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-700 sm:grid-cols-2">
            <Button variant="outline" disabled={busy || !slotAvailable || startAt === current} onClick={() => save("reschedule")}>Salvar mudança de horário</Button>
            <Button disabled={busy || !slotAvailable || !patientId} onClick={() => save("confirm")}>Confirmar consulta</Button>
            <Button className="sm:col-span-2" variant="ghost" disabled={busy} onClick={() => save("decline")}>Recusar solicitação</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
