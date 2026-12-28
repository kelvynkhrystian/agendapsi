"use client";

import { ToastMessage } from "@/components/ui/feedback-provider";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Calendar, CheckCircle2 } from "pulsoicon-react";
import { BookingHeader } from "@/components/booking/booking-header";
import { useRequestSlots } from "@/components/booking/use-request-slots";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";

type Service = { id: string; name: string; durationMinutes: number; modalities: Array<"ONLINE" | "PRESENTIAL"> };
const modalityLabels = { ONLINE: "Online", PRESENTIAL: "Presencial" };

export function WhatsAppRequestForm({ services, today, lastDay, contactReady }: {
  services: Service[]; today: string; lastDay: string; contactReady: boolean;
}) {
  const [serviceId, setServiceId] = useState("");
  const [modality, setModality] = useState<"ONLINE" | "PRESENTIAL" | "">("");
  const [date, setDate] = useState("");
  const [startAt, setStartAt] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [whatsappUrl, setWhatsappUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const lastSubmission = useRef<{ key: string; id: string } | null>(null);
  const submitting = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get("serviceId");
    const service = services.find((item) => item.id === requestedId);
    if (!service) return;
    setServiceId(service.id);
    const requestedModality = service.modalities.find((item) => item === params.get("modality"));
    if (requestedModality || service.modalities.length === 1) setModality(requestedModality || service.modalities[0]);
    const requestedDate = params.get("date");
    if (requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) && requestedDate >= today && requestedDate <= lastDay) {
      setDate(requestedDate);
      setStartAt(params.get("startAt") || "");
    }
  }, [services, today, lastDay]);

  const service = services.find((item) => item.id === serviceId);
  const availability = useRequestSlots(serviceId, date, false, revision);
  const slotAvailable = availability.slots.some((slot) => slot.startAt === startAt);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !slotAvailable) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const values = { serviceId, modality, date, startAt, fullName: fullName.trim(), phone: phone.trim(), email: email.trim() || undefined };
      const key = JSON.stringify(values);
      if (lastSubmission.current?.key !== key) lastSubmission.current = { key, id: crypto.randomUUID() };
      const response = await fetch("/api/public/booking-requests", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, id: lastSubmission.current.id }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 409) {
          setStartAt("");
          setRevision((current) => current + 1);
        }
        throw new Error(data.error || "Não foi possível registrar sua solicitação.");
      }
      setWhatsappUrl(data.whatsappUrl);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Tente novamente.");
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  return (
    <div className="public-flow-root min-h-screen">
      <BookingHeader siteLayout compact backLink={{ href: "/", transitionTypes: ["booking-back"] }} />
      <main className="mx-auto w-full max-w-2xl px-4 pb-12 pt-24 sm:px-6 sm:pt-28">
        <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white text-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-50">
          <header className="flex gap-3 border-b border-neutral-200 p-5 dark:border-neutral-700 sm:p-6">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
              {whatsappUrl ? <CheckCircle2 className="size-5" /> : <Calendar className="size-5" />}
            </span>
            <div>
              <h1 className="text-xl font-heading font-semibold">{whatsappUrl ? "Solicitação recebida" : "Solicitar horário"}</h1>
              <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
                {whatsappUrl ? "Continue pelo WhatsApp e aguarde a confirmação do consultório." : "Escolha um horário e continue pelo WhatsApp. O consultório confirma a consulta com você."}
              </p>
            </div>
          </header>
          {whatsappUrl ? (
            <div className="space-y-4 p-5 sm:p-6">
              <a href={whatsappUrl} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--button-bg)] px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2">
                <WhatsAppIcon className="size-4" variant="white" /> Continuar no WhatsApp
              </a>
              <Link href="/" className="block text-center text-sm underline underline-offset-4">Voltar ao site</Link>
            </div>
          ) : !contactReady || !services.length ? (
            <div className="space-y-4 p-5 sm:p-6">
              <p>As solicitações pelo site estão indisponíveis no momento.</p>
              <Link href="/#localizacao" className="text-sm underline underline-offset-4">Ver formas de contato</Link>
            </div>
          ) : (
            <form onSubmit={submit} className="p-5 sm:p-6">
              <fieldset disabled={busy} className="space-y-4">
                <Select label="Serviço" value={serviceId} required onChange={(event) => {
                  const next = services.find((item) => item.id === event.target.value);
                  setServiceId(event.target.value);
                  setStartAt("");
                  setModality(next?.modalities.length === 1 ? next.modalities[0] : "");
                }}>
                  <option value="">Escolha um serviço</option>
                  {services.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.durationMinutes} min</option>)}
                </Select>
                {(service?.modalities.length ?? 0) > 1 && (
                  <Select label="Modalidade" value={modality} required onChange={(event) => setModality(event.target.value as typeof modality)}>
                    <option value="">Escolha a modalidade</option>
                    {service?.modalities.map((item) => <option key={item} value={item}>{modalityLabels[item]}</option>)}
                  </Select>
                )}
                {service?.modalities.length === 1 && <p className="text-sm text-neutral-600 dark:text-neutral-300">Atendimento {modalityLabels[service.modalities[0]].toLowerCase()}</p>}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input label="Data" type="date" min={today} max={lastDay} value={date} required disabled={!serviceId} onChange={(event) => {
                    setDate(event.target.value);
                    setStartAt("");
                  }} />
                  <Select label="Horário" value={slotAvailable ? startAt : ""} required disabled={availability.loading || !availability.slots.length} onChange={(event) => setStartAt(event.target.value)}>
                    <option value="">{availability.loading ? "Buscando horários…" : !date ? "Escolha uma data" : !availability.slots.length ? "Sem horários" : "Escolha um horário"}</option>
                    {availability.slots.map((slot) => <option key={slot.startAt} value={slot.startAt}>{slot.formattedTime}</option>)}
                  </Select>
                </div>
                {availability.error && <Alert variant="destructive">{availability.error}</Alert>}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input label="Nome completo" autoComplete="name" value={fullName} required minLength={3} maxLength={120} onChange={(event) => setFullName(event.target.value)} />
                  <Input label="Seu WhatsApp com DDD" type="tel" autoComplete="tel" value={phone} required maxLength={35} onChange={(event) => setPhone(event.target.value)} />
                </div>
                <Input label="E-mail (opcional)" type="email" autoComplete="email" value={email} maxLength={254} onChange={(event) => setEmail(event.target.value)} />
                {error && <ToastMessage variant="destructive">{error}</ToastMessage>}
                <Button type="submit" className="min-h-11 w-full" disabled={!slotAvailable || !modality} isLoading={busy}>Solicitar horário</Button>
              </fieldset>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
