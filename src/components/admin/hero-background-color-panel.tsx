"use client";

import React, { useState } from "react";
import {
  Palette,
  Sparkles,
  Loader2,
  Monitor,
  Smartphone,
  RotateCcw,
  Check,
  Save,
} from "pulsoicon-react";
import { Button } from "@/components/ui/button";

export interface HeroBackgroundColorPanelProps {
  heroBgMode: "AUTO" | "MANUAL";
  onChangeMode: (mode: "AUTO" | "MANUAL") => void;
  heroBgDetectedColor: string | null;
  onChangeHeroDetectedColor: (hex: string) => void;
  heroMobileBgDetectedColor: string | null;
  onChangeHeroMobileDetectedColor: (hex: string) => void;
  heroBgCustomColor: string;
  onChangeHeroCustomColor: (hex: string) => void;
  hasDesktopMedia: boolean;
  hasMobileMedia: boolean;
  detectingColorSlot: "hero" | "hero_mobile" | null;
  onDetectColor: (slot: "hero" | "hero_mobile") => void;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  previewName?: string;
  previewTitle?: string;
  previewCrp?: string;
}

const STUDIO_BG_PRESETS: ReadonlyArray<{ label: string; hex: string }> = [
  { label: "Creme Padrão", hex: "#FAF7F2" },
  { label: "Linho Claro", hex: "#F5F1EA" },
  { label: "Estúdio Quente", hex: "#EBE9DF" },
  { label: "Areia Suave", hex: "#E6E4DA" },
  { label: "Branco Puro", hex: "#FFFFFF" },
  { label: "Gelo Neutro", hex: "#F4F6F8" },
  { label: "Pêssego Sutil", hex: "#FBF2EA" },
  { label: "Verde Névoa", hex: "#F1F6F2" },
];

function sanitizeHexInput(value: string): string {
  const clean = value.trim().toUpperCase();
  if (!clean) return "#";
  return clean.startsWith("#") ? clean.slice(0, 7) : `#${clean.slice(0, 6)}`;
}

