# Planejamento do MVP: Traço, biblioteca de referências técnicas da BDR

> Base: [HackaLucas-BDR.md](./HackaLucas-BDR.md) (Caderno de Desafios "Orçamentos Inteligentes").
> Slogan: *O histórico da obra a serviço do próximo orçamento.*

## Estado de implementação — 01/12/2026

O plano abaixo preserva o escopo e as decisões originais. A arquitetura foi substituída pelo [plano de migração NestJS](PLANO-MIGRACAO-BACKEND-NEST.md): API e worker em `backend/`, Firebase para autenticação, Prisma para migrações, serviços Python privados em `workers/` e indexador Node em `indexador/`. As referências abaixo a FastAPI público, JWT próprio e Alembic são históricas, não instruções de execução atuais. Consulte o [ledger](api/ledger-migracao.md) para o estado da migração.

A conferência estática encontrou busca/Planejar, acervo, orçamentos, anexos, importadores e revisão de preços implementados. A revisão por abas com aprovação em lote (fase 3, rota `/revisao`) e a comparação de 2 a 4 obras (5.3, `/obras?comparar=1,2`) também estão implementadas. A exportação XLSX/CSV (5.5–5.6) sai do painel do Planejar por `POST /exportacao/referencias`; a exportação PDF existente é outra coisa. Baseline, gabarito, métricas antes/depois e homologação do fluxo completo precisam de evidências para encerrar as fases 0 e 6. Esta atualização não atesta testes executados nem implantação na AWS.

## 1. Visão do MVP

Uma biblioteca pesquisável que importa PDFs (com texto selecionável) e planilhas de obras anteriores, extrai um conjunto pequeno de campos, submete esses campos à revisão humana e permite que o orçamentista filtre, compare e exporte referências para Excel, sempre com o vínculo para o documento de origem.

**O MVP não faz:** dimensionamento de estruturas, cálculo de novos quantitativos, recomendação de soluções de engenharia, leitura de DWG/IFC, conexão automática com servidor/SharePoint ou integração com macros VBA (Orientações 1, 5 e 6).

### 1.1 Recorte inicial (premissa)

| Item | Escolha proposta | Justificativa |
|---|---|---|
| Tipologia | Armazéns graneleiros | Já existe aba histórica na planilha (seção 8) e o caderno sugere esse recorte (seção 7). |
| Disciplina | Fundações + estrutura (concreto/aço) | Concentra os dados citados como gargalo: estacas, volume de concreto, peso de aço, taxas. |
| Amostra | 5 a 10 obras, 20 a 40 documentos, com padrões distintos | Orientação 8 pede amostra representativa, sem processar todo o acervo. |
| Formatos | PDF com texto selecionável, XLSX/XLS | Orientação 6. |

> Confirmar o recorte e a amostra autorizada com a BDR antes da Fase 1.

### 1.2 Campos extraídos no MVP

| Grupo | Campo | Unidade padrão | Obrigatório |
|---|---|---|---|
| Identificação | Obra, cliente (restrito), localização (cidade/UF), ano | — | Obra: sim |
| Identificação | Tipologia | taxonomia | Sim |
| Documento | Nome do arquivo, disciplina, revisão, data, página | — | Sim (vínculo com a fonte) |
| Geometria | Comprimento, largura, altura, área construída | m, m² | Não |
| Capacidade | Capacidade de armazenagem | t (ou m³) | Não |
| Fundação | Tipo de estaca, diâmetro, quantidade, comprimento | mm, un, m | Não |
| Estrutura | Volume de concreto, peso de aço, fck | m³, kg, MPa | Não |
| Indicadores (derivados de valores aprovados) | kg aço / m³ concreto, kg aço / m², m³ concreto / m² | kg/m³, kg/m², m³/m² | Não |

Campos sem valor ficam como **"não identificado"**. O sistema nunca preenche lacunas com valores presumidos (Orientação 3).

### 1.3 Stack

