"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CheckCircle2, ClipboardList, Moon, Sun } from "pulsoicon-react";
import styles from "./public-form.module.css";

type Theme = "light" | "dark";
const themeKey = "psi_theme_public_form";

export function PublicFormFrame({ children, clinicName, logoHorizontalUrl, logoUrl }: {
  children: ReactNode;
  clinicName: string;
  logoHorizontalUrl?: string | null;
  logoUrl?: string | null;
}) {
  const [theme, setTheme] = useState<Theme | null>(null);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const horizontalLogo = logoHorizontalUrl && !failedImages.includes(logoHorizontalUrl) ? logoHorizontalUrl : null;
  const symbolLogo = logoUrl && !failedImages.includes(logoUrl) ? logoUrl : null;

  useEffect(() => {
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    let saved: string | null = null;
    try { saved = localStorage.getItem(themeKey); } catch { /* The theme still works for this visit. */ }
    setTheme(saved === "light" || saved === "dark" ? saved : system.matches ? "dark" : "light");
  }, []);

  function changeTheme(nextTheme: Theme) {
    setTheme(nextTheme);
    try { localStorage.setItem(themeKey, nextTheme); } catch { /* The theme still works for this visit. */ }
  }

  return (
    <div className={styles.shell} data-theme={theme ?? undefined}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.brand}>
            {horizontalLogo ? (
              <img className={styles.wordmark} src={horizontalLogo} alt={clinicName} onError={() => setFailedImages((failed) => [...failed, horizontalLogo])} />
            ) : (
              <>
                {symbolLogo && <img className={styles.symbol} src={symbolLogo} alt="" onError={() => setFailedImages((failed) => [...failed, symbolLogo])} />}
                <span>{clinicName}</span>
              </>
            )}
          </div>
          <div role="group" aria-label="Tema do formulário" className={styles.themePicker}>
            <button type="button" aria-label="Tema claro" title="Tema claro" aria-pressed={theme === "light"} onClick={() => changeTheme("light")}><Sun aria-hidden="true" size={17} /></button>
            <button type="button" aria-label="Tema escuro" title="Tema escuro" aria-pressed={theme === "dark"} onClick={() => changeTheme("dark")}><Moon aria-hidden="true" size={17} /></button>
          </div>
        </div>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}

export function PublicFormIntro({ title, description, instructions }: {
  title: string;
  description?: string | null;
  instructions?: string | null;
}) {
  return (
    <header className={`${styles.intro} ${styles.opening}`}>
      <div className={styles.introTitle}>
        <span className={styles.formIcon}><ClipboardList aria-hidden="true" size={24} /></span>
        <h1>{title === "Ficha de Anamnese Clínica" ? "Ficha de Anamnese" : title}</h1>
      </div>
      {description && <p>{description}</p>}
      {instructions && instructions.trim() !== description?.trim() && <p className={styles.instructions}>{instructions}</p>}
    </header>
  );
}

export function PublicFormResult({ status }: { status: "sent" | "answered" }) {
  const sent = status === "sent";
  return (
    <section className={styles.intro} role={sent ? "status" : undefined}>
      <span className={styles.formIcon}><CheckCircle2 aria-hidden="true" size={24} /></span>
      <h1>{sent ? "Respostas enviadas." : "Este formulário já foi respondido."}</h1>
      <p>{sent ? "O consultório recebeu suas respostas." : "As respostas deste formulário já foram enviadas ao consultório."}</p>
    </section>
  );
}
