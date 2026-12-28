"use client";

import { ToastMessage } from "@/components/ui/feedback-provider";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { PublicFormSnapshot } from "@/lib/public-patient-forms";
import { PublicFormIntro, PublicFormResult } from "./public-form-frame";
import styles from "./public-form.module.css";

export function PublicForm({ form, token }: { form: PublicFormSnapshot; token: string }) {
  const [status, setStatus] = useState<"open" | "sending" | "sent" | "answered">("open");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status !== "open") return;
    const fields = new FormData(event.currentTarget);
    const answers: Record<string, string | number | boolean | string[]> = {};
    for (const question of form.questions) {
      const value = fields.get(question.id);
      if (question.type === "MULTIPLE_CHOICE") answers[question.id] = fields.getAll(question.id).map(String);
      else if (typeof value === "string" && value !== "") {
        if (question.type === "YES_NO") answers[question.id] = value === "SIM";
        else answers[question.id] = question.type === "NUMBER" ? Number(value) : value;
      }
    }
    setStatus("sending");
    setError("");
    try {
      const response = await fetch(`/api/public/patient-forms/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      if (response.status === 404) return window.location.reload();
      if (response.status === 409) return setStatus("answered");
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error);
      }
      setStatus("sent");
    } catch (failure) {
      setError(failure instanceof Error && failure.message ? failure.message : "Não foi possível enviar. Tente novamente.");
      setStatus("open");
    }
  }

  if (status === "sent" || status === "answered") {
    return <PublicFormResult status={status} />;
  }

  return (
    <>
      <PublicFormIntro title={form.title} description={form.description} instructions={form.instructions} />
      <form onSubmit={submit}>
        <div className={styles.questions}>
        {form.questions.map((question) => {
          const { id, type, label, description, placeholder, isRequired, options } = question;
          if (type === "INFO_SECTION") return <section key={id} className={styles.info}><h2>{label}</h2>{description && <p className={styles.help}>{description}</p>}</section>;
          const descriptionId = description ? `${id}-description` : undefined;
          const choices = type === "YES_NO" ? ["SIM", "NÃO"] : options ?? [];
          const group = type === "SINGLE_CHOICE" || type === "MULTIPLE_CHOICE" || type === "YES_NO";
          const control = group ? (
            <div className={styles.options}>{choices.map((option) => (
              <label key={option} className={styles.option}>
                <input name={id} value={option} type={type === "MULTIPLE_CHOICE" ? "checkbox" : "radio"} required={type !== "MULTIPLE_CHOICE" && isRequired} />
                {type === "YES_NO" ? (option === "SIM" ? "Sim" : "Não") : option}
              </label>
            ))}</div>
          ) : type === "DROPDOWN" ? (
            <select className={styles.field} id={id} name={id} required={isRequired} aria-describedby={descriptionId}>
              <option value="">Selecione uma opção</option>
              {choices.map((option) => <option key={option}>{option}</option>)}
            </select>
          ) : type === "LONG_TEXT" ? (
            <textarea className={styles.field} id={id} name={id} required={isRequired} placeholder={placeholder ?? undefined} aria-describedby={descriptionId} rows={4} maxLength={10000} />
          ) : (
            <input className={styles.field} id={id} name={id} required={isRequired} placeholder={placeholder ?? undefined} aria-describedby={descriptionId} type={type === "DATE" ? "date" : type === "NUMBER" ? "number" : "text"} step={type === "NUMBER" ? "any" : undefined} maxLength={10000} />
          );
          const title = <>{label}{isRequired && <span className={styles.required} aria-hidden={type === "MULTIPLE_CHOICE" ? undefined : true}> *</span>}</>;
          const help = description && <p id={descriptionId} className={styles.help}>{description}</p>;
          return group ? (
            <div key={id} className={styles.question}>
              <fieldset aria-describedby={descriptionId}>
                <legend className={styles.label}>{title}</legend>{help}{control}
              </fieldset>
            </div>
          ) : (
            <div key={id} className={styles.question}>
              <label htmlFor={id} className={styles.label}>{title}</label>{help}{control}
            </div>
          );
        })}
        </div>
        <div className={styles.actions}>
          {error && <ToastMessage variant="destructive">{error}</ToastMessage>}
          <Button type="submit" disabled={status === "sending"} className={`${styles.submit} min-h-11 w-full px-5`}>
            {status === "sending" ? "Enviando…" : "Enviar respostas"}
          </Button>
        </div>
      </form>
    </>
  );
}