| Camada | Tecnologia | Motivo |
|---|---|---|
| Frontend | Next.js (App Router) + TypeScript, hospedado na **Vercel** | Telas de busca, revisão, comparação e exportação. |
| Backend/API | Python 3.12 + FastAPI, gerenciado com `uv`, hospedado na **AWS** | Ecossistema forte para PDF, Excel e busca numérica. |
| Extração | `pdfplumber` (texto e tabelas), `openpyxl`/`pandas` (planilhas), regex + dicionário de sinônimos | Roda no backend, sem enviar arquivos confidenciais a serviços externos (Orientação 7). |
| Busca/similaridade | **scikit-learn**: `StandardScaler`, `nan_euclidean_distances`, `NearestNeighbors`, `TfidfVectorizer` | Ranking de milhares de linhas de Excel em milissegundos, sem treinar modelo (ver 1.5). |
| Banco | PostgreSQL (RDS na AWS, container local) | Filtros estruturados, auditoria e full-text. |
| Arquivos | S3 privado com criptografia | Guarda os originais; o front acessa por URL assinada de curta duração. |
| Exportação | `openpyxl` gerando XLSX com aba de importação padronizada | Compatível com a planilha atual (seção 13). |

Uso de LLM externo para extração fica **fora** do MVP, a menos que a BDR aprove uma plataforma específica.

### 1.4 Arquitetura

```text
Navegador ──HTTPS──> Next.js (Vercel)
                         │  chama a API com token (JWT)
                         ▼
                 API FastAPI (AWS ECS Fargate, atrás de ALB com HTTPS)
                    │            │               │
                    ▼            ▼               ▼
             RDS PostgreSQL   S3 privado    Índice de busca em memória
             (dados, auditoria) (PDF/XLSX)  (scikit-learn, salvo em S3 com joblib)
                    ▲
                    │ fila SQS
             Worker de extração (mesma imagem Docker, outro comando)
```

Decisões:
- **O front não toca nos arquivos.** A Vercel só renderiza telas. Upload e download passam por URLs assinadas do S3 geradas pelo backend, com validade curta.
- **ECS Fargate em vez de Lambda para a API.** `scikit-learn`, `pandas` e `pdfplumber` somam centenas de MB e o índice de busca fica em memória; um container sempre ligado evita cold start e o limite de pacote da Lambda.
- **Extração assíncrona.** Planilhas com milhares de linhas e PDFs longos podem levar minutos; o upload cria um job na SQS e o worker processa sem travar a API.
- **CORS restrito** ao domínio de produção da Vercel e a um padrão controlado para previews.
- **Segredos** (banco, JWT) no AWS Secrets Manager; nada no repositório.
- **Autenticação:** JWT emitido pelo backend no MVP. Amazon Cognito ou o Entra ID da BDR (se já usarem Microsoft 365) ficam como evolução.

### 1.5 Busca com scikit-learn

O acervo terá milhares de linhas nas planilhas (quantitativos, composições, insumos), então a busca precisa ser rápida e explicável. Não há exemplos rotulados para treinar um modelo; a abordagem é **busca por vizinhos mais próximos**.

| Tipo de dado | Técnica | Observação |
|---|---|---|
| Parâmetros numéricos da obra (área, capacidade, dimensões, diâmetro) | `StandardScaler` + pesos por campo + `nan_euclidean_distances` | Compara só os campos preenchidos; **não usar imputer**, para não inventar valores (Orientação 3). Força bruta vetorizada em dezenas de milhares de linhas leva milissegundos. |
| Descrições de itens do Excel (serviços, composições, insumos) | `TfidfVectorizer` com n-gramas de caracteres + `NearestNeighbors(metric="cosine")` | Encontra variações como "conc. fck30", "concreto fck 30 MPa". |
| Categorias (tipologia, tipo de fundação, UF) | Filtro antes do ranking | Não faz sentido medir distância entre um armazém e um silo. |

Fluxo do índice:
1. Ao aprovar dados (Fase 3), o backend reconstrói o índice, salva com `joblib` no S3 e recarrega em memória.
2. Cada consulta retorna os *k* itens mais próximos com a distância.
3. A explicação (campos coincidentes, diferença percentual, campos ausentes) é montada pelo backend a partir dos dados, fora do scikit-learn.

### 1.6 Estrutura do monorepo

