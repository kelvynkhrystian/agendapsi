"use client";

import React, { useEffect, useState } from "react";

export interface MiniSitePreloaderProps {
  /** Nome do profissional exibido acima da linha de corte 50/50 */
  brandLabel?: string;
  /** Duração total da fase de carregamento antes da abertura 50/50 (padrão: 2000ms) */
  durationMs?: number;
  /** Teto máximo de espera por mídia/fontes para nunca travar o acesso (padrão: 3200ms) */
  maxWaitMs?: number;
}

type PreloaderPhase = "loading" | "fading" | "opening" | "done";

const CONTENT_FADE_MS = 180;
const SPLIT_TRANSITION_MS = 860;
const HERO_REVEAL_OFFSET_MS = 220;
const REDUCED_MOTION_HOLD_MS = 320;
const REDUCED_MOTION_FADE_MS = 220;

export const PRELOADER_REVEAL_EVENT = "psi:preloader-reveal";
export const PRELOADER_COMPLETE_EVENT = "psi:preloader-complete";

function waitForHeroAssets(timeoutMs: number): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve();
  }

  const tasks: Promise<unknown>[] = [];

  if (document.fonts?.ready) {
    tasks.push(document.fonts.ready.catch(() => undefined));
  }

  const heroContainer = document.getElementById("hero-media-container");
  if (heroContainer) {
    const imgs = Array.from(heroContainer.querySelectorAll("img"));
    imgs.forEach((img) => {
      if (img.complete) return;
      const rect = img.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      tasks.push(
        new Promise<void>((resolve) => {
          const finish = () => {
            img.removeEventListener("load", finish);
            img.removeEventListener("error", finish);
            resolve();
          };
          img.addEventListener("load", finish, { once: true });
          img.addEventListener("error", finish, { once: true });
        })
      );
    });

    const videos = Array.from(heroContainer.querySelectorAll("video"));
    videos.forEach((video) => {
      if (video.readyState >= 2) return;
      const rect = video.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      tasks.push(
        new Promise<void>((resolve) => {
          const finish = () => {
            video.removeEventListener("loadeddata", finish);
            video.removeEventListener("canplay", finish);
            video.removeEventListener("error", finish);
            resolve();
          };
          video.addEventListener("loadeddata", finish, { once: true });
          video.addEventListener("canplay", finish, { once: true });
          video.addEventListener("error", finish, { once: true });
        })
      );
    });
  }

  if (tasks.length === 0) {
    return Promise.resolve();
  }

  return Promise.race([
    Promise.all(tasks).then(() => undefined),
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, timeoutMs);
    }),
  ]);
}

