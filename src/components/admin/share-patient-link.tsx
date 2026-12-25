"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/feedback-provider";

export function SharePatientLink({ link, target, canEmail }: {
  link: string;
  target: { kind: "form"; token: string } | { kind: "meeting"; appointmentId: string };
  canEmail: boolean;
}) {
  const [sending, setSending] = useState(false);
  const { toast } = useToast();

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copiado.");
    } catch {
      toast.error("Selecione o endereço no campo para copiar.");
    }
  }

  async function send() {
    setSending(true);
    try {
      const response = await fetch("/api/admin/share-link", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(target),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      toast.success("Link enviado por e-mail.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar o e-mail.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-3">
      <input aria-label="Endereço do link" readOnly value={link} onFocus={(event) => event.currentTarget.select()} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" type="button" variant="outline" onClick={copy}>Copiar link</Button>
        <Button size="sm" type="button" variant="outline" onClick={send} disabled={!canEmail || sending}>
          {sending ? "Enviando…" : "Enviar por e-mail"}
        </Button>
      </div>
      {!canEmail && <p className="text-xs text-muted-foreground">O paciente está sem e-mail de contato.</p>}
    </div>
  );
}

export function ShareGoogleMeet({ appointmentId }: { appointmentId: string }) {
  const [meeting, setMeeting] = useState<{ link: string; canEmail: boolean } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/share-link?appointmentId=${encodeURIComponent(appointmentId)}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (!controller.signal.aborted) setMeeting(data); })
      .catch(() => {});
    return () => controller.abort();
  }, [appointmentId]);

  if (!meeting) return null;
  return (
    <section className="space-y-2 rounded-xl border border-border p-4">
      <h3 className="text-sm font-semibold">Compartilhar Google Meet</h3>
      <SharePatientLink link={meeting.link} canEmail={meeting.canEmail} target={{ kind: "meeting", appointmentId }} />
    </section>
  );
}