```text
dbr/
├── backend/
│   ├── app/
│   │   ├── main.py              # cria o FastAPI e registra rotas
│   │   ├── api/                 # rotas: auth, obras, documentos, revisao, busca, exportacao
│   │   ├── core/                # config (env), segurança, logs
│   │   ├── db/                  # sessão SQLAlchemy
│   │   ├── models/              # tabelas
│   │   ├── schemas/             # Pydantic (entrada/saída da API)
│   │   ├── services/
│   │   │   ├── extraction/      # pdf.py, excel.py, regras.py, unidades.py
│   │   │   ├── search/          # indice_numerico.py, indice_texto.py, explicacao.py
│   │   │   ├── export/          # xlsx.py
│   │   │   └── storage/         # S3 / disco local
│   │   └── worker.py            # consome a fila SQS
│   ├── migrations/              # Alembic
│   ├── tests/
│   ├── Dockerfile
│   ├── pyproject.toml
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── app/                 # rotas Next: /login, /busca, /obras?id=, /revisao, /importar
│   │   ├── components/
│   │   └── lib/api/             # cliente gerado a partir do OpenAPI do FastAPI
│   ├── package.json
│   └── .env.example             # NEXT_PUBLIC_API_URL
├── infra/
│   ├── bootstrap/               # cria o bucket S3 do state do Terraform (roda uma vez)
│   ├── modules/                 # network, ecr, rds, s3, sqs, secrets, ecs
│   └── envs/
│       └── hml/                 # main.tf, variables.tf, backend.tf, terraform.tfvars.example
├── scripts/
│   └── deploy-backend.sh        # build, push no ECR, migração e atualização do ECS via CLI
├── docs/
├── docker-compose.yml           # Postgres + MinIO (S3 local) + backend para dev
├── .github/workflows/
│   └── backend.yml              # lint e testes do backend (sem deploy)
└── README.md
```

Convenções:
- **Vercel:** projeto apontando para `Root Directory = frontend`. O "Ignored Build Step" evita build quando só `backend/` mudou.
- **GitHub Actions:** roda lint e testes apenas com mudanças em `backend/**`. O deploy na AWS é feito pela CLI (seção 1.8).
- **Contrato entre front e back:** o FastAPI publica `/openapi.json`; o front gera os tipos com `openapi-typescript`, evitando divergência de campos.
- **Dev local:** `docker compose up` sobe Postgres, MinIO e API; o front roda com `npm run dev` apontando para `http://localhost:8000`.

### 1.7 Container do backend

O backend Python roda sempre em Docker, do ambiente local até a AWS. A mesma imagem é usada em todos os ambientes; só mudam as variáveis de ambiente.

| Item | Decisão |
|---|---|
| Imagem base | `python:3.12-slim` (Debian). Evitar Alpine: `scikit-learn`, `numpy` e `pandas` não têm wheels prontos para musl e o build fica lento. |
| Dependências | `uv` com `pyproject.toml` + `uv.lock`, instaladas com `uv sync --frozen --no-dev` |
| Build | Multi-stage: o estágio de build instala as dependências num `.venv`; a imagem final copia só o `.venv` e o código |
| Usuário | Não-root (`appuser`) |
| Processos | Uma imagem, dois comandos: API (`uvicorn app.main:app --host 0.0.0.0 --port 8000`) e worker (`python -m app.worker`) |
| Configuração | Somente variáveis de ambiente (`DATABASE_URL`, `S3_BUCKET`, `SQS_QUEUE_URL`, `JWT_SECRET`, `CORS_ORIGINS`); na AWS, os valores vêm do Secrets Manager via definição de tarefa do ECS |
| Saúde | `HEALTHCHECK` e health check do ALB em `/health` |
| Migrações | `alembic upgrade head` executado como tarefa única no deploy, e não na inicialização de cada container |
| Arquivos ignorados | `.dockerignore` com `.venv`, `tests/`, `.env`, `__pycache__`, documentos de amostra |
| Registro | Imagem publicada no Amazon ECR com tag do commit (`git sha`) |

No `docker-compose.yml`, os serviços `api` e `worker` usam o mesmo `build: ./backend`, com `command` diferente, e dependem de `postgres` e `minio`.

### 1.8 Infraestrutura com Terraform e deploy pela CLI

Toda a infraestrutura da AWS é criada com Terraform, executado pela linha de comando. Nada é criado manualmente pelo console.

**Pré-requisitos na máquina de quem faz o deploy:** Terraform 1.10 ou superior, AWS CLI v2, Docker.

**Credenciais:** um perfil da AWS CLI (`aws configure sso` ou `aws configure --profile traco-hml`), usado com `AWS_PROFILE=traco-hml`. Nenhuma chave de acesso fica no repositório ou nos arquivos `.tf`.

**State remoto:** bucket S3 versionado e criptografado, com trava nativa do S3 (`use_lockfile = true`, disponível desde o Terraform 1.10, dispensando DynamoDB). O bucket é criado uma única vez por `infra/bootstrap/`.

