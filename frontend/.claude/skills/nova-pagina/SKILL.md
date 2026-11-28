---
name: nova-pagina
description: Cria uma página ou componente no front Next.js 16 da BDR consumindo a API FastAPI, conferindo antes a documentação local do Next. Use ao adicionar telas como busca, ficha da obra, revisão ou importação.
---

# Nova página no front

## 1. Ler a documentação desta versão do Next (obrigatório)

Esta versão tem mudanças incompatíveis com o que você conhece. Antes de escrever:

```bash
ls node_modules/next/dist/docs/
grep -ril "<api que vai usar>" node_modules/next/dist/docs/ | head
```

Leia o guia da API que vai usar (rotas, `fetch`/cache, server actions, `cacheComponents`) e siga avisos de depreciação.

## 2. Onde criar

- Rota: `app/<rota>/page.tsx` (ex.: `app/busca/page.tsx`, `app/obras/[id]/page.tsx`).
- Componentes reutilizáveis: `components/<Nome>.tsx`.
- Acesso à API: `lib/api.ts`, centralizando a base `process.env.NEXT_PUBLIC_API_URL` e o token.

Telas previstas no plano: `/login`, `/importar`, `/revisao`, `/busca`, `/obras/[id]`, comparação.

## 3. Regras de interface

- Textos em português.
- Cada valor mostra a origem (obra, arquivo, revisão, página/linha) e um link "abrir fonte" pela URL assinada da API.
- Campo ausente aparece como **não identificado**, nunca vazio nem estimado.
- Resultados de busca mostram por que a obra foi sugerida (campos coincidentes, diferença %) e o aviso
  "Referência histórica. Não confirma aplicabilidade à nova obra."
- Estados de carregamento, erro e lista vazia sempre tratados.
- Nenhum segredo no front; só `NEXT_PUBLIC_*`.

## 4. Finalizar

```bash
npm run lint
npm run typecheck
npm run build
```
