# Referência da migração do backend

> **Corte feito.** O backend Python (FastAPI, Alembic, worker e indexador) foi removido: `backend/` é o NestJS e a API responde na porta 8000 do Compose. A Fase 0 abaixo registra o legado como ele era no commit `26ff253` (use `git show 26ff253:<caminho>` para ler `backend/app/`, `backend/migrations/` e `docs/api/medir-legado.py`). Os comandos das Fases 1 e 2 já usam os nomes finais dos serviços.

## Fase 0

A [matriz de paridade](paridade-nest.md) registra as 44 operações em 38 caminhos. O legado medido está em `4e1f5a1fb214669ca841e3058f479761fc461f98`.

| Componente | Referência no repositório |
| --- | --- |
| Alembic | Cadeia linear `0001 → 0018`. Modelo multiempresa em `0002`, grupos e permissões em `0003`, RLS e papel de runtime em `0004`, FKs por empresa em `0005`, itens e fila de mudanças em `0006–0007`, dados de origem e histórico em `0008–0017`, orçamento de planilha e marcadores de indexação em `0018`. |
| PostgreSQL | Proprietário `traco` no Compose, usado por Alembic e por comandos operacionais legados. `traco_app` é o papel da API sem superusuário nem BYPASSRLS. Leituras por empresa dependem do contexto transacional. O Terraform do RDS ainda não declara Multi-AZ. |
| Meilisearch | `traco_itens` usa `item_busca_pendente`; `traco_itens_textos` usa marcadores em textos de documentos; `traco_itens_obras`, `traco_itens_orcamentos` e `traco_itens_historico` comparam `indexado_em` a `atualizado_em`. A inicialização cria chaves restritas de busca e escrita. O ECS declara uma tarefa Meili e uma de indexação. |
| S3 e MinIO | Bucket local `traco-documentos`; homologação usa `documents_bucket_name` no Terraform. Anexos passam por URL PUT assinada, confirmação por metadados do objeto e URL GET assinada. |
| SQS e ElasticMQ | `traco-extracao` e `traco-extracao-dlq` no Compose, visibilidade de 300 s e limite de três recebimentos. O worker do Python (removido no corte) consumia `tipo` e `payload`. O handler `processar_documento` registra o ID e retorna. O processo confirma a mensagem depois que o handler retorna. |
| Importação | `app.importar_obra` registra arquivos e itens de obra. `app.importar_planilhas_gestao` registra dados das planilhas operacionais. `app.popular_bdr` coordena a importação da base BDR e liberação de acesso. `app.popular_ficticio` gera dados sintéticos. |
| Extração e indexação | `app.extrair_textos` extrai textos de documentos. `app.indexador_busca` drena mudanças de itens e atualiza textos, obras, orçamentos e histórico. `app.indexar_historico` processa os registros de gestão. `app.indexar_tudo` faz a reconciliação e reconstrução em lotes. |

### Como reproduzir

Use um projeto Compose descartável com as portas locais livres. O script cria empresas, usuários e registros próprios a cada execução. A massa sintética `traco-legado-v1` contém duas empresas, dois administradores, um engenheiro, 14 obras e um item indexável. O cenário registra login e cadastro via Firebase Auth Emulator, isolamento por empresa e grupo, busca, ranking, edição e exclusão de item de orçamento, envio multipart de um pedido e upload e download assinados.

```sh
docker compose -p traco-migracao up -d --build api indexador-busca
docker compose -p traco-migracao exec -T api python - < docs/api/medir-legado.py
```

Em 30 de novembro de 2026, foram feitas 30 chamadas sequenciais por operação, após uma chamada de aquecimento, de dentro do contêiner da API. Os percentis usam a posição inteira imediatamente acima de `n × percentil`.

| Operação | p50 (ms) | p95 (ms) |
| --- | ---: | ---: |
| Perfil autenticado | 8,04 | 10,47 |
| Busca de itens | 12,82 | 15,66 |
| Similaridade | 16,94 | 20,83 |
| Consulta de orçamento | 11,72 | 14,23 |
| Emissão da URL de download | 10,33 | 13,21 |

O ranking pré-selecionou 12 obras e devolveu `A00 → A07`, com notas `100, 81, 66, 54, 44, 36, 29, 24`. A URL de download informa validade de 300 s. As 12 candidatas caracterizam este fixture. O volume típico de homologação depende de medição própria. O pré-filtro no legado aceita até mil candidatas por busca.

Para repetir a falha de busca no projeto descartável, pare somente o Meilisearch, execute `docker compose -p traco-migracao exec -T api python - --meili-offline < docs/api/medir-legado.py` e inicie o Meilisearch novamente. No ensaio local, login, cadastro e obras responderam enquanto busca e similaridade retornaram 503.

### Integração

A consulta ao GitHub em 30 de novembro de 2026 retornou `protected: false` e nenhuma regra ativa para `develop` e `main`. O repositório aceitava squash, merge commit e rebase, com exclusão automática desativada. O CI local aceita PRs de trabalho em `develop` e exige a `develop` do próprio repositório como origem de PRs para `main`. O script administrativo declara o ruleset desejado de cada branch. A ativação no GitHub, o primeiro PR de integração com CI remoto e a promoção após homologação ainda estão pendentes.