| Módulo | Recursos |
|---|---|
| `network` | VPC, 2 subnets públicas (ALB) e 2 privadas (ECS, RDS), security groups |
| `ecr` | Repositório da imagem do backend, com política de limpeza de imagens antigas |
| `rds` | PostgreSQL em subnet privada, criptografado, backup automático ativado |
| `s3` | Bucket dos documentos: privado, criptografado, versionado, CORS só para o domínio da Vercel |
| `sqs` | Fila de extração + fila de mensagens com falha (DLQ) |
| `secrets` | Secrets Manager para `JWT_SECRET`, senha do usuário do app (RLS), chave mestra e chaves restritas do Meilisearch (valores gerados pelo Terraform ou pela tarefa `meili-init`, fora do código) |
| `ecs` | Cluster Fargate, serviços `api` e `worker`, definição de tarefa de migração, ALB com HTTPS (certificado ACM), logs no CloudWatch, roles IAM com permissão mínima (cada serviço acessa só o bucket, a fila e os segredos de que precisa) |
| `ecs` (`meili.tf`) | Meilisearch em serviço próprio com dados no EFS e nome interno `meili.traco-hml.local` (Cloud Map), serviço `indexador` e tarefa única `meili-init`; imagem do Meilisearch espelhada no ECR |

**Subir a infraestrutura:**

```bash
export AWS_PROFILE=traco-hml

# uma vez: bucket do state
cd infra/bootstrap && terraform init && terraform apply

# ambiente de homologação
cd ../envs/hml
terraform init
terraform plan -out=tfplan
terraform apply tfplan
```

**Publicar uma versão do backend** (`scripts/deploy-backend.sh`):

```bash
TAG=$(git rev-parse --short HEAD)
ECR_URL=$(terraform -chdir=infra/envs/hml output -raw ecr_url)

aws ecr get-login-password | docker login --username AWS --password-stdin "${ECR_URL%%/*}"
docker build -t "$ECR_URL:$TAG" backend/
docker push "$ECR_URL:$TAG"

# atualiza as definições de tarefa com a nova imagem
terraform -chdir=infra/envs/hml apply -var "image_tag=$TAG"

# roda a migração como tarefa única e aguarda os serviços estabilizarem
aws ecs run-task --cluster traco-hml --task-definition traco-hml-migrate --launch-type FARGATE \
  --network-configuration "$(terraform -chdir=infra/envs/hml output -raw migrate_network_config)"
aws ecs wait services-stable --cluster traco-hml --services traco-hml-api traco-hml-worker
```

**Front na Vercel sem domínio próprio:** sem certificado ACM o ALB fica só em HTTP. O navegador chama `/api-traco/*` na própria Vercel e o Next repassa ao ALB (`rewrites` em `next.config.ts`). Variáveis na Vercel: `NEXT_PUBLIC_API_URL=/api-traco` e `API_ORIGIN=http://<dns-do-alb>`.

Cuidados:
- Sempre revisar o `terraform plan` antes do `apply`, principalmente mudanças que destroem o RDS ou o bucket.
- RDS e bucket S3 com `deletion_protection` / `prevent_destroy` ligados.
- `terraform.tfvars` com valores reais fica fora do Git; o repositório versiona só o `terraform.tfvars.example`.
- `.terraform/`, `*.tfstate` e `tfplan` no `.gitignore`.

---

## 2. Visão geral das fases

| Fase | Nome | Entrega principal |
|---|---|---|
| 0 | Alinhamento e preparação | Recorte, amostra autorizada, taxonomia e linha de base (tempo atual) |
| 1 | Fundação técnica | Repositório, modelo de dados, autenticação e perfis |
| 2 | Importação e extração | Upload de PDFs/planilhas e extração de campos com evidência |
| 3 | Revisão humana | Fila de revisão, correção, aprovação e histórico de alterações |
| 4 | Busca e similaridade | Entrada estruturada do pedido, filtros e ranking explicado |
| 5 | Visualização, rastreabilidade e exportação | Ficha da obra, comparação, acesso à fonte e exportação XLSX |
| 6 | Métricas, testes e demonstração | Comparativo antes/depois e roteiro de apresentação |
| 7 | Pós-MVP | Roadmap de evolução |

Dependências: 0 → 1 → 2 → 3 → 4 → 5 → 6. As Fases 4 e 5 podem andar em paralelo depois que houver dados aprovados da Fase 3.

---

## 3. Fases e etapas

### Fase 0: Alinhamento e preparação

**Objetivo:** reduzir incertezas antes de escrever código.

