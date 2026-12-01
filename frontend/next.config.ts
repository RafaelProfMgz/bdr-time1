import type { NextConfig } from "next";
import { redirectsAtivos } from "./lib/rotas";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
    authInterrupts: true,
  },
  cacheComponents: true,
  async redirects() {
    return [
      { source: "/orcamentos/:caminho*", destination: "/historicos/:caminho*", permanent: true },
      // Rotas antigas absorvidas por painéis e abas; cada item só vale depois de `ativo: true` em lib/rotas.ts.
      ...redirectsAtivos(),
    ];
  },
  // PWA: o service worker nunca pode ficar preso em cache, senão as atualizações não chegam.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
  // A API na AWS fica em HTTP (sem domínio/certificado). O navegador chama /api-traco/* na
  // própria Vercel (HTTPS) e o servidor da Vercel repassa ao ALB. Na Vercel:
  // API_ORIGIN=http://<alb> e NEXT_PUBLIC_API_URL=/api-traco.
  async rewrites() {
    const regras = [];
    const origem = process.env.API_ORIGIN?.replace(/\/$/, "");
    if (origem) regras.push({ source: "/api-traco/:caminho*", destination: `${origem}/:caminho*` });
    // Login por redirecionamento (app instalado): Safari e Chrome bloqueiam o armazenamento de
    // terceiros, então o handler do Firebase precisa responder no próprio domínio do app.
    // Com isto, NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN pode ser o domínio da Vercel.
    const projeto = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (projeto) regras.push({ source: "/__/auth/:caminho*", destination: `https://${projeto}.firebaseapp.com/__/auth/:caminho*` });
    return regras;
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
