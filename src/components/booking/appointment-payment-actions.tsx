"use client";

import { ToastMessage } from "@/components/ui/feedback-provider";
import { createPortal } from "react-dom";
import { Modal } from "@/components/ui/modal";
import { formatBRL } from "@/lib/utils";
import { useState } from "react";
import { Check, Copy, ExternalLink } from "pulsoicon-react";
import { Button } from "@/components/ui/button";
import { useConfirm, useToast } from "@/components/ui/feedback-provider";
import { canCollectAppointmentPayment } from "@/lib/appointment-payment";

type PaymentDetails = { id: string; status: string; amountCents: number; method: string };
type AppointmentForPayment = {
  id: string;
  status: string;
  packageId?: string | null;
  service: { priceCents?: number; isFree?: boolean };
  payment?: PaymentDetails | null;
};

async function postPayment(path: string) {
  const response = await fetch(path, { method: "POST" });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "Não foi possível atualizar a cobrança.");
  return data;
}

export function AppointmentPaymentActions({ appointment, admin = false, onPaymentChange }: {
  appointment: AppointmentForPayment;
  admin?: boolean;
  onPaymentChange: (payment: PaymentDetails) => void;
}) {
  const confirm = useConfirm();
  const { toast } = useToast();
  const [busy, setBusy] = useState<"link" | "confirm" | null>(null);
  const [error, setError] = useState("");
  const [checkout, setCheckout] = useState<{ url: string; sandbox: boolean } | null>(null);

  if ((!appointment.payment && appointment.packageId) || !canCollectAppointmentPayment(appointment)) return null;

  async function run(action: "link" | "confirm") {
    if (busy) return;
    if (action === "confirm" && !(await confirm({
      title: "Confirmar recebimento?",
      description: "Registre como pago somente após conferir o recebimento desta cobrança.",
      confirmLabel: "Confirmar pagamento",
    }))) return;

    setBusy(action);
    setError("");
    try {
      const prepared = await postPayment(`/api/appointments/${appointment.id}/payment`);
      const { id } = prepared.payment;
      if (!appointment.payment) onPaymentChange({ ...prepared.payment, method: "IN_PERSON" });
      if (action === "confirm") {
        const result = await postPayment(`/api/payments/${id}/confirm-manual`);
        setCheckout(null);
        onPaymentChange(result.payment);
        toast.success("Pagamento confirmado.");
      } else {
        const { payment, checkout } = await requestPaymentLink(id);
        onPaymentChange(payment);
        setCheckout(checkout);
        toast.success("Link de pagamento disponível.");
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível atualizar a cobrança.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="w-full space-y-2">
      <div className="grid grid-cols-2 gap-2 [&>:last-child:nth-child(odd)]:col-span-2">
        <Button variant="outline" size="sm" disabled={busy !== null} isLoading={busy === "link"} onClick={() => run("link")}>
          {busy === "link" ? "Gerando…" : "Gerar link de pagamento"}
        </Button>
        {admin && (
          <Button size="sm" disabled={busy !== null} isLoading={busy === "confirm"} onClick={() => run("confirm")}>
            <Check className="size-3.5 shrink-0" aria-hidden="true" /> Confirmar pagamento
          </Button>
        )}
      </div>
      {checkout && (
        <CheckoutDetails checkout={checkout} />
      )}
      {error && <ToastMessage variant="destructive">{error}</ToastMessage>}
    </div>
  );
}

type Checkout = { url: string; sandbox: boolean };

async function requestPaymentLink(id: string) {
  const { payment } = await postPayment(`/api/payments/${id}/pay`);
  const url = payment?.checkoutUrl;
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
    throw new Error("O provedor não retornou um link de pagamento.");
  }
  return { payment: payment as PaymentDetails, checkout: { url, sandbox: Boolean(payment.isSandbox) } };
}

function CheckoutDetails({ checkout }: { checkout: Checkout }) {
  const { toast } = useToast();
  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link de pagamento copiado.");
    } catch {
      toast.error("Não foi possível copiar automaticamente. Selecione o link para copiar.");
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-[#E5E5E5] p-3 dark:border-[#333333]">
      {checkout.sandbox && <p className="text-xs text-muted-foreground">Link de teste. O valor não será cobrado.</p>}
      <input aria-label="Link de pagamento" readOnly value={checkout.url} onFocus={(event) => event.currentTarget.select()} className="w-full min-w-0 rounded-md border border-[#E5E5E5] bg-transparent p-2 text-xs dark:border-[#333333]" />
      <div className="grid grid-cols-2 gap-2">
        <a href={checkout.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-[#E5E5E5] px-2 text-center text-xs font-semibold dark:border-[#333333]">
          <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" /> Abrir pagamento
        </a>
        <Button variant="outline" size="sm" onClick={() => copyLink(checkout.url)}>
          <Copy className="size-3.5 shrink-0" aria-hidden="true" /> Copiar link
        </Button>
      </div>
    </div>
  );
}

export function PaymentLinkButton({ payment, onClose }: {
  payment: Pick<PaymentDetails, "id" | "amountCents" | "status">;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  if (payment.amountCents <= 0 || !["PENDING", "REJECTED"].includes(payment.status)) return null;

  async function generate() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await requestPaymentLink(payment.id);
      setCheckout(result.checkout);
      toast.success("Link de pagamento disponível.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o link de pagamento.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" className="text-xs" disabled={busy} onClick={generate}>
        {busy ? "Gerando…" : "Gerar link de pagamento"}
      </Button>
      {checkout && createPortal(
        <Modal isOpen title="Link de pagamento" maxWidth="sm"
          description={formatBRL(payment.amountCents) + " · O paciente pode pagar sem entrar no painel."}
          onClose={() => { setCheckout(null); onClose(); }}>
          <div className="pt-4"><CheckoutDetails checkout={checkout} /></div>
        </Modal>, document.body
      )}
    </>
  );
}