| Etapa | Descrição | Saída |
|---|---|---|
| 0.1 | Confirmar com a BDR o recorte (tipologia e disciplina) | Recorte aprovado |
| 0.2 | Obter amostra autorizada de documentos, retirando dados pessoais desnecessários (LGPD) | Pasta de amostra + termo de uso |
| 0.3 | Definir taxonomia mínima: tipologias, disciplinas, tipos de fundação, sistemas estruturais | `taxonomia.yaml` |
| 0.4 | Definir dicionário de unidades e conversões (ex.: t ↔ kg, cm ↔ mm) e casas decimais | `unidades.yaml` |
| 0.5 | Mapear a aba de importação desejada na planilha orçamentária (colunas, ordem, formato) | Layout de exportação |
| 0.6 | Medir a linha de base: um orçamentista localiza 3 referências pelo processo atual; registrar tempo, arquivos abertos e etapas | Planilha de baseline |
| 0.7 | Levantar manualmente o "gabarito" dos campos de 5 documentos para medir a precisão da extração | Gabarito de validação |

**Critério de conclusão:** recorte, amostra, taxonomia, layout de exportação e baseline registrados.

### Fase 1: Fundação técnica

**Objetivo:** monorepo funcionando, com front na Vercel conversando com o back na AWS desde o início, e segurança configurada antes dos dados reais.

| Etapa | Descrição | Saída |
|---|---|---|
| 1.1 | Criar o monorepo conforme a seção 1.6: `backend/`, `frontend/`, `docs/`, `infra/`, `docker-compose.yml`, README | Estrutura versionada |
| 1.2 | Esqueleto do backend Python em Docker conforme a seção 1.7: FastAPI com `uv`, rota `/health`, config por variáveis de ambiente, Dockerfile multi-stage, `.dockerignore` | API rodando em container |
| 1.3 | Esqueleto do frontend: Next.js + TypeScript, layout base, página de login, cliente gerado do OpenAPI | Front rodando localmente |
| 1.4 | Ambiente local com `docker compose`: Postgres, MinIO (S3 local), API e worker usando a mesma imagem | `docker compose up` sobe tudo |
| 1.5 | Modelar entidades: `Obra`, `Documento` (arquivo, hash, revisão, data, situação), `CampoExtraido` (valor, unidade, página, trecho, confiança, status), `ItemPlanilha` (obra, arquivo, aba, linha, descrição, unidade, quantidade, coeficiente, custo restrito, status), `Indicador`, `Usuario`, `Perfil`, `Auditoria` | Migrações Alembic |
| 1.6 | Autenticação JWT (senha com hash) e perfis: Administrador, Orçamentista, Engenheiro, Gestor | Login funcional |
| 1.7 | Regras de acesso: campos restritos (cliente, preços) visíveis só a perfis autorizados | Testes de permissão |
| 1.8 | Registro de auditoria: quem criou, alterou, aprovou e quando | Tabela de auditoria |
| 1.9 | Infra AWS com Terraform conforme a seção 1.8: bootstrap do state, módulos `network`, `ecr`, `rds`, `s3`, `sqs`, `secrets` e `ecs`, aplicados pela CLI | Ambiente de homologação |
| 1.10 | Deploy do backend pela CLI com `scripts/deploy-backend.sh` (build, push no ECR, `terraform apply` com a nova tag, migração, espera de estabilidade); GitHub Actions só com lint e testes de `backend/**`; Vercel com `Root Directory = frontend` e `NEXT_PUBLIC_API_URL`; CORS liberado só para o domínio da Vercel | Deploy reproduzível em um comando |

**Critério de conclusão:** o front publicado na Vercel faz login na API da AWS, o perfil limita o que o usuário vê e toda alteração gera registro de auditoria.

### Fase 2: Importação e extração

**Objetivo:** transformar arquivos em campos candidatos, sempre com evidência.

| Etapa | Descrição | Saída |
|---|---|---|
| 2.1 | Tela de upload no Next: selecionar obra (ou criar), disciplina e arquivos; envio direto ao S3 por URL assinada | Upload funcionando |
| 2.2 | Armazenar arquivo original no S3 com hash SHA-256 (evita duplicatas e garante integridade) | Repositório de arquivos |
| 2.2a | Processamento assíncrono: o upload cria um job na SQS; o worker extrai e atualiza o status (na fila, processando, concluído, erro), exibido no front | Importação sem travar a API |
| 2.3 | Identificar revisão e data a partir do nome do arquivo e do carimbo/legenda do PDF | Metadados de versão |
| 2.4 | Extrator de PDF: texto e tabelas por página com `pdfplumber`; detectar PDF sem texto e marcar como "requer OCR (fora do MVP)" | Texto/tabelas por página |
| 2.5 | Extrator de planilhas com `pandas`/`openpyxl`: ler abas, localizar cabeçalhos e gravar cada linha como `ItemPlanilha` com aba e número da linha de origem. Mapear colunas por modelo de planilha (as obras podem usar layouts diferentes) | Milhares de itens normalizados |
| 2.6 | Regras de extração por campo: regex + sinônimos (ex.: "Ø", "diâm.", "diâmetro"; "CA-50", "aço") e leitura de quadros-resumo | Campos candidatos |
| 2.7 | Normalizar unidades conforme `unidades.yaml`, guardando o valor original ao lado do normalizado | Valores padronizados |
| 2.8 | Gravar evidência de cada campo: página, trecho de texto, célula ou tabela de origem e grau de confiança | Rastreabilidade por campo |
| 2.9 | Campos não encontrados ficam como "não identificado" | Lacunas explícitas |

