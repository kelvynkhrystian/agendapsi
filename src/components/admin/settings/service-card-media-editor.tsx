"use client";

import { ToastMessage } from "@/components/ui/feedback-provider";
import { useState } from "react";
import { IconPickerModal } from "@/components/minisite/icon-picker-modal";
import { ThemeIcon } from "@/components/minisite/theme-icon";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/feedback-provider";
import type { ServiceCardMedia } from "@/lib/site-sections";

interface Props {
  service: { id: string; name: string };
  current?: ServiceCardMedia;
  defaultIcon: string;
  onSave: (media: ServiceCardMedia) => void;
  onClose: () => void;
}

export function ServiceCardMediaEditor({ service, current, defaultIcon, onSave, onClose }: Props) {
  const [icon, setIcon] = useState(current?.icon);
  const [pickingIcon, setPickingIcon] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const media: ServiceCardMedia = { ...current, mediaMode: "icon", icon };
      const response = await fetch("/api/admin/site/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceId: service.id, media }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível salvar o ícone.");
      toast.success("Ícone do serviço salvo.");
      onSave(data.media);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível salvar o ícone.");
    } finally {
      setSaving(false);
    }
  }

  if (pickingIcon) {
    return (
      <IconPickerModal
        isOpen
        currentIconKey={icon || defaultIcon}
        onClose={() => setPickingIcon(false)}
        onSelect={(selectedIcon) => {
          setIcon(selectedIcon);
          setPickingIcon(false);
        }}
      />
    );
  }

  return (
    <Modal isOpen onClose={onClose} preventClose={saving} title="Ícone do serviço" description={service.name}>
      <div className="space-y-4">
        <div className="flex items-center gap-4 rounded-xl bg-[var(--primary)]/8 p-3">
          <div className="grid size-16 shrink-0 place-items-center rounded-lg bg-[var(--primary)]/10 text-[var(--primary)]">
            <ThemeIcon iconName={icon || defaultIcon} className="size-7" alt="" />
          </div>
          <p className="text-sm">Este ícone aparece nos cards do site e do agendamento.</p>
        </div>
        <Button type="button" variant="outline" disabled={saving} onClick={() => setPickingIcon(true)}>
          Escolher ícone
        </Button>
        {error && <ToastMessage variant="destructive">{error}</ToastMessage>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancelar</Button>
          <Button data-save-action type="button" isLoading={saving} onClick={save}>Salvar ícone</Button>
        </div>
      </div>
    </Modal>
  );
}