function resolveValidHex(value: string | null | undefined, fallback = "#FAF7F2"): string {
  if (value && /^#[0-9A-Fa-f]{6}$/.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return fallback;
}

export function HeroBackgroundColorPanel({
  heroBgMode,
  onChangeMode,
  heroBgDetectedColor,
  onChangeHeroDetectedColor,
  heroMobileBgDetectedColor,
  onChangeHeroMobileDetectedColor,
  heroBgCustomColor,
  onChangeHeroCustomColor,
  hasDesktopMedia,
  hasMobileMedia,
  detectingColorSlot,
  onDetectColor,
  isDirty,
  isSaving,
  onSave,
  previewName = "Dra. Helena Martins",
  previewTitle = "PSICÓLOGA CLÍNICA",
  previewCrp = "CRP 06/184920",
}: HeroBackgroundColorPanelProps) {
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("mobile");

  const safeDesktopHex = resolveValidHex(heroBgDetectedColor, "#FAF7F2");
  const safeMobileHex = resolveValidHex(
    hasMobileMedia ? heroMobileBgDetectedColor : heroBgDetectedColor,
    safeDesktopHex
  );
  const safeCustomHex = resolveValidHex(heroBgCustomColor, safeDesktopHex);

  const activeDesktopColor = heroBgMode === "MANUAL" ? safeCustomHex : safeDesktopHex;
  const activeMobileColor = heroBgMode === "MANUAL" ? safeCustomHex : safeMobileHex;
  const previewBgColor = previewDevice === "mobile" ? activeMobileColor : activeDesktopColor;

  const handlePresetClick = (hex: string) => {
    if (heroBgMode === "MANUAL") {
      onChangeHeroCustomColor(hex);
    } else if (previewDevice === "mobile" && hasMobileMedia) {
      onChangeHeroMobileDetectedColor(hex);
    } else {
      onChangeHeroDetectedColor(hex);
    }
  };

  return (
    <div className="p-4 sm:p-5 rounded-2xl border border-[#E5E5E5] dark:border-[#2C2C2C] bg-[#FAFAFA] dark:bg-[#141414] space-y-5">
      {/* Cabeçalho + Alternador Automático / Manual */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--primary)]/12 border border-[var(--primary)]/20 text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5">
            <Palette className="w-4 h-4" />
          </div>
          <div className="space-y-0.5">
            <h4 className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F5]">
              Cor de Fundo do Hero (Integração com a Mídia)
            </h4>
            <p className="text-xs text-[#737373] dark:text-[#A6A6A6]">
              Detecte automaticamente a cor do vídeo/imagem ou ajuste manualmente o tom exato exibido no topo do Site.
            </p>
          </div>
        </div>

        {/* Modo Automático vs Manual */}
        <div className="inline-flex items-center p-1 rounded-xl bg-[#EFEFEF] dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#2C2C2C] shrink-0 self-start md:self-auto">
          <button
            type="button"
            onClick={() => onChangeMode("AUTO")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              heroBgMode === "AUTO"
                ? "bg-[var(--button-bg,var(--primary))] text-[var(--button-fg,#ffffff)] shadow-xs"
                : "text-[#525252] dark:text-[#A6A6A6] hover:text-[#171717] dark:hover:text-[#F5F5F5]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Por Mídia (Auto)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (heroBgMode !== "MANUAL" && !heroBgCustomColor) {
                onChangeHeroCustomColor(safeMobileHex);
              }
              onChangeMode("MANUAL");
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              heroBgMode === "MANUAL"
                ? "bg-[var(--button-bg,var(--primary))] text-[var(--button-fg,#ffffff)] shadow-xs"
                : "text-[#525252] dark:text-[#A6A6A6] hover:text-[#171717] dark:hover:text-[#F5F5F5]"
            }`}
          >
            <Palette className="w-3.5 h-3.5 shrink-0" />
            <span>Cor Única Manual</span>
          </button>
        </div>
      </div>

      {/* Corpo: Controles à esquerda + Prévia Visual ao vivo à direita */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7 flex flex-col justify-between gap-4">
          {heroBgMode === "AUTO" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Card Cor Hero Desktop */}
              <div
                onClick={() => setPreviewDevice("desktop")}
                className={`p-3.5 rounded-xl border bg-white dark:bg-[#191919] space-y-3 transition-colors cursor-pointer ${
                  previewDevice === "desktop"
                    ? "border-[var(--primary)]/60 ring-1 ring-[var(--primary)]/20"
                    : "border-[#E5E5E5] dark:border-[#2C2C2C]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#171717] dark:text-[#F5F5F5]">
                    <Monitor className="w-3.5 h-3.5 text-[var(--primary)]" />
                    <span>Hero Desktop</span>
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#F4F4F5] dark:bg-[#242424] text-[#525252] dark:text-[#CCCCCC]">
                    {safeDesktopHex}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <label
                    className="relative w-11 h-10 rounded-xl border border-[#D4D4D4] dark:border-[#3A3A3A] shadow-2xs shrink-0 overflow-hidden cursor-pointer"
                    style={{ backgroundColor: safeDesktopHex }}
                    title="Clique para trocar manualmente a cor do Hero Desktop"
                  >
                    <input
                      type="color"
                      value={safeDesktopHex}
                      onChange={(e) => onChangeHeroDetectedColor(e.target.value.toUpperCase())}
                      aria-label="Selecionar cor do Hero Desktop"
                      className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                    />
                  </label>
                  <input
                    type="text"
                    value={heroBgDetectedColor || safeDesktopHex}
                    onChange={(e) => onChangeHeroDetectedColor(sanitizeHexInput(e.target.value))}
                    maxLength={7}
                    placeholder="#FAF7F2"
                    aria-label="Código HEX da cor do Hero Desktop"
                    className="w-full h-10 rounded-xl border border-[#E5E5E5] dark:border-[#2C2C2C] bg-[#FAFAFA] dark:bg-[#121212] px-3 font-mono text-xs text-[#171717] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/30"
                  />
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPreviewDevice("desktop");
                    onDetectColor("hero");
                  }}
                  disabled={!hasDesktopMedia || detectingColorSlot !== null}
                  className="w-full h-8 text-xs gap-1.5 rounded-lg"
                >
                  {detectingColorSlot === "hero" ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[var(--primary)]" />
                  )}
                  <span>
                    {detectingColorSlot === "hero" ? "Detectando..." : "Detectar da mídia"}
                  </span>
                </Button>
              </div>

              {/* Card Cor Hero Mobile */}
              <div
                onClick={() => setPreviewDevice("mobile")}
                className={`p-3.5 rounded-xl border bg-white dark:bg-[#191919] space-y-3 transition-colors cursor-pointer ${
                  previewDevice === "mobile"
                    ? "border-[var(--primary)]/60 ring-1 ring-[var(--primary)]/20"
                    : "border-[#E5E5E5] dark:border-[#2C2C2C]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#171717] dark:text-[#F5F5F5]">
                    <Smartphone className="w-3.5 h-3.5 text-[var(--primary)]" />
                    <span>Hero Mobile</span>
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#F4F4F5] dark:bg-[#242424] text-[#525252] dark:text-[#CCCCCC]">
                    {safeMobileHex}
                  </span>
                </div>

                {hasMobileMedia ? (
                  <>
                    <div className="flex items-center gap-2.5">
                      <label
                        className="relative w-11 h-10 rounded-xl border border-[#D4D4D4] dark:border-[#3A3A3A] shadow-2xs shrink-0 overflow-hidden cursor-pointer"
                        style={{ backgroundColor: safeMobileHex }}
                        title="Clique para trocar manualmente a cor do Hero Mobile"
                      >
                        <input
                          type="color"
                          value={safeMobileHex}
                          onChange={(e) =>
                            onChangeHeroMobileDetectedColor(e.target.value.toUpperCase())
                          }
                          aria-label="Selecionar cor do Hero Mobile"
                          className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                        />
                      </label>
                      <input
                        type="text"
                        value={heroMobileBgDetectedColor || safeMobileHex}
                        onChange={(e) =>
                          onChangeHeroMobileDetectedColor(sanitizeHexInput(e.target.value))
                        }
                        maxLength={7}
                        placeholder="#FAF7F2"
                        aria-label="Código HEX da cor do Hero Mobile"
                        className="w-full h-10 rounded-xl border border-[#E5E5E5] dark:border-[#2C2C2C] bg-[#FAFAFA] dark:bg-[#121212] px-3 font-mono text-xs text-[#171717] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/30"
                      />
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewDevice("mobile");
                        onDetectColor("hero_mobile");
                      }}
                      disabled={detectingColorSlot !== null}
                      className="w-full h-8 text-xs gap-1.5 rounded-lg"
                    >
                      {detectingColorSlot === "hero_mobile" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-[var(--primary)]" />
                      )}
                      <span>
                        {detectingColorSlot === "hero_mobile"
                          ? "Detectando..."
                          : "Detectar da mídia"}
                      </span>
                    </Button>
                  </>
                ) : (
                  <div className="p-3 rounded-lg bg-[#F8F8F8] dark:bg-[#141414] border border-dashed border-[#E5E5E5] dark:border-[#2C2C2C] text-[11px] text-[#737373] dark:text-[#A6A6A6] leading-relaxed">
                    Sem mídia exclusiva mobile — herda automaticamente a cor do <strong>Hero Desktop</strong> ({safeDesktopHex}).
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* MODO COR ÚNICA MANUAL */
            <div className="p-4 rounded-xl border border-[#E5E5E5] dark:border-[#2C2C2C] bg-white dark:bg-[#191919] space-y-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-[#171717] dark:text-[#F5F5F5]">
                  Cor Personalizada (Desktop e Mobile)
                </span>
                <button
                  type="button"
                  onClick={() => onChangeHeroCustomColor(safeMobileHex)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Puxar cor detectada ({safeMobileHex})</span>
                </button>
              </div>

              <div className="flex items-center gap-3">
                <label
                  className="relative w-14 h-11 rounded-xl border border-[#D4D4D4] dark:border-[#3A3A3A] shadow-2xs shrink-0 overflow-hidden cursor-pointer"
                  style={{ backgroundColor: safeCustomHex }}
                  title="Escolher cor personalizada"
                >
                  <input
                    type="color"
                    value={safeCustomHex}
                    onChange={(e) => onChangeHeroCustomColor(e.target.value.toUpperCase())}
                    aria-label="Escolher cor personalizada do Hero"
                    className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                  />
                </label>
                <input
                  type="text"
                  value={heroBgCustomColor}
                  onChange={(e) => onChangeHeroCustomColor(sanitizeHexInput(e.target.value))}
                  maxLength={7}
                  placeholder="#FAF7F2"
                  aria-label="Código HEX da cor personalizada do Hero"
                  className="w-full max-w-[180px] h-11 rounded-xl border border-[#E5E5E5] dark:border-[#2C2C2C] bg-[#FAFAFA] dark:bg-[#121212] px-3.5 font-mono text-sm text-[#171717] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/30"
                />
              </div>
            </div>
          )}

          {/* Paleta Rápida de Tons de Estúdio */}
          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-[#525252] dark:text-[#A6A6A6] block">
              Tons claros recomendados (clique para aplicar em{" "}
              {heroBgMode === "MANUAL"
                ? "Cor Personalizada"
                : previewDevice === "mobile" && hasMobileMedia
                ? "Hero Mobile"
                : "Hero Desktop"}
              ):
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {STUDIO_BG_PRESETS.map((preset) => {
                const isSelected = previewBgColor === preset.hex;
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => handlePresetClick(preset.hex)}
                    title={`${preset.label} (${preset.hex})`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-all cursor-pointer ${
                      isSelected
                        ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[#171717] dark:text-[#F5F5F5] shadow-2xs"
                        : "border-[#E5E5E5] dark:border-[#2C2C2C] bg-white dark:bg-[#191919] text-[#525252] dark:text-[#CCCCCC] hover:border-[var(--primary)]/50"
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-black/15 shrink-0 flex items-center justify-center"
                      style={{ backgroundColor: preset.hex }}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5 text-slate-800" />}
                    </span>
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Prévia Visual Ao Vivo */}
        <div className="xl:col-span-5 flex flex-col justify-between rounded-xl border border-[#E5E5E5] dark:border-[#2C2C2C] overflow-hidden bg-white dark:bg-[#191919]">
          <div className="px-3.5 py-2 border-b border-[#E5E5E5] dark:border-[#262626] bg-[#F8F8F8] dark:bg-[#161616] flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#737373] dark:text-[#8E8E8E]">
              Prévia do Fundo
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPreviewDevice("desktop")}
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  previewDevice === "desktop"
                    ? "bg-[var(--button-bg,var(--primary))] text-white"
                    : "text-[#737373] dark:text-[#A6A6A6] hover:text-[#171717] dark:hover:text-white"
                }`}
              >
                Desktop
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice("mobile")}
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  previewDevice === "mobile"
                    ? "bg-[var(--button-bg,var(--primary))] text-white"
                    : "text-[#737373] dark:text-[#A6A6A6] hover:text-[#171717] dark:hover:text-white"
                }`}
              >
                Mobile
              </button>
            </div>
          </div>

          <div
            className="flex-1 p-5 flex flex-col items-center justify-center text-center space-y-2.5 min-h-[168px] transition-colors duration-200"
            style={{ backgroundColor: previewBgColor }}
          >
            <span className="inline-block px-3 py-0.5 rounded-full bg-[var(--button-bg,var(--primary))] text-white text-[10px] font-semibold uppercase tracking-wider shadow-2xs">
              {previewCrp || "CRP 06/184920"}
            </span>
            <p className="font-display italic font-bold text-2xl text-[var(--primary)] leading-tight">
              {previewName || "Dra. Helena Martins"}
            </p>
            <p className="text-[10px] font-heading font-bold uppercase tracking-[0.18em] text-slate-800">
              {previewTitle || "PSICÓLOGA CLÍNICA"}
            </p>
            <span className="inline-flex items-center px-4 py-1.5 rounded-xl bg-[var(--button-bg,var(--primary))] text-white text-[10px] font-semibold uppercase tracking-wider shadow-xs">
              Agende sua consulta
            </span>
          </div>

          <div className="px-3.5 py-2 border-t border-[#E5E5E5] dark:border-[#262626] bg-[#F8F8F8] dark:bg-[#161616] flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-[#525252] dark:text-[#A6A6A6]">
              Cor ativa: <strong className="text-[#171717] dark:text-[#F5F5F5]">{previewBgColor}</strong>
            </span>
            <Button
              type="button"
              size="sm"
              variant={isDirty ? "primary" : "outline"}
              disabled={!isDirty || isSaving}
              isLoading={isSaving}
              onClick={onSave}
              className="h-7 px-2.5 text-[11px] gap-1 rounded-lg"
            >
              {!isSaving && <Save className="w-3 h-3" />}
              <span>{isSaving ? "Salvando..." : "Aplicar Cor"}</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