**Critério de conclusão:** ao importar a amostra, cada campo extraído aponta para arquivo, página/célula e trecho. Medir precisão contra o gabarito da etapa 0.7.

### Fase 3: Revisão humana

**Objetivo:** nada entra na base consultável sem aprovação (seção 14, Supervisão humana).

| Etapa | Descrição | Saída |
|---|---|---|
| 3.1 | Fila de revisão por documento, com status: pendente, aprovado, corrigido, rejeitado | Tela de fila |
| 3.2 | Tela lado a lado: PDF/planilha com destaque do trecho à esquerda, campos à direita | Tela de revisão |
| 3.3 | Corrigir valor/unidade, adicionar campo manualmente, marcar "não identificado" | Edição com auditoria |
| 3.4 | Exigir justificativa ao corrigir ou rejeitar | Justificativas registradas |
| 3.5 | Aprovação publica os campos na base consultável e dispara a reconstrução do índice de busca (seção 1.5) | Dados aprovados e indexados |
| 3.5a | Aprovação em lote para planilhas: o revisor aprova uma aba inteira após conferir uma amostra de linhas e as linhas com alerta (unidade desconhecida, valor fora da faixa, descrição vazia) | Revisão viável com milhares de linhas |
| 3.6 | Cálculo de indicadores (kg/m³, kg/m²) **somente** a partir de campos aprovados, com fórmula e origem visíveis | Indicadores rastreáveis |
| 3.7 | Marcar documento como "superado" quando chega revisão nova da mesma prancha | Controle de versão básico |

**Critério de conclusão:** a busca só retorna dados aprovados, e cada correção mostra autor, data e motivo.

| Estado | Fase 3 |
|---|---|
| Feito | 3.5a: fila de revisão por aba em `/revisao` (`FilaDeRevisao`, `RevisaoDaAba`) e aprovação em lote por `POST /revisao/documentos/:documento_id/abas/:aba/aprovacao`: aprova as linhas pendentes da aba, as linhas com alerta só entram com `incluir_alertas` e justificativa, e cada linha aprovada gera registro de auditoria. |
| Falta | Conferir 3.1 a 3.4, 3.6 e 3.7 contra o código; teste de ponta a ponta no navegador (Playwright). |
| Impede | Amostra real autorizada da BDR para validar o fluxo com orçamentistas. |

### Fase 4: Busca e similaridade

**Objetivo:** o orçamentista informa o que sabe do pedido e recebe obras comparáveis com explicação.

| Etapa | Descrição | Saída |
|---|---|---|
| 4.1 | Formulário de entrada estruturada: tipologia, dimensões, capacidade, localização, finalidade, documentos disponíveis (todos opcionais exceto tipologia) | Tela "Nova solicitação" |
| 4.2 | Indicar lacunas no pedido ("faltam: capacidade, tipo de solo") como roteiro mínimo de coleta | Lista de lacunas |
| 4.3 | Filtros: tipologia, faixa de área/capacidade, UF, tipo de fundação, ano, disciplina | Busca por filtros |
| 4.4 | Busca textual nos itens de planilha e no texto dos PDFs com `TfidfVectorizer` (n-gramas de caracteres) + `NearestNeighbors(metric="cosine")` | Busca livre tolerante a abreviações |
| 4.5 | Ranking de obras com scikit-learn: filtro por categoria, `StandardScaler` + pesos por campo + `nan_euclidean_distances`, sem imputar lacunas | Lista ordenada por similaridade |
| 4.6 | Explicação do ranking: campos coincidentes, diferenças percentuais, campos ausentes e grau de similaridade | "Por que esta obra?" |
| 4.7 | Alerta de validação: diferença acima de um limite configurável (ex.: área > 30%) exibe "requer validação da engenharia" | Indicador de confiança |
| 4.8 | Aviso fixo: "Referência histórica. Não confirma aplicabilidade à nova obra." | Transparência |

