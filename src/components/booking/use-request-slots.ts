"use client";

import { useEffect, useState } from "react";

type AvailableSlot = { startAt: string; formattedTime: string };

export function useRequestSlots(serviceId: string, date: string, forAdmin = false, revision = 0) {
  const [state, setState] = useState<{ key: string; slots: AvailableSlot[]; error: string }>({ key: "", slots: [], error: "" });
  const key = serviceId && date ? `${serviceId}:${date}:${forAdmin}:${revision}` : "";
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ serviceId, date, ...(forAdmin ? { forAdmin: "true" } : {}) });
    async function loadSlots() {
      try {
        const response = await fetch(`/api/availability/slots?${params}`, { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Não foi possível consultar os horários.");
        if (!controller.signal.aborted) {
          setState({ key, slots: data.filter((slot: AvailableSlot & { available: boolean }) => slot.available), error: "" });
        }
      } catch (error) {
        if (!controller.signal.aborted) setState({ key, slots: [], error: error instanceof Error ? error.message : "Não foi possível consultar os horários." });
      }
    }
    void loadSlots();
    return () => controller.abort();
  }, [key, date, forAdmin, serviceId]);

  return {
    slots: key && state.key === key ? state.slots : [],
    error: key && state.key === key ? state.error : "",
    loading: Boolean(key && state.key !== key),
  };
}
