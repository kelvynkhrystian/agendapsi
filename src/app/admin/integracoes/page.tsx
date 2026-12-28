"use client";

import { ToastMessage } from "@/components/ui/feedback-provider";
import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { IntegrationStatusBadge } from "@/components/integrations/integration-status-badge";
import { VideoProvidersTab } from "@/components/integrations/video-providers-tab";
import { PaymentsTab } from "@/components/integrations/payments-tab";
import { EmailProvidersTab } from "@/components/integrations/email-providers-tab";
import { animateTabContent } from "@/lib/animation/gsap";
import type { HealthStatusMeta, IntegrationHealthStatus } from "@/lib/integrations-health";
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Lock,
  Mail,
  RefreshCw,
  Save,
  ShieldCheck,
  Unlock,
} from "pulsoicon-react";
import { cn } from "@/lib/utils";

interface EmailIntegrationSnapshot {
  enabled: boolean;
  mode: "DEFAULT" | "CUSTOM";
  configured: boolean;
  canSend: boolean;
  host: string;
  port: number;
  encryption: "TLS" | "SSL" | "NONE";
  user: string;
  hasPassword: boolean;
  maskedPassword: string;
  senderName: string;
  senderEmail: string;
  replyTo: string;
  hasSavedCustomCredentials: boolean;
  defaultEnvConfigured: boolean;
  defaultEnvSummary: string;
  missingFields: string[];
  status: IntegrationHealthStatus;
  healthMeta: HealthStatusMeta;
  healthMessage: string;
  lastCheckedAt: string | null;
  lastTestedAt: string | null;
}

interface IntegrationsSnapshot {
  email: EmailIntegrationSnapshot;
}

interface FeedbackState {
  type: "success" | "error" | "info";
  text: string;
}

type IntegrationTab = "email" | "consultas" | "pagamentos";

function isIntegrationTab(value: string | null): value is IntegrationTab {
  return value === "email" || value === "consultas" || value === "pagamentos";
}

export default function AdminIntegrationsPage() {
  return <Suspense><AdminIntegrationsContent /></Suspense>;
}