**Critério de conclusão:** com um pedido de exemplo, o sistema retorna obras ordenadas, mostra por que cada uma foi sugerida e sinaliza diferenças relevantes.

### Fase 5: Visualização, rastreabilidade e exportação

**Objetivo:** levar a referência até a planilha orçamentária sem perder a origem.

| Etapa | Descrição | Saída |
|---|---|---|
| 5.1 | Ficha da obra: dados aprovados, indicadores, documentos e revisões | Tela de detalhe |
| 5.2 | Botão "abrir fonte": abre o documento na página/célula de origem | Acesso à fonte em 1 clique |
| 5.3 | Comparação lado a lado de 2 a 4 obras, destacando diferenças | Tela de comparação |
| 5.4 | Seleção de referências para a solicitação, com campo de justificativa/ajuste do orçamentista | Lista de referências escolhidas |
| 5.5 | Exportar XLSX no layout da etapa 0.5: valor, unidade, obra, arquivo, revisão, página, status de validação, justificativa | Arquivo de importação |
| 5.6 | Exportar também CSV para uso genérico | CSV |
| 5.7 | Registrar a solicitação e as referências usadas, permitindo que orçamentos validados voltem ao histórico (ciclo de aprendizagem) | Histórico de uso |

**Critério de conclusão:** o XLSX exportado abre sem erro, segue o layout combinado e cada linha identifica sua fonte.

| Estado | Fase 5 |
|---|---|
| Feito | 5.3: comparação de 2 a 4 obras em `/obras?comparar=1,2` (`Comparacao.tsx`, limites em `frontend/lib/comparacao.ts`). 5.5 e 5.6: exportação XLSX/CSV pelo painel do Planejar, `POST /exportacao/referencias`. |
| Falta | Conferir 5.1, 5.2, 5.4 e 5.7 contra o código; homologação do fluxo completo. |
| Impede | Amostra real autorizada da BDR e layout de importação confirmado (etapa 0.5). |

### Fase 6: Métricas, testes e demonstração

**Objetivo:** provar a melhoria com números (seção 7, Evidências de melhoria; Orientação 8).

| Etapa | Descrição | Saída |
|---|---|---|
| 6.1 | Testes automatizados: extração (contra gabarito), normalização de unidades, permissões, ranking de busca (casos conhecidos devem aparecer no topo) e exportação | Suíte de testes |
| 6.1a | Teste de carga da busca com o volume real de linhas das planilhas; meta de resposta abaixo de 1 s | Tempo de busca medido |
| 6.2 | Medir precisão da extração: % de campos corretos, % de lacunas sinalizadas corretamente | Relatório de qualidade |
| 6.3 | Repetir a tarefa da baseline (etapa 0.6) usando a biblioteca | Medição "depois" |
| 6.4 | Painel simples: tempo de pesquisa, arquivos abertos, número de etapas, cobertura de campos, consistência de unidades, acesso à fonte | Painel antes × depois |
| 6.5 | Roteiro de demo: importar → revisar → buscar → comparar → abrir fonte → exportar | Script da apresentação |
| 6.6 | Documentar limitações e caminho de expansão para outras tipologias | README + slide |

**Critério de conclusão:** comparação antes/depois apresentada com dados reais da amostra.

| Estado | Fase 6 |
|---|---|
| Feito | 6.4: tela de qualidade em `/dashboard?aba=qualidade` (a antiga `/painel` redireciona para ela) e `GET /painel` (cobertura de campos, consistência de unidades, acesso à fonte, revisados × pendentes, medidos no banco sob RLS); antes × depois lido de `docs/metricas/baseline.json`, exibido como *não medido* enquanto `null`. 6.5: roteiro em [DEMO.md](DEMO.md). 6.6: limitações e expansão no README e texto do slide em [DEMO.md](DEMO.md). |
| Falta | 6.1 e 6.1a (suíte e carga da busca), 6.2 (precisão contra gabarito real), 6.3 e o preenchimento da baseline com a medição real. |
| Impede | Amostra real autorizada da BDR e sessão de medição com orçamentistas (etapas 0.6 e 6.3). |

### Fase 7: Pós-MVP (fora da entrega obrigatória)

