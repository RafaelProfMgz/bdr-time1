# CLAUDE.md: backend

API e worker em NestJS (Node 22, TypeScript, `pnpm`). Roda em Docker: local com `docker compose`, produção no ECS Fargate. Porta 8000.
Regras gerais e fluxo de Git: `../CLAUDE.md`. O contrato HTTP é `../docs/api/openapi.json` (congelado); paridade em `../docs/api/paridade-nest.md`.

## Layout

- `src/main.ts`, `src/app.module.ts`: API. `src/worker/`: consumidor da fila SQS (`WORKER_NEST_ATIVO=true` liga).
- `src/infra/`: config (toda configuração vem de variável de ambiente, nunca hardcode), banco, HTTP, logging e integrações.
- `src/modules/<módulo>/`: um módulo por domínio (`empresa`, `acervo`, `busca`, `planejamento`, `pedidos`, `arquivos`, `health`...), com `application/`, `domain/`, `infra/` e `presentation/http/`. Um módulo não importa código interno de outro: use a interface exportada pelo `*.module.ts`.
- `src/comandos/`: comandos de operação (importar obra, extrair textos, importar planilhas, dados fictícios).
- `test/`: testes de contrato e paridade com `docs/api/`. Testes de unidade ficam ao lado do código.
- `prisma/`: migrações (SQL escrito à mão, incluindo RLS e papéis). Veja `prisma/README.md`.

## Comandos

```bash
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test    # o CI roda os três e depois docker build
pnpm db:migrate                             # prisma migrate deploy, só em banco local descartável
pnpm comando:importar-obra <pasta> --criar-empresa NOME
```

Nunca edite `pnpm-lock.yaml` na mão. Dependência nova pesada precisa de justificativa no PR.

## Convenções

- Nomes de domínio em português (`obra`, `documento`, `tipologia`), código técnico em inglês quando é padrão da lib.
- Erros em `{"detail": ...}`; decimais como string com a escala do campo; `null` para ausência, nunca zero.
- Consultas sensíveis a RLS em `pg` parametrizado, com `app.empresa_id` definido por transação. A API conecta com o papel de runtime, sem `BYPASSRLS`.
- Testes sem AWS real: use os dublês das portas de cada módulo. Integração só com `TRACO_*` definido (veja os testes `*.integration.test.ts`).
- Logs em JSON; nunca logar senha, token ou conteúdo de documento.
