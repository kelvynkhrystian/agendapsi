"use client";

import { useEffect, useState } from "react";
import { User } from "pulsoicon-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/feedback-provider";
import { ToggleSwitch } from "@/components/ui/toggle-switch";

export function usePatientPortalMode() {
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/patient-portal", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const settings = await response.json();
        if (!controller.signal.aborted) setEnabled(settings.enabled);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  return { enabled, setEnabled, loading, failed };
}

export function PatientPortalSettingsCard() {
  const { enabled, loading, failed, setEnabled } = usePatientPortalMode();
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  async function save(value: boolean) {
    setSaving(true);
    try {
      const response = await fetch("/api/admin/patient-portal", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: value }),
      });
      if (!response.ok) throw new Error();
      setEnabled(value);
      toast.success(value ? "Painel do paciente ativado." : "Modo interno ativado.");
    } catch {
      toast.error("Não foi possível salvar a configuração.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card role="region" aria-labelledby="patient-portal-title" className="rounded-2xl border border-[#E5E5E5] dark:border-[#2A2A2A] bg-white dark:bg-[#191919] shadow-2xs dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
      <CardHeader className="pb-4 border-b border-[#E5E5E5] dark:border-[#262626]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-[var(--primary)]/12 border border-[var(--primary)]/20 text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5">
              <User aria-hidden="true" className="h-4 w-4" />
            </span>
            <div className="space-y-0.5">
              <CardTitle id="patient-portal-title" className="text-base font-semibold">Painel do paciente</CardTitle>
              <CardDescription className="text-xs">
                Desative para gerenciar os atendimentos pelo admin e compartilhar formulários por link.
              </CardDescription>
            </div>
          </div>
          <ToggleSwitch
            checked={enabled}
            disabled={loading || saving || failed}
            onChange={save}
            label="Disponibilizar painel do paciente"
            className="mt-1 aria-checked:bg-[var(--configured-panel-highlight)] focus-visible:ring-2 focus-visible:ring-[var(--configured-panel-highlight)] focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          />
        </div>
      </CardHeader>
      <CardContent className="pt-5 text-xs">
        <p aria-live="polite" className="flex items-center gap-2 text-[#525252] dark:text-[#A6A6A6]">
          <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${enabled && !loading && !failed ? "bg-[var(--configured-panel-highlight)]" : "bg-muted-foreground"}`} />
          {failed ? "Não foi possível carregar a configuração." : loading ? "Carregando configuração…" : saving ? "Salvando configuração…" : enabled ? "Painel disponível para os pacientes." : "Modo interno ativo. Cadastro sem senha e sem e-mail de acesso."}
        </p>
      </CardContent>
    </Card>
  );
}
