"use client";

import { useEffect } from "react";

// Retorno do login Microsoft (MSAL v5): repassa a resposta à janela que abriu o popup ou o iframe
// silencioso; no login por redirecionamento, volta à página que iniciou o login.
export default function RetornoMicrosoft() {
  useEffect(() => {
    void import("@azure/msal-browser/redirect-bridge").then(({ broadcastResponseToMainFrame }) =>
      broadcastResponseToMainFrame().catch(() => window.location.replace("/")),
    );
  }, []);

  return (
    <>
      <title>Conectando ao OneDrive | TRAÇO</title>
      <p role="status" className="p-6 text-sm text-muted">Conectando ao OneDrive…</p>
    </>
  );
}
