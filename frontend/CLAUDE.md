# CLAUDE.md: frontend

@AGENTS.md

Next.js 16 (App Router) + React 19 + TypeScript + Tailwind 4, deploy na Vercel (`Root Directory = frontend`).
Roda fora do Docker: o `docker compose` da raiz sobe só o backend. Variáveis em `.env.example` (copie para `.env.local`).
Regras gerais e fluxo de Git: `../CLAUDE.md`.

## Antes de escrever código

Esta versão do Next tem APIs diferentes das versões anteriores. Consulte `node_modules/next/dist/docs/`
antes de usar qualquer API do Next (rotas, cache, fetch, server actions) e respeite avisos de depreciação.
`next.config.ts` usa `cacheComponents` e `partialPrefetching`.

## Comandos

```bash
npm ci
npm run dev          # http://localhost:3000
npm run lint         # ESLint, zero warnings
npm run typecheck    # tsc --noEmit
npm run build
```

## Regras visuais

Cores, tipografia, bordas, estados e regras de exibição de dados estão em `DESIGN.md`. Siga o arquivo em toda tela e confira o checklist da seção 10 antes do PR.

## Convenções

- A API fica em `process.env.NEXT_PUBLIC_API_URL` (local: `http://localhost:8000`). Nunca hardcode a URL.
- Somente variáveis `NEXT_PUBLIC_*` vão para o navegador; nunca colocar segredo nelas.
- O front **não** recebe nem guarda documentos da BDR: abre arquivos por URL assinada que a API gera.
- Textos da interface em português.
- Sempre mostrar a origem de cada valor (obra, arquivo, página) e marcar campos `não identificado`; nunca exibir estimativa como valor definitivo.
- Componentes em `app/` (rotas) e `components/` (reutilizáveis); alias `@/*` aponta para a raiz do front.