function AdminIntegrationsContent() {
  const tab = useSearchParams().get("tab");
  const activeTab = isIntegrationTab(tab) ? tab : tab === "video" ? "consultas" : "email";
  const tabContentRef = useRef<HTMLDivElement>(null);
  const hasMountedTabRef = useRef(false);

  const [snapshot, setSnapshot] = useState<IntegrationsSnapshot | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // ==================== ESTADO: E-MAIL ====================
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [emailMode, setEmailMode] = useState<"DEFAULT" | "CUSTOM">("DEFAULT");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpEncryption, setSmtpEncryption] = useState<"TLS" | "SSL" | "NONE">("TLS");
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [showSmtpPass, setShowSmtpPass] = useState(false);
  const [clearSmtpPass, setClearSmtpPass] = useState(false);
  const [senderEmail, setSenderEmail] = useState("");
  const [replyTo, setReplyTo] = useState("");
  const [emailDirty, setEmailDirty] = useState(false);
  const [isSavingEmail, setIsSavingEmail] = useState(false);
  const [emailRouterRefreshKey, setEmailRouterRefreshKey] = useState(0);
  const [emailFeedback, setEmailFeedback] = useState<FeedbackState | null>(null);
  const [selectedSmtpPreset, setSelectedSmtpPreset] = useState<"GMAIL" | "HOSTINGER" | "BREVO" | null>(null);

  const isBusyRef = useRef(false);
  isBusyRef.current = isSavingEmail;

  const syncEmailForm = useCallback((email: EmailIntegrationSnapshot) => {
    setEmailEnabled(email.enabled);
    setEmailMode(email.mode === "DEFAULT" ? "DEFAULT" : "CUSTOM");
    setSmtpHost(email.host || "");
    setSmtpPort(String(email.port || (email.encryption === "SSL" ? 465 : 587)));
    setSmtpEncryption(email.encryption || "TLS");
    setSmtpUser(email.user || "");
    setSmtpPass("");
    setClearSmtpPass(false);
    setSenderEmail(email.senderEmail || "");
    setReplyTo(email.replyTo || "");
    setEmailDirty(false);
  }, []);

  const fetchSnapshot = useCallback(
    async (options?: { refreshProbes?: boolean; hydrateForms?: boolean }) => {
      try {
        const url = options?.refreshProbes
          ? "/api/admin/integrations?refresh=1"
          : "/api/admin/integrations";
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) {
          setGlobalError(data.error || "Não foi possível carregar as integrações.");
          return;
        }
        const snap = data as IntegrationsSnapshot;
        setSnapshot(snap);
        setGlobalError(null);

        if (options?.hydrateForms) {
          syncEmailForm(snap.email);
        }
      } catch {
        setGlobalError("Falha de comunicação ao consultar o status das integrações.");
      } finally {
        setIsInitialLoading(false);
        setIsRefreshingAll(false);
      }
    },
    [syncEmailForm]
  );

  // Carregamento inicial
  useEffect(() => {
    void fetchSnapshot({ refreshProbes: false, hydrateForms: true });
  }, [fetchSnapshot]);

  // Animação suave ao alternar entre as abas sem recarregar a página
  useEffect(() => {
    if (!hasMountedTabRef.current) {
      hasMountedTabRef.current = true;
      return;
    }
    animateTabContent(tabContentRef.current);
  }, [activeTab]);

  // Atualização inteligente ao voltar para a aba do navegador
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && !isBusyRef.current) {
        void fetchSnapshot({ refreshProbes: true, hydrateForms: false });
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [fetchSnapshot]);

  const handleManualRefreshAll = async () => {
    setIsRefreshingAll(true);
    await fetchSnapshot({ refreshProbes: true, hydrateForms: false });
  };

  // ==================== AÇÕES: E-MAIL ====================
  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingEmail(true);
    setEmailFeedback(null);

    try {
      const res = await fetch("/api/admin/integrations/email", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: emailEnabled,
          mode: emailMode,
          host: smtpHost,
          port: smtpPort ? Number(smtpPort) : undefined,
          encryption: smtpEncryption,
          user: smtpUser,
          password: smtpPass || undefined,
          clearPassword: clearSmtpPass,
          senderEmail,
          replyTo,
          recoveryStrategy: "ADMIN_ASSISTED",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEmailFeedback({
          type: "error",
          text: data.error || "Não foi possível salvar as configurações de e-mail.",
        });
        return;
      }

      if (data.integration) {
        const nextEmail = data.integration as EmailIntegrationSnapshot;
        setSnapshot((prev) => (prev ? { ...prev, email: nextEmail } : prev));
        syncEmailForm(nextEmail);
      }
      setEmailFeedback({
        type: "success",
        text: data.message || "Configurações de e-mail salvas com sucesso!",
      });
    } catch {
      setEmailFeedback({
        type: "error",
        text: "Erro de comunicação ao salvar as configurações de e-mail.",
      });
    } finally {
      setIsSavingEmail(false);
    }
  };

  return (
    <div className="space-y-6 w-full pb-12">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="font-heading text-xl sm:text-3xl font-bold tracking-tight text-[#171717] dark:text-[#F5F5F5]">
            Integrações de Comunicação
          </h1>
          <p className="text-xs sm:text-sm text-[#737373] dark:text-[#A6A6A6] mt-1">
            Configure e-mail, consultas virtuais e pagamentos.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleManualRefreshAll}
          disabled={isInitialLoading || isRefreshingAll}
          className="gap-2 w-full sm:w-auto shrink-0"
        >
          <RefreshCw className={cn("h-4 w-4", isRefreshingAll && "animate-spin")} />
          <span>{isInitialLoading || isRefreshingAll ? "Verificando..." : "Atualizar Status"}</span>
        </Button>
      </div>

      {globalError && <ToastMessage variant="destructive">{globalError}</ToastMessage>}

      <div className="space-y-5 sm:space-y-6">
        <div className="rounded-xl border border-[#E5E5E5] dark:border-[#2C2C2C] bg-white dark:bg-[#202020] p-4 flex items-start gap-3 text-xs text-[#525252] dark:text-[#D0D0D0]">
          <ShieldCheck className="h-4 w-4 text-[var(--primary)] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            As credenciais sensíveis (senhas, API Keys e tokens) são armazenadas criptografadas e nunca retornam em texto aberto. O status exibido abaixo reflete o última verificação do provedor salvo.
          </p>
        </div>

        {isInitialLoading && (
          <div className="h-96 animate-pulse rounded-2xl bg-[#E5E5E5] dark:bg-[#202020]" aria-label="Carregando integrações" aria-busy="true" />
        )}
        {snapshot && <div ref={tabContentRef}>
          {/* ==================== ABA 1 — E-MAIL ==================== */}
          {activeTab === "email" && <section aria-label="E-mail">
            <div className="space-y-5">
              <EmailProvidersTab refreshSignal={emailRouterRefreshKey} />

              <details className="group rounded-2xl border border-[#E5E5E5] dark:border-[#262626] bg-white dark:bg-[#141414] overflow-hidden">
                <summary className="list-none cursor-pointer px-5 py-4 flex items-center justify-between gap-3 hover:bg-[#FAFAFA] dark:hover:bg-[#191919] transition-colors select-none">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-xl bg-[#F5F5F5] dark:bg-[#222222] text-[#737373] dark:text-[#A3A3A3] flex items-center justify-center shrink-0">
                      <Mail className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
                        Configurações Avançadas, Recuperação de Senha e Fallback Padrão Chamada PSI
                      </p>
                      <p className="text-xs text-[#737373] dark:text-[#888888] truncate">
                        Usado automaticamente apenas quando nenhum provedor da lista acima estiver ativo
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[var(--primary)] shrink-0 group-open:hidden">
                    Expandir
                  </span>
                  <span className="text-xs font-semibold text-[#737373] shrink-0 hidden group-open:inline">
                    Recolher
                  </span>
                </summary>

                <Card className="border-0 border-t border-[#E5E5E5] dark:border-[#2C2C2C] rounded-none shadow-none">
              <CardHeader className="border-b border-[#E5E5E5] dark:border-[#2C2C2C] py-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <CardTitle className="text-sm">Fallback Padrão &amp; Recuperação de Senha</CardTitle>
                    <CardDescription className="text-xs">
                      Configure o endereço de envio e a recuperação de acesso.
                    </CardDescription>
                  </div>

                </div>
              </CardHeader>

              <CardContent className="pt-5 space-y-5">
                <IntegrationStatusBadge
                  enabled={emailEnabled}
                  status={snapshot.email.status}
                  healthMeta={snapshot.email.healthMeta}
                  healthMessage={snapshot.email.healthMessage}
                  lastCheckedAt={snapshot.email.lastCheckedAt}
                />

                <form onSubmit={handleSaveEmail} className="space-y-5">
                  {/* Aviso e estratégia de recuperação quando E-mail está desativado */}
                  {!emailEnabled && (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-[#1B1B1B] p-4 space-y-4">
                      <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-300">
                        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="font-semibold">
                            Atenção: o canal de e-mail está desativado
                          </p>
                          <p className="leading-relaxed opacity-90">
                            Com o e-mail desativado, a recuperação de acesso será assistida pelo consultório. A tela de recuperação exibirá os canais de contato cadastrados.
                          </p>
                        </div>
                      </div>

                    </div>
                  )}

                  {/* Seletor de Modo: E-mail Padrão vs E-mail Personalizado */}
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#404040] dark:text-[#E5E5E5]">
                      Modo de Envio
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setEmailMode("DEFAULT");
                          setEmailDirty(true);
                        }}
                        className={cn(
                          "text-left rounded-xl border p-3.5 transition-colors cursor-pointer",
                          emailMode === "DEFAULT"
                            ? "border-[var(--primary)] bg-[var(--primary)]/10 dark:border-[#525252] dark:bg-[#292929]"
                            : "border-[#E5E5E5] dark:border-[#393939] bg-white dark:bg-[#1B1B1B] hover:bg-[#F8F8F8] dark:hover:bg-[#242424]"
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
                            E-mail Padrão Chamada PSI
                          </span>
                          <Badge
                            variant={snapshot.email.defaultEnvConfigured ? "success" : "secondary"}
                            size="sm"
                          >
                            {snapshot.email.defaultEnvConfigured ? "Pronto para uso" : "Não configurado no .env"}
                          </Badge>
                        </div>
                        <p className="text-xs text-[#737373] dark:text-[#A6A6A6] mt-1">
                          Envios automáticos em nome do Chamada PSI sem necessidade de cadastro ou servidor externo.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEmailMode("CUSTOM");
                          setEmailDirty(true);
                        }}
                        className={cn(
                          "text-left rounded-xl border p-3.5 transition-colors cursor-pointer",
                          emailMode === "CUSTOM"
                            ? "border-[var(--primary)] bg-[var(--primary)]/10 dark:border-[#525252] dark:bg-[#292929]"
                            : "border-[#E5E5E5] dark:border-[#393939] bg-white dark:bg-[#1B1B1B] hover:bg-[#F8F8F8] dark:hover:bg-[#242424]"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
                            E-mail Personalizado
                          </span>
                          {snapshot.email.hasSavedCustomCredentials && (
                            <Badge variant="outline" size="sm">
                              Dados salvos
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-[#737373] dark:text-[#A6A6A6] mt-1">
                          Configure seu próprio servidor SMTP (Hostinger, cPanel, Google Workspace, SES ou SendGrid).
                        </p>
                      </button>
                    </div>
                  </div>

                  {emailMode === "DEFAULT" ? (
                    <div className="rounded-xl border border-[#E5E5E5] dark:border-[#333333] bg-[#F8F8F8] dark:bg-[#141414] p-4 space-y-4 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <p className="font-semibold text-[#171717] dark:text-[#F5F5F5]">
                            Modo E-mail Padrão Chamada PSI (Zero Cadastro • Pronto para Uso)
                          </p>
                          <p className="text-[#525252] dark:text-[#D0D0D0]">
                            {snapshot.email.defaultEnvSummary}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEmailMode("CUSTOM");
                            setEmailDirty(true);
                          }}
                          className="gap-2 w-full sm:w-auto shrink-0"
                        >
                          <Unlock className="h-3.5 w-3.5" />
                          <span>Desbloquear SMTP Personalizado</span>
                        </Button>
                      </div>

                      {!snapshot.email.defaultEnvConfigured && (
                        <Alert variant="warning">
                          Nenhum provedor de e-mail padrão foi configurado no ambiente do servidor (.env). Enquanto não houver um servidor SMTP padrão definido pelo desenvolvedor, o modo padrão não realizará envios reais. Desbloqueie a configuração SMTP personalizada caso deseje usar seu próprio servidor agora.
                        </Alert>
                      )}

                      <div className="rounded-xl border border-amber-500/25 bg-amber-50/60 dark:bg-amber-950/20 p-3 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                        O nome exibido no remetente vem do campo Nome do Consultório / Site.
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                        <Input
                          label="E-mail de Envio"
                          type="email"
                          placeholder="notificacoes@chamadapsi.app"
                          value={senderEmail}
                          onChange={(e) => {
                            setSenderEmail(e.target.value);
                            setEmailDirty(true);
                          }}
                        />
                        <Input
                          label="E-mail de Resposta / Reply-To"
                          type="email"
                          placeholder="suporte@chamadapsi.app"
                          value={replyTo}
                          onChange={(e) => {
                            setReplyTo(e.target.value);
                            setEmailDirty(true);
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-[#E5E5E5] dark:border-[#333333] bg-[#F8F8F8] dark:bg-[#141414] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 text-[#171717] dark:text-[#F5F5F5] font-medium">
                          <Unlock className="h-3.5 w-3.5 text-[var(--primary)] shrink-0" />
                          <span>Configuração SMTP personalizada desbloqueada</span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEmailMode("DEFAULT");
                            setEmailDirty(true);
                          }}
                          className="gap-1.5 text-xs w-full sm:w-auto justify-start sm:justify-center"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          <span>Voltar para E-mail Padrão</span>
                        </Button>
                      </div>

                      {/* Atalhos de preenchimento rápido (1 clique) para provedores 100% gratuitos */}
                      <div className="rounded-xl border border-[#E5E5E5] dark:border-[#2C2C2C] bg-[#FAFAFA] dark:bg-[#161616] p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-xs font-bold text-[#171717] dark:text-[#F5F5F5]">
                            Configuração Rápida (1 Clique — Opções 100% Gratuitas):
                          </span>
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                            Entrega real na caixa de entrada
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSmtpHost("smtp.gmail.com");
                              setSmtpPort("587");
                              setSmtpEncryption("TLS");
                              setSelectedSmtpPreset("GMAIL");
                              setEmailDirty(true);
                            }}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                              selectedSmtpPreset === "GMAIL"
                                ? "theme-segment-active border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]"
                                : "border-[#E5E5E5] dark:border-[#333] bg-white dark:bg-[#1E1E1E] text-[#404040] dark:text-[#D4D4D4] hover:border-[var(--primary)]/50"
                            }`}
                          >
                            Gmail Grátis (500/dia)
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSmtpHost("smtp.hostinger.com");
                              setSmtpPort("465");
                              setSmtpEncryption("SSL");
                              setSelectedSmtpPreset("HOSTINGER");
                              setEmailDirty(true);
                            }}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                              selectedSmtpPreset === "HOSTINGER"
                                ? "theme-segment-active border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]"
                                : "border-[#E5E5E5] dark:border-[#333] bg-white dark:bg-[#1E1E1E] text-[#404040] dark:text-[#D4D4D4] hover:border-[var(--primary)]/50"
                            }`}
                          >
                            Hostinger (Grátis no domínio)
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSmtpHost("smtp-relay.brevo.com");
                              setSmtpPort("587");
                              setSmtpEncryption("TLS");
                              setSelectedSmtpPreset("BREVO");
                              setEmailDirty(true);
                            }}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                              selectedSmtpPreset === "BREVO"
                                ? "theme-segment-active border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]"
                                : "border-[#E5E5E5] dark:border-[#333] bg-white dark:bg-[#1E1E1E] text-[#404040] dark:text-[#D4D4D4] hover:border-[var(--primary)]/50"
                            }`}
                          >
                            Brevo Grátis (300/dia)
                          </button>
                        </div>

                        {selectedSmtpPreset === "GMAIL" && (
                          <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/20 text-[11px] text-[#404040] dark:text-[#D4D4D4] leading-relaxed">
                            <strong>Gmail 100% gratuito (até 500 e-mails/dia):</strong> coloque seu <code>@gmail.com</code> no campo Usuário/Remetente e gere uma <strong>Senha de App</strong> de 16 letras em{" "}
                            <a
                              href="https://myaccount.google.com/apppasswords"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[var(--primary)] font-bold underline"
                            >
                              myaccount.google.com/apppasswords
                            </a>{" "}
                            (requer Verificação em 2 Etapas ativa no Google) para colar em <strong>Senha SMTP</strong>.
                          </div>
                        )}

                        {selectedSmtpPreset === "HOSTINGER" && (
                          <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/20 text-[11px] text-[#404040] dark:text-[#D4D4D4] leading-relaxed">
                            <strong>Hostinger Grátis:</strong> crie uma caixa profissional no painel da Hostinger (ex: <code>contato@seudominio.com.br</code>) e informe esse e-mail e a senha dela nos campos abaixo.
                          </div>
                        )}

                        {selectedSmtpPreset === "BREVO" && (
                          <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/20 text-[11px] text-[#404040] dark:text-[#D4D4D4] leading-relaxed">
                            <strong>Brevo Grátis (300 e-mails/dia sem cartão):</strong> crie sua conta em{" "}
                            <a
                              href="https://app.brevo.com"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[var(--primary)] font-bold underline"
                            >
                              app.brevo.com
                            </a>{" "}
                            e copie o Login SMTP e Chave SMTP em <em>SMTP &amp; API</em>.
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <Input
                          label="Host SMTP *"
                          placeholder="smtp.seuconsultorio.com.br"
                          value={smtpHost}
                          onChange={(e) => {
                            setSmtpHost(e.target.value);
                            setEmailDirty(true);
                          }}
                        />

                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Porta *"
                    type="number"
                    min={1}
                    max={65535}
                    className="tabular-nums"
                    placeholder="587"
                    value={smtpPort}
                    onChange={(e) => {
                      setSmtpPort(e.target.value);
                      setEmailDirty(true);
                    }}
                  />

                  <Select
                    label="Criptografia"
                    value={smtpEncryption}
                    onChange={(e) => {
                      const nextEnc = e.target.value as "TLS" | "SSL" | "NONE";
                      setSmtpEncryption(nextEnc);
                      if (smtpPort === "587" || smtpPort === "465" || smtpPort === "25" || !smtpPort) {
                        setSmtpPort(nextEnc === "SSL" ? "465" : nextEnc === "NONE" ? "25" : "587");
                      }
                      setEmailDirty(true);
                    }}
                  >
                    <option value="TLS">STARTTLS (587)</option>
                    <option value="SSL">SSL / TLS (465)</option>
                    <option value="NONE">Sem TLS (25)</option>
                  </Select>
                </div>

                <Input
                  label="Usuário / Login SMTP *"
                  placeholder="contato@seuconsultorio.com.br"
                  value={smtpUser}
                  onChange={(e) => {
                    setSmtpUser(e.target.value);
                    setEmailDirty(true);
                  }}
                />

                <div className="space-y-1.5">
                  <Input
                    label={
                      snapshot.email.hasPassword && !clearSmtpPass
                        ? "Senha SMTP (Salva — preencha apenas para substituir)"
                        : "Senha SMTP *"
                    }
                    type={showSmtpPass ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder={
                      snapshot.email.hasPassword && !clearSmtpPass
                        ? snapshot.email.maskedPassword || "••••••••"
                        : "Digite a senha ou App Password"
                    }
                    value={smtpPass}
                    onChange={(e) => {
                      setSmtpPass(e.target.value);
                      setClearSmtpPass(false);
                      setEmailDirty(true);
                    }}
                    rightIcon={
                      <button
                        type="button"
                        onClick={() => setShowSmtpPass((v) => !v)}
                        className="pointer-events-auto cursor-pointer text-[#737373] hover:text-[#171717] dark:text-[#A6A6A6] dark:hover:text-[#F5F5F5]"
                        aria-label={showSmtpPass ? "Ocultar senha SMTP" : "Exibir senha SMTP"}
                      >
                        {showSmtpPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    }
                  />
                  {snapshot.email.hasPassword && !smtpPass && (
                    <button
                      type="button"
                      onClick={() => {
                        setClearSmtpPass((prev) => !prev);
                        setEmailDirty(true);
                      }}
                      className="text-[11px] font-medium text-[#737373] dark:text-[#A6A6A6] hover:text-red-600 dark:hover:text-red-400 underline cursor-pointer"
                    >
                      {clearSmtpPass
                        ? "Remoção pendente ao salvar (clique para cancelar)"
                        : "Limpar senha salva"}
                    </button>
                  )}
                </div>


                <Input
                  label="E-mail de Envio (From)"
                  type="email"
                  placeholder="noreply@seuconsultorio.com.br"
                  value={senderEmail}
                  onChange={(e) => {
                    setSenderEmail(e.target.value);
                    setEmailDirty(true);
                  }}
                />

                <div className="md:col-span-2">
                  <Input
                    label="E-mail de Resposta (Reply-To)"
                    type="email"
                    placeholder="atendimento@seuconsultorio.com.br"
                    value={replyTo}
                    onChange={(e) => {
                      setReplyTo(e.target.value);
                      setEmailDirty(true);
                    }}
                  />
                </div>
                      </div>
                    </div>
            )}

            {emailFeedback && (
              <ToastMessage variant={
                  emailFeedback.type === "error"
                    ? "destructive"
                    : emailFeedback.type === "info"
                    ? "info"
                    : "success"
                }>{emailFeedback.text}</ToastMessage>
            )}

            {emailDirty && (
              <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                Há alterações não salvas na seção de E-mail.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E5E5E5] dark:border-[#2C2C2C]">
              <p className="text-xs text-[#737373] dark:text-[#888888]">
                Salve as alterações para atualizar a configuração de envio.
              </p>
              <Button data-save-action
                type="submit"
                variant="primary"
                isLoading={isSavingEmail}
                className="gap-2 w-full sm:w-auto"
              >
                <Save className="h-4 w-4 shrink-0" />
                <span>Salvar Alterações</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
              </details>
            </div>
          </section>}

          {/* ==================== ABA 4 — CONSULTAS VIRTUAIS ==================== */}
          {activeTab === "consultas" && <section aria-label="Consultas Virtuais">
            <VideoProvidersTab />
          </section>}

          {/* ==================== ABA 5 — PAGAMENTOS ==================== */}
          {activeTab === "pagamentos" && <section aria-label="Pagamentos">
            <PaymentsTab />
          </section>}
        </div>}
      </div>
    </div>
  );
}
