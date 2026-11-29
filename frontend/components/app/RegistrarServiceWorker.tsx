"use client";

import { useEffect } from "react";

/**
 * Registra o service worker do PWA. Em desenvolvimento fica desligado (o recarregamento a quente
 * do Next brigaria com o cache); para testar localmente use `npm run build && npm start`.
 */
export function RegistrarServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      // Remove um service worker antigo que tenha ficado de um build de produção local.
      void navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister()));
      return;
    }
    void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  }, []);
  return null;
}
