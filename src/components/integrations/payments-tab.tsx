"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import {
  PROVIDERS_META,
  PROVIDER_KEY_TO_SLUG,
} from "./payment-provider-form";
import {
  CreditCard,
  ChevronRight,
  Loader2,
  RefreshCw,
  Store,
} from "pulsoicon-react";
import { cn } from "@/lib/utils";
import type { GatewayConfigDTO, PaymentProviderKey } from "@/lib/payments/types";

// Ordem dos gateways: Presencial em primeiro, seguido pelos gateways online
const GATEWAY_ORDER: PaymentProviderKey[] = [
  "IN_PERSON",
  "MERCADO_PAGO",
  "ASAAS",
  "PAGBANK",
];

export function PaymentsTab() {
  const router = useRouter();
  const [gateways, setGateways] = useState<GatewayConfigDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpdating, setIsUpdating] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Carrega configurações dos gateways
  const fetchGateways = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await fetch("/api/admin/integrations/payments");
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Não foi possível carregar os gateways de pagamento.");
      }

      setGateways(data.gateways || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro ao carregar configurações.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGateways();
  }, [fetchGateways]);

  // Alterna ativação de um gateway diretamente pelo toggle
  const handleToggleGateway = async (providerKey: PaymentProviderKey, nextEnabled: boolean) => {
    setIsUpdating(providerKey);
    setError(null);
    setFeedback(null);

    // Atualização otimista local
    setGateways((prev) =>
      prev.map((g) => (g.providerKey === providerKey ? { ...g, isEnabled: nextEnabled } : g))
    );

    try {
      const res = await fetch("/api/admin/integrations/payments", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerKey,
          isEnabled: nextEnabled,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Falha ao atualizar status do gateway.");
      }

      const meta = PROVIDERS_META[providerKey];
      setFeedback(
        nextEnabled
          ? `${meta.name} foi ativado com sucesso.`
          : `${meta.name} foi desativado.`
      );
      await fetchGateways();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro ao salvar alteração.");
      await fetchGateways(); // reverte estado
    } finally {
      setIsUpdating(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-12 text-[#888888] text-xs">
        <Loader2 className="h-5 w-5 animate-spin mr-2 text-[var(--primary)]" />
        Carregando integrações de pagamento...
      </div>
    );
  }

  // Lista ordenada dos gateways com Presencial em primeiro
  const orderedGateways = GATEWAY_ORDER.map((key) => {
    const found = gateways.find((g) => g.providerKey === key);
    return {
      key,
      meta: PROVIDERS_META[key],
      data: found,
    };
  });

  return (
    <div className="space-y-6">
      {/* Cabeçalho da Aba */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#262626]">
        <div>
          <h2 className="text-base font-bold text-[#F5F5F5] flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-[var(--primary)]" />
            <span>Gateways e Métodos de Pagamento</span>
          </h2>
          <p className="text-xs text-[#888888] mt-0.5">
            Gerencie os provedores disponíveis para os seus pacientes. Múltiplos gateways podem permanecer ativos simultaneamente.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={fetchGateways}
          disabled={isLoading || isUpdating !== null}
          className="h-9 text-xs gap-1.5 shrink-0 self-start sm:self-auto rounded-xl bg-[#1C1C1C] border-[#2E2E2E] text-[#D4D4D4] hover:text-white hover:bg-[#262626]"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", isLoading && "animate-spin")} />
          <span>Atualizar Status</span>
        </Button>
      </div>

      {/* Alertas */}
      {error && (
        <Alert variant="destructive" className="text-xs">
          {error}
        </Alert>
      )}

      {feedback && (
        <Alert variant="success" className="text-xs">
          {feedback}
        </Alert>
      )}

      {/* Grid de 4 Cards em Linha no Desktop (lg:grid-cols-4) com Design Dark */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {orderedGateways.map(({ key, meta, data }) => {
          const isEnabled = data?.isEnabled ?? false;
          const isSandbox = data?.isSandbox ?? true;
          const configSlug = PROVIDER_KEY_TO_SLUG[key];

          return (
            <div
              key={key}
              role="button"
              tabIndex={0}
              onClick={() => router.push(`/admin/integracoes/pagamentos/${configSlug}`)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  router.push(`/admin/integracoes/pagamentos/${configSlug}`);
                }
              }}
              className={cn(
                "group relative p-5 rounded-2xl border transition-all duration-200 cursor-pointer select-none flex flex-col justify-between",
                "bg-[#141414] border-[#262626] hover:border-[var(--primary)]/60 hover:bg-[#181818] shadow-sm",
                !isEnabled && "opacity-80 hover:opacity-100"
              )}
            >
              <div className="space-y-4">
                {/* Cabeçalho do Card: Ícone e Toggle Switch */}
                <div className="flex items-center justify-between gap-3">
                  <div
                    className={cn(
                      "w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 border border-[#2A2A2A]",
                      meta.iconBg,
                      meta.iconColor
                    )}
                  >
                    {key === "IN_PERSON" ? <Store className="h-5 w-5" /> : meta.badgeCode}
                  </div>

                  {/* Toggle Switch (Mesmo componente e animação de Horários) */}
                  <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                    <ToggleSwitch
                      checked={isEnabled}
                      disabled={isUpdating === key}
                      onChange={(val) => handleToggleGateway(key, val)}
                      label={`Alternar ativação de ${meta.name}`}
                    />
                  </div>
                </div>

                {/* Nome do Gateway e Badges Lado a Lado (Ativo/Inativo e Teste/Oficial) */}
                <div className="space-y-1.5">
                  <h3 className="text-sm font-bold text-[#F5F5F5] group-hover:text-[var(--primary)] transition-colors truncate">
                    {meta.name}
                  </h3>

                  {/* Badges de Status no Topo Lado a Lado */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {/* Badge: Ativo / Inativo */}
                    <span
                      className={cn(
                        "text-[10px] font-semibold px-2 py-0.5 rounded-md border shrink-0",
                        isEnabled
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
                          : "bg-[#222222] text-[#888888] border-[#333333]"
                      )}
                    >
                      {isEnabled ? "Ativo" : "Inativo"}
                    </span>

                    {/* Badge: Teste (no lugar de Sandbox) / Oficial (no lugar de Produção) */}
                    {key !== "IN_PERSON" && (
                      <span
                        className={cn(
                          "text-[10px] font-semibold px-2 py-0.5 rounded-md border shrink-0",
                          isSandbox
                            ? "bg-amber-500/10 text-amber-400 border-amber-500/25"
                            : "bg-sky-500/10 text-sky-400 border-sky-500/25"
                        )}
                      >
                        {isSandbox ? "Teste" : "Oficial"}
                      </span>
                    )}
                  </div>
                </div>

                {/* Descrição Curta */}
                <p className="text-xs text-[#8E8E8E] line-clamp-3 leading-relaxed">
                  {meta.shortDesc}
                </p>
              </div>

              {/* Rodapé: Apenas ação limpa Configurar */}
              <div className="pt-3 mt-4 border-t border-[#222222] flex items-center justify-between text-xs font-medium text-[#A3A3A3] group-hover:text-white transition-colors">
                <span>Configurar</span>
                <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 text-[#777777] group-hover:text-white" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
