# Ledger da migração para NestJS

Estado atual da migração do backend Python para NestJS. Atualizado no fim de cada fase. Contrato: `docs/api/openapi.json` e `docs/api/paridade-nest.md`.

## Estado do código (conferência em 01/12/2026)

Esta conferência é estática. Implementado não significa homologado ou publicado: não foram executados testes, migrações nem consultas à AWS nesta revisão.

- Corte feito no código e na infra pelos PRs #76 (infra) e #77 (código). O backend Python não existe mais; o NestJS responde na porta 8000 com o mesmo contrato. A troca na AWS segue `infra/RUNBOOK-NEST.md` e é do usuário.
- Estrutura: `backend/` (NestJS), `workers/similaridade/` e `workers/processamento/` (Python privados), `indexador/` (Node, contêiner próprio, agendado) e `frontend/`.
- Migrações pelo Prisma (`backend/prisma/`), com a `0_base` no lugar das revisões do Alembic. Bancos que já estavam no head `0018` do Alembic registram a `0_base` com `migrate resolve --applied`.
- Imagens: cinco repositórios ECR com tag imutável por SHA (`api`, `indexador`, `similaridade`, `processamento`, `migrate`). O worker usa a imagem da API. `scripts/publicar-imagens-nest.sh` publica e `scripts/deploy-backend.sh` faz os deploys seguintes.
- Os clientes `pg` exigem TLS do RDS (`force_ssl`). As tarefas ECS definem `PGSSLMODE=no-verify`: o TLS é obrigatório, mas o certificado do RDS não é verificado.

## Matriz das 44 operações

Todas as 44 operações estão implementadas no NestJS, em `backend/src/modules/`. Onde indica o módulo que contém a rota. Dono é o agente que responde pelo módulo.

| Método | Caminho | Status | Onde | Dono |
| --- | --- | --- | --- | --- |
| GET | `/armazens` | feita | acervo | traco-dados |
| GET | `/armazens/{armazem_id}` | feita | acervo | traco-dados |
| GET | `/arquivos` | feita | arquivos | traco-dados |
| POST | `/arquivos` | feita | arquivos | traco-dados |
| POST | `/arquivos/{documento_id}/confirmar` | feita | arquivos | traco-dados |
| GET | `/arquivos/{documento_id}/url` | feita | arquivos | traco-dados |
| GET | `/auth/me` | feita | empresa | traco-identidade |
| GET | `/busca/historico` | feita | busca | traco-busca |
| GET | `/busca/itens` | feita | busca | traco-busca |
| GET | `/busca/orcamentos` | feita | busca | traco-busca |
| GET | `/busca/textos` | feita | busca | traco-busca |
| POST | `/empresas` | feita | empresa | traco-identidade |
| GET | `/empresas/ativa` | feita | empresa | traco-identidade |
| GET | `/fornecedores` | feita | acervo | traco-dados |
| POST | `/fornecedores` | feita | acervo | traco-dados |
| GET | `/fornecedores/{fornecedor_id}` | feita | acervo | traco-dados |
| GET | `/health` | feita | health | traco-fundacao |
| GET | `/health/ready` | feita | health | traco-fundacao |
| GET | `/membros` | feita | empresa | traco-identidade |
| POST | `/membros` | feita | empresa | traco-identidade |
| GET | `/obras` | feita | acervo | traco-dados |
| GET | `/obras/{obra_id}` | feita | acervo | traco-dados |
| GET | `/obras/{obra_id}/historico` | feita | acervo | traco-dados |
| GET | `/obras/{obra_id}/orcamento` | feita | acervo | traco-dados |
| GET | `/obras/{obra_id}/propostas` | feita | acervo | traco-dados |
| GET | `/obras/{obra_id}/quantitativos` | feita | acervo | traco-dados |
| GET | `/orcamentos` | feita | acervo | traco-dados |
| POST | `/orcamentos` | feita | acervo | traco-dados |
| GET | `/orcamentos/{orcamento_id}` | feita | acervo | traco-dados |
| PATCH | `/orcamentos/{orcamento_id}` | feita | acervo | traco-dados |
| POST | `/orcamentos/{orcamento_id}/itens` | feita | acervo | traco-dados |
| DELETE | `/orcamentos/{orcamento_id}/itens/{item_id}` | feita | acervo | traco-dados |
| PATCH | `/orcamentos/{orcamento_id}/itens/{item_id}` | feita | acervo | traco-dados |
| POST | `/pedidos/arquivo` | feita | pedidos | traco-arquivos |
| POST | `/pedidos/transcricao` | feita | pedidos | traco-arquivos |
| POST | `/planejamento/assistente` | feita | planejamento | traco-planejar |
| POST | `/planejamento/semelhantes` | feita | planejamento | traco-planejar (com traco-ranking) |
| GET | `/planos` | feita | empresa | traco-identidade |
| GET | `/precos` | feita | acervo | traco-dados |
| GET | `/precos/{preco_id}` | feita | acervo | traco-dados |
| POST | `/precos/{preco_id}/revisao` | feita | acervo | traco-dados |
| GET | `/propostas` | feita | acervo | traco-dados |
| GET | `/referencias` | feita | acervo | traco-dados |
| GET | `/referencias/{obra_id}` | feita | acervo | traco-dados |

