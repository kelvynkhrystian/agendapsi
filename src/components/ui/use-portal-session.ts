"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const SESSION_CHECK_INTERVAL_MS = 15_000;

export function usePortalSession() {
  const pathname = usePathname();

  useEffect(() => {
    const controller = new AbortController();
    let isChecking = false;

    const checkSession = async () => {
      if (document.visibilityState === "hidden" || isChecking) return;
      isChecking = true;

      try {
        const response = await fetch("/api/auth/me", {
          method: "HEAD",
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 401 && !controller.signal.aborted) {
          window.location.replace("/login");
        }
      } catch {
        // Uma falha de conexão não confirma que a sessão está inválida.
      } finally {
        isChecking = false;
      }
    };

    void checkSession();
    const timer = window.setInterval(checkSession, SESSION_CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", checkSession);
    window.addEventListener("focus", checkSession);
    window.addEventListener("online", checkSession);

    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", checkSession);
      window.removeEventListener("focus", checkSession);
      window.removeEventListener("online", checkSession);
    };
  }, [pathname]);
}
