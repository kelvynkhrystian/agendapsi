import React from "react";
import { cn } from "@/lib/utils";

interface KagendaLogoProps {
  className?: string;
  size?: number;
}

/**
 * Logotipo oficial Kagenda — Versão PSI 1.0
 * Letra K geométrica e marcante em container com gradiente de alta fidelidade visual.
 */
export function KagendaLogo({ className, size = 36 }: KagendaLogoProps) {
  const iconSize = Math.max(16, Math.round(size * 0.55));

  return (
    <div
      className={cn(
        "rounded-xl flex items-center justify-center text-white shadow-sm transition-transform group-hover:scale-105 select-none shrink-0",
        className
      )}
      style={{
        width: size,
        height: size,
        background:
          "linear-gradient(135deg, var(--button-bg, #CA4C0A) 0%, var(--primary, #EA580C) 100%)",
      }}
      aria-hidden="true"
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="text-white"
      >
        <path
          d="M6 4V20M6 12L17 4M10 12.5L18 20"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
