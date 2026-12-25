import type { CSSProperties } from "react";
import { PRELOADER_TRANSITION_MS } from "@/lib/site-preloader";

export interface MiniSitePreloaderProps {
  brandLabel?: string;
  durationMs?: number;
  /** Teto máximo de espera por mídia/fontes para nunca travar o acesso (padrão: 3200ms) */
  maxWaitMs?: number;
}

const CONTENT_FADE_MS = 180;
const NAME_START_MS = 120;
const NAME_LINE_PAUSE_MS = 180;
const NAME_SETTLE_MS = 280;
const NAME_STROKE_MS = 420;

export function MiniSitePreloader({
  brandLabel,
  durationMs = 2000,
  maxWaitMs = 3200,
}: MiniSitePreloaderProps) {
  const [firstName, ...remainingNames] = brandLabel?.trim().normalize().split(/\s+/) ?? [];
  const firstLine = Array.from(firstName ?? "");
  const secondLine = Array.from(remainingNames.join(" "));
  const letterCount = firstLine.length + secondLine.length;
  const letterIntervalMs = Math.min(145, 2400 / Math.max(1, letterCount));
  const linePauseMs = secondLine.length ? NAME_LINE_PAUSE_MS : 0;
  const nameReadyMs = NAME_START_MS + (letterCount - 1) * letterIntervalMs + linePauseMs + NAME_STROKE_MS + NAME_SETTLE_MS;
  const holdMs = Math.max(400, durationMs - CONTENT_FADE_MS, nameReadyMs);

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

        {firstName && (
          <div
            className="psi-preloader-brand psi-preloader-content"
            aria-hidden="true"
            style={{
              "--preloader-name-fit": `${155 / Math.max(firstLine.length, secondLine.length, 1)}vw`,
              "--preloader-stroke-duration": `${NAME_STROKE_MS}ms`,
            } as CSSProperties}
          >
            {[firstLine, secondLine].filter((line) => line.length > 0).map((line, lineIndex) => (
              <svg className="psi-preloader-name-line" key={lineIndex}>
                <text x="50%" y=".82em" textAnchor="middle">
                  {line.map((letter, index) => (
                    <tspan
                      key={index}
                      data-preloader-letter
                      style={{
                        animationDelay: `${NAME_START_MS + (index + lineIndex * firstLine.length) * letterIntervalMs + lineIndex * linePauseMs}ms`,
                      }}
                    >
                      {letter}
                    </tspan>
                  ))}
                </text>
              </svg>
            ))}
          </div>
        )}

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
