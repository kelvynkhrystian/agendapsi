"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Info,
  Trash2,
  X,
} from "pulsoicon-react";
import { Slide, toast as notify, ToastContainer } from "react-toastify";
import { Button } from "@/components/ui/button";

export type ToastVariant = "success" | "error" | "warning" | "info";

export interface ToastOptions {
  title?: string;
  message: string;
  variant?: ToastVariant;
  durationMs?: number;
}

export interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "primary";
  details?: string;
}

interface ConfirmState {
  options: ConfirmOptions;
  resolve: (confirmed: boolean) => void;
}

interface FeedbackContextValue {
  showToast: (options: ToastOptions) => void;
  dismissToast: (id: string) => void;
  toast: {
    success: (message: string, title?: string, durationMs?: number) => void;
    error: (message: string, title?: string, durationMs?: number) => void;
    warning: (message: string, title?: string, durationMs?: number) => void;
    info: (message: string, title?: string, durationMs?: number) => void;
  };
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

// Compartilha o mesmo aviso entre a ação e o retorno de formulários legados.
const activeMessages = new Map<string, number>();
let sequence = 0;

function showToast({ message, title, variant = "info", durationMs }: ToastOptions) {
  if (!message?.trim()) return;
  const key = variant + ":" + message.trim();
  if (activeMessages.has(key)) return;
  const id = ++sequence;
  activeMessages.set(key, id);
  notify(
    <div className="min-w-0 text-sm leading-5 wrap-anywhere">
      {title && <strong className="block mb-1">{title}</strong>}
      {message}
    </div>,
    {
      toastId: id,
      type: variant,
      role: variant === "error" ? "alert" : "status",
      autoClose: durationMs ?? (variant === "error" ? 6500 : 4000),
      onClose: () => { activeMessages.delete(key); },
    },
  );
}

function dismissToast(id: string) {
  notify.dismiss(Number(id));
}

export function ToastMessage({ variant = "info", title, children }: {
  variant?: ToastVariant | "destructive";
  title?: string;
  children: string | null | undefined;
}) {
  useEffect(() => {
    if (children) showToast({ message: children, title, variant: variant === "destructive" ? "error" : variant });
  }, [children, title, variant]);
  return null;
}

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ options, resolve });
    });
  }, []);

  const handleCloseConfirm = useCallback((confirmed: boolean) => {
    setConfirmState((current) => {
      if (current) {
        current.resolve(confirmed);
      }
      return null;
    });
  }, []);

  useEffect(() => {
    if (!confirmState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleCloseConfirm(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmState, handleCloseConfirm]);

  const toast = useMemo(
    () => ({
      success: (message: string, title?: string, durationMs?: number) =>
        showToast({ variant: "success", message, title, durationMs }),
      error: (message: string, title?: string, durationMs?: number) =>
        showToast({ variant: "error", message, title, durationMs }),
      warning: (message: string, title?: string, durationMs?: number) =>
        showToast({ variant: "warning", message, title, durationMs }),
      info: (message: string, title?: string, durationMs?: number) =>
        showToast({ variant: "info", message, title, durationMs }),
    }),
    []
  );

  const contextValue = useMemo<FeedbackContextValue>(
    () => ({
      showToast,
      dismissToast,
      toast,
      confirm,
    }),
    [toast, confirm]
  );

  const confirmVariant = confirmState?.options.variant ?? "danger";

  return (
    <FeedbackContext.Provider value={contextValue}>
      {children}

      {/* Modal Global de Confirmação (empilha acima de outros modais com z-[90]) */}
      {confirmState && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => handleCloseConfirm(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="psi-confirm-title"
            aria-describedby="psi-confirm-description"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#202020] border border-[#E5E5E5] dark:border-[#393939] p-5 sm:p-6 shadow-2xl animate-in zoom-in-95 duration-150 space-y-4"
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                  confirmVariant === "danger"
                    ? "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-200/80 dark:border-rose-500/25"
                    : confirmVariant === "warning"
                    ? "bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-200/80 dark:border-amber-500/25"
                    : "bg-[var(--primary)]/10 text-[var(--primary)] border-[var(--primary)]/20"
                }`}
              >
                {confirmVariant === "danger" ? (
                  <Trash2 className="h-5 w-5" />
                ) : confirmVariant === "warning" ? (
                  <AlertTriangle className="h-5 w-5" />
                ) : (
                  <Info className="h-5 w-5" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h2
                  id="psi-confirm-title"
                  className="font-heading text-base sm:text-lg font-semibold text-[#171717] dark:text-[#F5F5F5] leading-snug"
                >
                  {confirmState.options.title}
                </h2>
                <p
                  id="psi-confirm-description"
                  className="text-xs sm:text-sm text-[#525252] dark:text-[#B5B5B5] mt-1.5 leading-relaxed"
                >
                  {confirmState.options.description}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleCloseConfirm(false)}
                aria-label="Fechar aviso"
                className="rounded-xl p-1.5 text-[#737373] hover:text-[#171717] dark:text-[#A6A6A6] dark:hover:text-white hover:bg-[#F2F2F2] dark:hover:bg-[#333333] transition-colors cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {confirmState.options.details && (
              <div className="rounded-xl px-3.5 py-2.5 text-xs leading-relaxed bg-[#F8F8F8] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#2C2C2C] text-[#525252] dark:text-[#CCCCCC]">
                {confirmState.options.details}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-[#E5E5E5] dark:border-[#2C2C2C]">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleCloseConfirm(false)}
                className="w-full sm:w-auto"
              >
                {confirmState.options.cancelLabel || "Cancelar"}
              </Button>
              <Button
                type="button"
                variant={confirmVariant === "danger" ? "destructive" : "primary"}
                onClick={() => handleCloseConfirm(true)}
                className={
                  confirmVariant === "warning"
                    ? "w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white"
                    : "w-full sm:w-auto"
                }
              >
                {confirmState.options.confirmLabel || "Confirmar"}
              </Button>
            </div>
          </div>
        </div>
      )}

      <ToastContainer
        position="top-right"
        transition={Slide}
        limit={3}
        pauseOnHover
        pauseOnFocusLoss
        closeOnClick={false}
        aria-label="Notificações (Alt + T)"
        closeButton={({ closeToast }) => (
          <button type="button" aria-label="Fechar notificação" onClick={() => closeToast()}
            className="ml-2 grid size-7 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-black/10">
            <X className="size-4" />
          </button>
        )}
      />
    </FeedbackContext.Provider>
  );
}

export function useFeedback(): FeedbackContextValue {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error("useFeedback must be used within a FeedbackProvider");
  }
  return ctx;
}

export function useToast() {
  const { toast, showToast, dismissToast } = useFeedback();
  return { toast, showToast, dismissToast };
}

export function useConfirm() {
  const { confirm } = useFeedback();
  return confirm;
}
