"use client";

import { createContext, type ReactNode } from "react";

export const PatientAccessContext = createContext(true);

export function PatientAccessProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <PatientAccessContext.Provider value={enabled}>{children}</PatientAccessContext.Provider>;
}
