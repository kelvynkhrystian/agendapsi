"use client";

import { ToastMessage } from "@/components/ui/feedback-provider";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { BookingSummaryCard } from "@/components/booking/booking-summary-card";

export function BookingRequestSteps({ step, selection, dateTime, durationMinutes, initialContact, onReview, onEdit, onSubmitted }: {
  step: 3 | 4;
  selection: { serviceId: string; serviceName: string; priceCents: number; modality: string; date: string; startAt: string };
  dateTime: string;
  durationMinutes: number;
  initialContact?: { fullName?: string; name?: string; email?: string; phone?: string | null } | null;
  onReview: () => void;
  onEdit: () => void;
  onSubmitted: (url: string) => void;
}) {
  const [fullName, setFullName] = useState(initialContact?.fullName || initialContact?.name || "");
  const [email, setEmail] = useState(initialContact?.email || "");
  const [phone, setPhone] = useState(initialContact?.phone || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ key: string; id: string } | null>(null);
  const submitting = useRef(false);

  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const values = { ...selection, fullName: fullName.trim(), phone: phone.trim(), email: email.trim() || undefined };
      const key = JSON.stringify(values);
      if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
      const response = await fetch("/api/public/booking-requests", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, id: pending.current.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível enviar a solicitação.");
      onSubmitted(result.whatsappUrl);
      window.location.assign(result.whatsappUrl);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Tente novamente.");
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  return (
    <div className="space-y-6">
      {step === 3 ? (
        <form className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6" onSubmit={(event) => {
          event.preventDefault();
          if (fullName.trim().length < 3 || phone.replace(/\D/g, "").length < 10) {
            setError("Confira o nome e o número do WhatsApp com DDD.");
            return;
          }
          setError("");
          onReview();
        }}>
          <div className="space-y-1">
            <h1 className="text-xl font-heading font-semibold">Identificação</h1>
            <p className="text-sm text-slate-600">Informe seus dados para o consultório confirmar o agendamento pelo WhatsApp.</p>
          </div>
          <Input label="Nome completo" placeholder="Ex.: Maria da Silva" autoComplete="name" value={fullName} required minLength={3} maxLength={120} onChange={(event) => setFullName(event.target.value)} />
          <Input label="WhatsApp com DDD" placeholder="(11) 99999-9999" type="tel" autoComplete="tel" value={phone} required maxLength={35} onChange={(event) => setPhone(event.target.value)} />
          <Input label="E-mail (opcional)" placeholder="nome@exemplo.com" type="email" autoComplete="email" value={email} maxLength={254} onChange={(event) => setEmail(event.target.value)} />
          <Button type="submit" className="min-h-11 w-full">Revisar solicitação</Button>
        </form>
      ) : (
        <>
          <div className="space-y-1 text-center">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Resumo do agendamento</h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Revise os dados. O consultório confirma a consulta pelo WhatsApp.
            </p>
          </div>
          <BookingSummaryCard
            serviceName={selection.serviceName}
            dateTime={dateTime}
            durationMinutes={durationMinutes}
            modality={selection.modality}
            patientName={fullName}
            priceCents={selection.priceCents}
          />
          <div className="space-y-2">
            <Button onClick={submit} isLoading={busy} className="h-12 w-full">
              <WhatsAppIcon className="size-5" variant="monochrome" />
              Confirmar agendamento
            </Button>
            <Button variant="link" disabled={busy} onClick={onEdit} className="w-full">Editar dados</Button>
          </div>
        </>
      )}
      {error && <ToastMessage variant="destructive">{error}</ToastMessage>}
    </div>
  );
}
