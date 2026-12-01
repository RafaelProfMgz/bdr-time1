# Plano de execução por agentes: migração do backend para NestJS

Complementa o [plano de migração](PLANO-MIGRACAO-BACKEND-NEST.md) (o quê e em que ordem) com **quem executa, em que modelo, com que regras para um agente não quebrar o outro**. As fases, os riscos e o teste de aprovação continuam valendo como estão naquele documento.

## Estado de partida (commit `4e1f5a1`, árvore local)

| Item | Estado |
| --- | --- |
| Fase 0 | Matriz em `docs/api/paridade-nest.md`, referência em `docs/api/referencia-migracao-nest.md`, `docs/api/medir-legado.py`. Falta conferir fixtures e inventário de processos |
| Fase 1 | `backend/` existe: config, logging, Postgres, health, integrações |
| Fase 2 | Módulo `empresa` iniciado (Firebase, acesso Postgres) |
| Fase 3 | Módulo `acervo` iniciado (acervo, histórico, orçamentos) |
| Fases 4, 5, 6 | Não iniciadas. `workers/similaridade/` não existe |

Primeira tarefa do Maestro: **auditar** o que está pronto contra a matriz (44 operações) e marcar cada linha como `feita`, `parcial` ou `pendente`. Nenhum agente parte do zero em algo que já existe.

## Papéis e modelos

Todo bot roda em `claude-opus-5.5`; o que muda por papel é o esforço de raciocínio (`low`, `medium`, `high`), passado em `reasoning_effort` no disparo. Teto de 300 créditos por ação (lote). Só modelos Claude, nenhum modelo GPT, em nenhum papel, nem pelo modo `auto`: todo agente roda com o modelo escrito explicitamente.

| Bot | Função | Modelo e esforço | Escreve código? |
| --- | --- | --- | --- |
| **Maestro** | Visão central. Mantém o ledger, a matriz de paridade, o grafo de dependências e a fila de merge. Decide o que cada bot pega. Resolve conflitos de contrato | `claude-opus-5.5`, `medium` | Não (só `docs/`) |
| **Revisor** | **Só code-review.** Um por lote, somente leitura. Emite aprovado ou lista de achados | `claude-opus-5.5`, `medium`; `high` para RLS, segredos e infra; `low` na re-revisão do diff da correção | Não |
| **Integrador** | Roda a suíte completa e o diff de OpenAPI em `develop` depois de cada merge. Detecta quebra cruzada entre módulos | `claude-opus-5.5`, `medium` | Só correção trivial de CI |
| **Fundação** | Fase 1: config, erros `{detail}`, OpenAPI, Compose, CI | `claude-opus-5.5`, `medium` | Sim |
| **Identidade** | Fase 2: Firebase, empresa, RLS por transação, auditoria | `claude-opus-5.5`, `high` | Sim |
| **Dados** | Fase 3: CRUD, anexos, paginação, decimais | `claude-opus-5.5`, `high` | Sim |
| **Busca e cache** | Fase 3: Meilisearch, cache-aside, invalidação | `claude-opus-5.5`, `medium` | Sim |
| **Ranking** | Fase 4: serviço FastAPI privado com scikit-learn, `POST /v1/ranquear` | `claude-opus-5.5`, `medium` | Sim |
| **Planejar** | Fase 4: orquestração NestJS, Bedrock, assistente | `claude-opus-5.5`, `high` | Sim |
| **Arquivos e filas** | Fase 5: pedidos, parsers, transcrição, worker SQS, indexação | `claude-opus-5.5`, `medium` | Sim |
| **Infra** | Fase 6: ECS, ALB, ECR, Terraform, rollback, teste de falhas | `claude-opus-5.5`, `medium` | Sim |
| **Paridade** | Escreve e roda os testes de contrato e de ranking congelado contra o legado | `claude-opus-5.5`, `medium` | Só testes |
| **Escriba** | Atualiza matriz, runbooks e docs depois de cada merge | `claude-opus-5.5`, `low` | Só `docs/` |

Por que assim:

- **Revisor em contexto separado.** O revisor nunca vê a sessão do autor, só o diff, para não herdar os mesmos pontos cegos.
- **Esforço `high` onde o erro vaza dado entre empresas ou decide o resultado** (RLS, identidade, dados, planejar).
- **Esforço `low` em docs e tarefas pequenas.** O Escriba nunca escreve código de produção.

## Regras para um bot não quebrar o outro

1. **Dono por diretório.** Só o dono escreve na sua pasta. Mudar pasta alheia vira pedido ao Maestro.

   | Dono | Pasta |
   | --- | --- |
   | Fundação | `backend/src/infra/`, `backend/src/app*.ts`, `docker-compose*.yml`, `.github/` |
   | Identidade | `backend/src/modules/empresa/` |
   | Dados | `backend/src/modules/acervo/` e módulos de dados novos |
   | Busca e cache | `backend/src/modules/busca/`, `backend/src/infra/cache/` |
   | Ranking | `workers/similaridade/` |
   | Planejar | `backend/src/modules/planejamento/` |
   | Arquivos e filas | `backend/src/modules/pedidos/`, `worker/`, `indexacao/` |
   | Infra | `infra/`, `scripts/` |
   | Paridade | `backend/test/`, `docs/api/fixtures/` |