| Etapa | Evolução |
|---|---|
| 7.1 | Ampliar tipologias: silos, barracões, usinas, instalações industriais |
| 7.2 | OCR para PDFs digitalizados |
| 7.3 | Leitura de DWG/IFC e extração de quadros de desenhos |
| 7.4 | Conexão automática com pastas do servidor e SharePoint, com sincronização periódica |
| 7.5 | Biblioteca hierárquica de composições (etapas, subetapas, serviços, insumos) reutilizáveis por blocos |
| 7.6 | Integração com a planilha via área de importação lida por macro VBA |
| 7.7 | Busca por similaridade avançada (embeddings locais) |
| 7.8 | Painel de gestão: volume de propostas, uso das referências, ajustes posteriores, conversão |
| 7.9 | Controle de versões de projetos (dor relacionada da seção 5) |
| 7.10 | Central administrativa da plataforma (`/admin`, só leitura, restrita a `ADMIN_PLATAFORMA_UIDS`): saúde das dependências e da fila, custo da AWS pelo Cost Explorer (mês, por serviço, por dia e previsão, filtrado pelos serviços do Traço porque a conta é compartilhada) e uso pelo CloudWatch. Ativação em [infra/README-ADMIN.md](../infra/README-ADMIN.md) |

---

## 4. Rastreabilidade dos requisitos

| Requisito do caderno | Onde é atendido |
|---|---|
| Entrada estruturada (seção 7) | 4.1, 4.2 |
| Busca de similares com explicação (seção 7) | 4.3 a 4.6 |
| Referências quantitativas (seção 7) | 1.2, 2.6, 3.6 |
| Rastreabilidade (seções 7 e 14, Orientação 7) | 2.2, 2.3, 2.8, 5.2, 5.5 |
| Integração com Excel (seções 7 e 13) | 0.5, 5.5 |
| Validação humana (seções 7 e 14) | Fase 3 |
| Aprendizagem / ciclo de atualização (seções 7 e 11) | 3.5, 5.7 |
| Evidências de melhoria (seção 7, Orientação 8) | 0.6, 0.7, Fase 6 |
| Controle de acesso e confidencialidade (seções 12 e 14) | 1.6, 1.7, 1.4 da arquitetura (S3 privado, URLs assinadas) |
| Segurança da informação (seção 14) | 1.8, 1.9, 1.10 (HTTPS, Secrets Manager, CORS restrito) |
| Versionamento (seção 14) | 2.3, 3.7 |
| Padronização de unidades (seção 14) | 0.4, 2.7 |
| Transparência e confiança (seção 14) | 2.9, 4.6 a 4.8 |
| LGPD (seção 13) | 0.2, 1.7 |
| Dados incompletos sem presunção (Orientação 3) | 2.9, 3.3 |

## 5. Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Amostra não liberada a tempo | Começar com documentos fictícios no mesmo formato; trocar pela amostra real assim que liberada. |
| PDFs escaneados sem texto | Detectar e sinalizar; OCR fica para o pós-MVP. |
| Padrões de documento muito diferentes | Regras de extração por campo com sinônimos; revisão humana cobre o restante. |
| Layout da planilha da BDR complexo | Exportar para uma aba de importação separada, sem mexer nas fórmulas e macros existentes. |
| Indicadores interpretados como valor definitivo | Aviso fixo, status de validação e alerta de engenharia em cada resultado. |
| Planilhas de obras com layouts diferentes | Mapeamento de colunas por modelo de planilha, cadastrado pelo administrador; linhas não mapeadas vão para revisão. |
| Revisão manual inviável com milhares de linhas | Aprovação em lote por aba com amostragem e alertas automáticos (etapa 3.5a). |
| Arquivos confidenciais saindo do ambiente da BDR | Front na Vercel não recebe arquivos; tudo fica em S3 privado na conta AWS autorizada pela BDR. Confirmar se a BDR aceita a Vercel e qual região da AWS usar. |
| Custo da AWS durante o evento | Fargate e RDS nos menores tamanhos, um único ambiente de homologação, alerta de orçamento no AWS Budgets (`infra/envs/hml/budgets.tf`) e acompanhamento na central administrativa (7.10). |

## 6. Pendências para confirmar com a BDR

1. Recorte final (tipologia e disciplina).
2. Amostra autorizada e regras de uso dos arquivos.
3. Layout da aba de importação na planilha orçamentária.
4. Limites de diferença que disparam "requer validação da engenharia".
5. Plataformas aprovadas para processamento fora do ambiente local (Vercel, conta e região da AWS).
6. Volume real das planilhas (número de arquivos e de linhas) para dimensionar a busca e a revisão em lote.