## Organização do NestJS com DDD

O `AppModule` compõe módulos por área. Cada área de negócio separa domínio, aplicação, apresentação e infraestrutura. A estrutura do módulo de empresas é:

```text
src/modules/empresa/
  domain/
  application/
    empresa.service.ts
  presentation/http/
    empresa.controller.ts
  infra/
    acesso-postgres.ts
    firebase-identidade.ts
  empresa.module.ts
```

- `domain/` concentra entidades, objetos de valor e regras de negócio. O domínio é TypeScript independente do NestJS, do PostgreSQL e dos DTOs HTTP.
- `application/` coordena casos de uso e declara as portas que eles usam. A aplicação depende do domínio e consome as portas por injeção.
- `presentation/http/` contém controllers e DTOs HTTP. A pasta interna `empresa` preserva os caminhos públicos `/empresas` e `/empresas/ativa`.
- `infra/` dentro de uma área implementa os adaptadores específicos dela. A infraestrutura compartilhada fica em `src/infra/`, incluindo o pool PostgreSQL e seu encerramento. Os adaptadores de persistência multiempresa usam o mesmo cliente durante cada transação, com o contexto RLS definido dentro dela.
- `<área>.module.ts` é o ponto de composição do NestJS. Ele conecta portas e adaptadores, aplica a injeção de dependências e registra os controllers.

O módulo operacional de saúde já usa aplicação, apresentação HTTP e composição. Ele consulta o PostgreSQL por uma porta de prontidão e dispensa uma camada de domínio por não ter regras de negócio. O diagnóstico das outras integrações roda em um contexto NestJS próprio, fora do processo HTTP.

Na arquitetura final, o NestJS é o dono do acesso ao PostgreSQL, das permissões e da seleção de candidatas. O FastAPI privado recebe parâmetros e atributos comparáveis, executa o ranking com scikit-learn e devolve identificadores opacos, notas e diferenças. O serviço de ranking opera sem conexão ou credenciais de PostgreSQL. Durante a coexistência, o FastAPI público em `backend/` mantém o acesso atual até a migração das rotas.

## Fase 1

```sh
docker compose up -d --build api
curl -fsS http://localhost:8000/health
curl -fsS http://localhost:8000/health/ready
docker compose exec api node dist/src/check-integrations.js
```

O NestJS usa a porta 8000 (durante a coexistência usou 8001), com Swagger em `/docs` e as operações disponíveis em `/openapi.json`. A sonda `/health` verifica o processo, e `/health/ready` valida o banco com o papel de runtime e verifica se a tabela de referência tem RLS ativo. Use a primeira para o roteamento que deve continuar durante falhas externas. O diagnóstico separado verifica Firebase Auth Emulator, Meili, MinIO e ElasticMQ. O perfil local mantém Alembic como executor de migração.

```sh
cd backend
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
```

O Compose descartável aplicou a cadeia Alembic em PostgreSQL novo e confirmou a atualização local de `0017` para `0018`. Ainda é preciso confirmar a revisão de homologação e ensaiar a atualização de uma cópia dessa revisão. Quando o Meilisearch ficou indisponível, as duas sondas do NestJS permaneceram disponíveis. Com o PostgreSQL parado, `/health` respondeu 200 e `/health/ready` retornou 503 com `detail`. A readiness recuperou após a volta do banco, sem reiniciar o NestJS. A suíte inicial compara as duas operações de saúde e exercita `x-permissao` e as respostas HTTP 422 e 204 com um controller de teste. O ranking FastAPI privado, o deploy em ECS e o ensaio de perda de réplica permanecem pendentes.


## Fase 2

O NestJS implementa `GET /auth/me`, `GET /planos`, `POST /empresas`, `GET /empresas/ativa` e `GET` e `POST /membros` no módulo `empresa`. A apresentação HTTP valida os DTOs e seleciona o ator. A aplicação cuida do cadastro, das permissões e das vagas. O PostgreSQL reserva um cliente por transação, valida o papel de runtime e aplica `app.firebase_uid`, `app.usuario_id` e `app.empresa_id` com escopo transacional. Os convites adquirem um lock por empresa antes de contar vagas. O adaptador Firebase reaproveita contas confirmadas e contas provisionadas pelo TRAÇO.

Para rodar o teste com PostgreSQL e Firebase Auth Emulator no projeto Compose descartável:

```sh
docker compose -p traco-migracao up -d --build api
cd backend
TRACO_INTEGRATION_URL=http://localhost:8000 \
TRACO_EMULATOR_URL=http://localhost:9099 pnpm test
```

O cenário cria usuários e empresas fictícios e testa seleção de empresa, bloqueio entre empresas, restrição por permissão, validação do cabeçalho e convites. Rode com `DB_POOL_MAX=1` para exercitar reutilização forçada e com o pool padrão para exercitar a concorrência por vaga. A verificação no navegador apontou o proxy `/api-traco` do frontend ao NestJS e confirmou cadastro de duas empresas, novo login e bloqueio de acesso cruzado com 403.

A aplicação local permite validar essas rotas em paralelo. As rotas de acervo, busca, orçamentos e anexos seguem no legado até suas respectivas fases. O CI remoto e a homologação continuam pendentes.