2. **Contrato primeiro.** O OpenAPI e a matriz de paridade são congelados pelo Maestro. Mudar o contrato exige PR próprio, aprovado pelo Revisor e pelo Maestro antes de qualquer código depender dele.
3. **Um dono para o banco.** O Alembic continua único executor de migrações. Só o Identidade e o Dados propõem migração, e só uma por vez (o Maestro enfileira). Mudança compatível com as duas APIs.
4. **Um worktree e uma branch por bot.** Branch `<tipo>/<descricao>` a partir de `develop`. Nunca `main`, nunca `--no-verify`, nunca force push. Commits e PR seguem o `CLAUDE.md` da raiz e citam a etapa do plano.
5. **Um PR pequeno por etapa**, com o template preenchido.
6. **Fila de merge serial.** Só o Maestro libera o merge, um por vez, depois do selo do Revisor e do verde do Integrador.
7. **Sem dado real.** O repositório é público. Fixtures são fictícias. Nada de segredo, preço ou cliente da BDR.
8. **Testes e builds completos só com sua autorização.** Cada bot roda apenas o teste do módulo que tocou. Suíte completa e build ficam para o Integrador, depois do seu OK.

## Fluxo de cada etapa (pipeline com revisão em paralelo)

```
Worker termina etapa N -> abre PR -> Revisor lê o PR
        |                                  |
        | segue para a etapa N+1           | aprovado -> Integrador -> merge
        | (branch empilhada)               | reprovado -> achados voltam ao Worker
```

- O Worker **não espera** o Revisor. Ele segue para a etapa seguinte numa branch empilhada.
- Limite: **no máximo uma etapa sem revisão** à frente. Com duas pendentes, ele para.
- Reprovação tem prioridade sobre trabalho novo. O Worker corrige o PR e reempilha.
- O Revisor nunca edita. Ele devolve achados com arquivo, linha, risco e correção sugerida.

As regras de custo do steering (`.kiro/steering/migracao-nest.md`, seção "Custo") valem acima desta seção: só `claude-opus-5.5` com modelo explícito, uma revisão por lote em esforço `medium`, `high` para RLS, segredos e infra, teto de 300 créditos por ação, e o CI no lugar da suíte do revisor.

### Checklist fixo do Revisor

1. Isolamento entre empresas: `app.empresa_id` por transação, filtro no Meilisearch, chave de cache.
2. Paridade com o contrato: status, `detail`, decimais, paginação, `204` sem corpo.
3. Permissões `x-permissao` conferidas em cada rota.
4. Idempotência de escrita, fila e reentrega.
5. Falha de dependência devolve erro explícito, nunca lista vazia.
6. Sem segredo, sem dado real, sem escrita fora do diretório do dono.
7. Regras de domínio do `CLAUDE.md`: sem valor presumido, origem guardada, nada consultável sem revisão humana.
8. Testes cobrem o que mudou. Sem comentário narrando alteração.

Saída: `APROVADO` ou `REPROVADO` com achados `bloqueante`, `importante` ou `sugestão`. Só `bloqueante` e `importante` impedem o merge.

## Ordem e paralelismo

```
Fase 0 (Maestro + Paridade)
   |
Fase 1 (Fundação)
   |-----------------------------+------------------+
Fase 2 (Identidade)         Fase 4a (Ranking)    Fase 6a (Infra: imagens, ECS, Terraform)
   |
Fase 3 (Dados || Busca e cache)
   |
Fase 4b (Planejar)  ||  Fase 5 (Arquivos e filas)
   |
Fase 6b (homologação, teste de falhas, troca de tráfego)
```

- **Ranking** só precisa dos fixtures, então roda ao lado da Identidade.
- **Dados e Busca** rodam juntos depois da Identidade, em pastas separadas.
- **Planejar** espera Busca e Ranking. **Arquivos e filas** espera Dados.
- **Troca de tráfego (6b)** é decisão humana. O Maestro só prepara o relatório.

## Controle central do Maestro

Arquivo vivo: `docs/api/ledger-migracao.md`, atualizado pelo Escriba. Contém:

- Matriz de 44 operações com status, dono, PR e selo do Revisor.
- Etapas em andamento, bloqueios e pedidos de mudança de contrato.
- Fila de merge e migrações de banco pendentes.
- Resultado da última suíte do Integrador em `develop`.

Alarmes que param tudo: resultado cruzado entre empresas, queda de paridade, `develop` vermelha por mais de um ciclo, dois bots editando a mesma pasta.

## Passo a passo para começar

1. Você aprova este plano e os modelos.
2. Testes e builds estão autorizados para todos os agentes.
3. O Maestro audita o que já existe e preenche `docs/api/ledger-migracao.md`.
4. O Maestro decide tudo sozinho. A pessoa só faz o merge dos PRs e os deploys.
5. Cada lote seguinte só abre quando o anterior estiver mergeado e o Integrador estiver verde.
