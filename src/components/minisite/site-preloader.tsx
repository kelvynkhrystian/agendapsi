import type { CSSProperties } from "react";
import { PRELOADER_TRANSITION_MS } from "@/lib/site-preloader";

export interface MiniSitePreloaderProps {
  brandLogoUrl: string;
  durationMs?: number;
  /** Teto máximo de espera por mídia/fontes para nunca travar o acesso (padrão: 3200ms) */
  maxWaitMs?: number;
}

const CONTENT_FADE_MS = 180;

export function MiniSitePreloader({
  brandLogoUrl,
  durationMs = 2000,
  maxWaitMs = 3200,
}: MiniSitePreloaderProps) {
  const holdMs = Math.max(400, durationMs - CONTENT_FADE_MS);

  return (
    <>
      <noscript>
        <style>{`#psi-site-preloader { display: none !important; }`}</style>
      </noscript>

      <div
        id="psi-site-preloader"
        data-preloader-state="loading"
        data-preloader-hold-ms={holdMs}
        data-preloader-max-wait-ms={maxWaitMs}
        suppressHydrationWarning
        role="status"
        aria-busy="true"
        aria-hidden="false"
        aria-label="Carregando site"
        className="psi-preloader fixed inset-0 z-[9999] grid place-items-center overflow-hidden select-none"
        style={{
          "--preloader-transition-time": `${PRELOADER_TRANSITION_MS}ms`,
        } as CSSProperties}
      >
        <div className="psi-preloader-columns" aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <span key={index} style={{ "--column-index": index } as CSSProperties} />
          ))}
        </div>

        <div className="psi-preloader-logo psi-preloader-content" aria-hidden="true">
          <img src={brandLogoUrl} alt="" fetchPriority="high" data-preloader-logo-base />
          <img src={brandLogoUrl} alt="" data-preloader-logo-fill suppressHydrationWarning />
        </div>

        <div className="psi-preloader-counter psi-preloader-content" aria-hidden="true">
          <span className="psi-preloader-label">Carregando</span>
          <span data-preloader-percent className="psi-preloader-percent tabular-nums">
            <span data-preloader-value suppressHydrationWarning>00</span><span className="psi-preloader-percent-sign">%</span>
          </span>
        </div>

        <div className="psi-preloader-track" aria-hidden="true">
          <div data-preloader-line suppressHydrationWarning style={{ transform: "scaleX(0)" }} />
        </div>
      </div>
    </>
  );
}