## Fases

| Fase | Status | Pendente |
| --- | --- | --- |
| 0. Preparação | quase feita | 0.2 medição em homologação (ainda não feita). 0.4 rulesets do GitHub, que dependem do usuário. |
| 1. Fundação | feita | 1.4 ensaio de atualização a partir da revisão de homologação. |
| 2. Identidade e acesso | feita | Nenhuma. |
| 3. Leitura e escrita | quase feita | 3.4 cache (não feito). Os schemas de resposta das 13 rotas já estão declarados em `acervo.controller.ts` e `historico.controller.ts`; falta validação operacional em homologação. |
| 4. Ranking e planejamento | feita | Nenhuma. |
| 5. Arquivos, worker e indexação | parcial | 5.1–5.5 têm implementação: processamento privado, comandos em `backend/src/comandos/`, `scripts/seed.sh`, worker e indexador Node. Compose e Terraform configuram `WORKER_NEST_ATIVO=true` (no Compose pode ser sobrescrito). Falta confirmar execução em homologação, reconciliação dos índices e reentrega sem perda ou duplicação. |
| 6. Homologação e troca | parcial | Código, Compose, CI e Terraform do corte feitos (#76, #77). 6.2 a 6.5 dependem do usuário: apply, migração, troca de tráfego, `main` e deploy. |
| 7. Transcrição (Transcribe) | feita | Streaming pela API, sem S3 nem tabela. Falta o `terraform apply` da permissão `transcribe:StartStreamTranscription` e a validação com gravações reais em homologação. |

## Divergências intencionais do legado

- 422 para diferença não finita no ranking (#43).
- 422 para NaN fora de campo float (#48).
- 413 para corpo acima de 5 MB (#62).
- Desempate determinístico em `/precos` (#52).
- 503 em vez de 409 para falhas do S3 que não são 404 (#64).

## Pendências pequenas

- O job de processamento agora inclui `ruff format --check`; resultado do CI ainda não verificado.
- Migração `1_documento_sha_por_empresa` criada para substituir a unicidade global de `sha256` por `(empresa_id, sha256)`. Aplicação em ambientes existentes ainda não confirmada.
- Planilhas `.xls` e `.xlsb` não têm leitor.
- O indexador conecta ao RDS com o usuário mestre, em vez de um papel próprio com o mínimo de permissões.
- `api_port` está definido duas vezes: em `infra/modules/network/` (variável, padrão 8000) e em `infra/modules/ecs/` (local, 8000). Trocar um sem o outro quebra o security group ou o target group.
- Build da imagem `migrate` (`backend/prisma/Dockerfile`) adicionado ao CI; execução ainda não verificada.
- Os módulos `pedidos` e `arquivos` leem variáveis de ambiente direto, em vez de `src/infra/config/`.