export function MiniSitePreloader({
  brandLabel,
  durationMs = 2000,
  maxWaitMs = 3200,
}: MiniSitePreloaderProps) {
  const [phase, setPhase] = useState<PreloaderPhase>("loading");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [progress, setProgress] = useState(0);

  const progressDurationMs = Math.max(400, durationMs - CONTENT_FADE_MS);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    const htmlEl = document.documentElement;
    if (!htmlEl.hasAttribute("data-home-preload")) {
      setPhase("done");
      return;
    }

    let cancelled = false;
    let rafId: number | undefined;
    let fadeTimer: number | undefined;
    let openTimer: number | undefined;
    let revealTimer: number | undefined;
    let completeTimer: number | undefined;
    let doneTimer: number | undefined;

    const prefersReduced = Boolean(
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
    setReducedMotion(prefersReduced);

    const bodyEl = document.body;
    const prevHtmlOverflow = htmlEl.style.overflow;
    const prevBodyOverflow = bodyEl.style.overflow;

    const unlockScroll = () => {
      htmlEl.style.overflow = prevHtmlOverflow;
      bodyEl.style.overflow = prevBodyOverflow;
    };

    const dispatchReveal = () => {
      window.dispatchEvent(new CustomEvent(PRELOADER_REVEAL_EVENT));
    };

    const dispatchComplete = () => {
      window.dispatchEvent(new CustomEvent(PRELOADER_COMPLETE_EVENT));
    };

    // Bloqueia rolagem apenas durante o carregamento inicial para uma abertura limpa
    htmlEl.style.overflow = "hidden";
    bodyEl.style.overflow = "hidden";

    if (prefersReduced) {
      setProgress(100);
      openTimer = window.setTimeout(() => {
        if (cancelled) return;
        setPhase("opening");
        unlockScroll();
        dispatchReveal();

        doneTimer = window.setTimeout(() => {
          if (!cancelled) {
            setPhase("done");
            dispatchComplete();
          }
        }, REDUCED_MOTION_FADE_MS);
      }, REDUCED_MOTION_HOLD_MS);

      return () => {
        cancelled = true;
        if (openTimer) window.clearTimeout(openTimer);
        if (doneTimer) window.clearTimeout(doneTimer);
        unlockScroll();
      };
    }

    const holdBeforeFadeMs = Math.max(400, durationMs - CONTENT_FADE_MS);
    const startTime = performance.now();

    // Contagem progressiva suave sincronizada com a linha horizontal de corte 50/50
    const tickProgress = (now: number) => {
      if (cancelled) return;
      const elapsed = now - startTime;
      const linear = Math.min(1, Math.max(0, elapsed / holdBeforeFadeMs));
      const eased = 1 - Math.pow(1 - linear, 2.35);
      const nextValue = Math.min(99, Math.round(eased * 99));
      setProgress(nextValue);

      if (linear < 1) {
        rafId = window.requestAnimationFrame(tickProgress);
      }
    };
    rafId = window.requestAnimationFrame(tickProgress);

    const minHoldPromise = new Promise<void>((resolve) => {
      fadeTimer = window.setTimeout(resolve, holdBeforeFadeMs);
    });

    const assetsPromise = waitForHeroAssets(maxWaitMs);

    Promise.all([minHoldPromise, assetsPromise]).then(() => {
      if (cancelled) return;
      if (rafId) window.cancelAnimationFrame(rafId);

      // Fecha em 100% no exato instante em que a linha toca as bordas laterais da tela
      setProgress(100);
      setPhase("fading");

      // Exatamente ao concluir os ~2s, abre 50% para cima e 50% para baixo via transform GPU
      openTimer = window.setTimeout(() => {
        if (cancelled) return;

        window.requestAnimationFrame(() => {
          if (cancelled) return;
          setPhase("opening");

          // Dispara a sequência textual do Hero enquanto as cortinas já revelam o centro da tela
          revealTimer = window.setTimeout(() => {
            if (cancelled) return;
            unlockScroll();
            dispatchReveal();
          }, HERO_REVEAL_OFFSET_MS);

          // Libera reprodução de vídeos/animações somente após o término da abertura do carregamento
          completeTimer = window.setTimeout(() => {
            if (cancelled) return;
            dispatchComplete();
          }, SPLIT_TRANSITION_MS);

          doneTimer = window.setTimeout(() => {
            if (!cancelled) {
              setPhase("done");
            }
          }, SPLIT_TRANSITION_MS + 80);
        });
      }, CONTENT_FADE_MS);
    });

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (fadeTimer) window.clearTimeout(fadeTimer);
      if (openTimer) window.clearTimeout(openTimer);
      if (revealTimer) window.clearTimeout(revealTimer);
      if (completeTimer) window.clearTimeout(completeTimer);
      if (doneTimer) window.clearTimeout(doneTimer);
      unlockScroll();
    };
  }, [durationMs, maxWaitMs]);

  useEffect(() => {
    if (phase === "done") document.documentElement.removeAttribute("data-home-preload");
  }, [phase]);

  if (phase === "done") {
    return null;
  }

  const isFading = phase === "fading";
  const isOpening = phase === "opening";
  const hideCutLine = isFading || isOpening;
  const fgColor = "var(--button-fg, #ffffff)";
  const formattedProgress = `${String(progress).padStart(2, "0")}%`;

  const topPanelTransform =
    isOpening && !reducedMotion ? "translate3d(0, -102%, 0)" : "translate3d(0, 0%, 0)";
  const bottomPanelTransform =
    isOpening && !reducedMotion ? "translate3d(0, 102%, 0)" : "translate3d(0, 0%, 0)";

  const panelTransition = reducedMotion
    ? `opacity ${REDUCED_MOTION_FADE_MS}ms ease-out`
    : `transform ${SPLIT_TRANSITION_MS}ms cubic-bezier(0.76, 0, 0.24, 1), box-shadow ${SPLIT_TRANSITION_MS}ms cubic-bezier(0.76, 0, 0.24, 1)`;

  return (
    <>
      {/* Garante que o site permaneça totalmente acessível caso o JavaScript esteja desabilitado */}
      <noscript>
        <style>{`#psi-site-preloader { display: none !important; }`}</style>
      </noscript>

      <div
        id="psi-site-preloader"
        data-preloader-state={phase}
        data-preloader-variant="horizon-editorial"
        role="status"
        aria-live="polite"
        aria-busy={!isOpening}
        aria-hidden={isOpening}
        aria-label="Carregando site"
        className={`fixed inset-0 z-[9999] overflow-hidden select-none ${
          isOpening ? "pointer-events-none" : "pointer-events-auto"
        }`}
        style={
          {
            "--preloader-duration": `${progressDurationMs}ms`,
            color: fgColor,
          } as React.CSSProperties
        }
      >
        {/* ================= METADE SUPERIOR (ABRE 50% PARA CIMA) ================= */}
        <div
          data-preloader-panel="top"
          className="psi-preloader-panel absolute top-0 left-0 right-0 h-[calc(50%+1px)] bg-[var(--button-bg,var(--primary))] flex flex-col items-center justify-end pb-7 sm:pb-8 px-6"
          style={{
            transform: topPanelTransform,
            opacity: isOpening && reducedMotion ? 0 : 1,
            boxShadow:
              isOpening && !reducedMotion ? "0 16px 40px rgba(0, 0, 0, 0.18)" : "none",
            willChange: isOpening || isFading ? "transform, opacity" : "auto",
            transition: panelTransition,
          }}
        >
          {brandLabel && (
            <div className="psi-preloader-content max-w-2xl text-center">
              <p className="psi-preloader-brand italic text-3xl sm:text-[42px] font-medium tracking-tight leading-tight text-white">
                {brandLabel}
              </p>
            </div>
          )}

          {/* Filete luminoso sutil na borda inferior para demarcar o corte 50/50 */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 bottom-0 h-px bg-white transition-opacity duration-300 ${
              isOpening && !reducedMotion ? "opacity-30" : "opacity-0"
            }`}
          />
        </div>

        {/* ================= METADE INFERIOR (ABRE 50% PARA BAIXO) ================= */}
        <div
          data-preloader-panel="bottom"
          className="psi-preloader-panel absolute bottom-0 left-0 right-0 h-[calc(50%+1px)] bg-[var(--button-bg,var(--primary))] flex flex-col items-center justify-start pt-7 sm:pt-8 px-6"
          style={{
            transform: bottomPanelTransform,
            opacity: isOpening && reducedMotion ? 0 : 1,
            boxShadow:
              isOpening && !reducedMotion ? "0 -16px 40px rgba(0, 0, 0, 0.18)" : "none",
            willChange: isOpening || isFading ? "transform, opacity" : "auto",
            transition: panelTransition,
          }}
        >
          {/* Filete luminoso sutil na borda superior da metade inferior */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 top-0 h-px bg-white transition-opacity duration-300 ${
              isOpening && !reducedMotion ? "opacity-30" : "opacity-0"
            }`}
          />

          {/* Novo modelo: Pulso respiratório sereno + Carregando + Contagem editorial 00%→100% */}
          <div className="psi-preloader-content inline-flex items-center gap-3.5 text-white">
            <div className="inline-flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="inline-flex items-center gap-[3px] h-3.5"
              >
                <span
                  className="psi-preloader-pulse-bar w-[2px] h-3.5 rounded-full bg-white origin-center"
                  style={{ animationDelay: "0ms" }}
                />
                <span
                  className="psi-preloader-pulse-bar w-[2px] h-3.5 rounded-full bg-white origin-center"
                  style={{ animationDelay: "160ms" }}
                />
                <span
                  className="psi-preloader-pulse-bar w-[2px] h-3.5 rounded-full bg-white origin-center"
                  style={{ animationDelay: "320ms" }}
                />
              </span>
              <span className="font-heading text-[11px] sm:text-xs font-semibold uppercase tracking-[0.28em] text-white/90">
                Carregando
              </span>
            </div>

            <span aria-hidden="true" className="h-3 w-px bg-white/30" />

            <span
              data-preloader-percent
              className="font-heading tabular-nums text-xs sm:text-[13px] font-bold tracking-[0.12em] text-white min-w-[3.6ch] text-right"
            >
              {formattedProgress}
            </span>
          </div>
        </div>

        {/* ================= LINHA HORIZONTE DE CORTE 50/50 (EXPANDE DO CENTRO ATÉ AS BORDAS) ================= */}
        {!isOpening && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-10 h-[2px] overflow-hidden transition-opacity ease-out ${
              hideCutLine ? "opacity-0" : "opacity-100"
            }`}
            style={{
              transitionDuration: `${CONTENT_FADE_MS}ms`,
              backgroundColor: "rgba(255, 255, 255, 0.16)",
            }}
          >
            <div className="psi-preloader-progress-bar h-full w-full origin-center bg-white" />
          </div>
        )}
      </div>
    </>
  );
}
