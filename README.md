# Traço

> *O histórico da obra a serviço do próximo orçamento.*

Biblioteca pesquisável de referências técnicas de obras anteriores da BDR. O orçamentista informa o que sabe do pedido e encontra obras semelhantes, com quantitativos e o link para o documento de origem. Projeto do HackaLucas, desafio "Orçamentos Inteligentes".

**Por que "Traço":** na obra, *traço* é a proporção do concreto (1 : 2 : 3 de cimento, areia e brita), a receita que se reaproveita de uma obra para outra. Também é o rastro que um valor deixa até a sua origem. O produto faz as duas coisas: reaproveita o que já foi executado e mostra de onde cada número veio. O logotipo usa três barras na proporção 1 : 2 : 3.

- Desafio: [docs/HackaLucas-BDR.md](docs/HackaLucas-BDR.md)
- Plano do MVP (fases e etapas): [docs/PLANEJAMENTO-MVP.md](docs/PLANEJAMENTO-MVP.md)

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `backend/` | API e worker em NestJS (Node 26, TypeScript, `pnpm`, Docker) e migrações Prisma (`backend/prisma/`) |
| `workers/` | Serviços Python privados: `similaridade/` (scikit-learn) e `processamento/` (PDF, planilhas, texto). Python 3.12, `uv`, Docker |
| `indexador/` | Indexador do Meilisearch (Node, `pnpm`, contêiner próprio) |
| `frontend/` | Next.js 16 + TypeScript (Vercel) |
| `infra/` | Terraform da AWS (ECS Fargate, RDS, S3, SQS, Secrets Manager) |
| `scripts/` | Deploy do backend e configuração do GitHub |
| `.github/` | CI, template de PR e validador do PR |
| `.claude/`, `*/.claude/` | Skills do Claude Code (globais e por projeto) |

## Instalação

### 1. O que cada pessoa precisa

| Ferramenta | Versão | Para quê | Quem precisa |
|---|---|---|---|
| Git | 2.30+ | Versionamento e hooks | Todos |
| Node.js + npm | 26 LTS (ver `.nvmrc`) | Hooks do Git (Husky) e frontend | Todos |
| pnpm | 10 (via corepack) | Dependências e testes de `backend/` e `indexador/` | Quem mexe em `backend/` ou `indexador/` |
| Docker + Docker Compose | Docker 24+, Compose v2 | Subir banco, Meilisearch, S3, fila, API, worker, indexador e workers Python localmente (o frontend roda fora) | Todos |
| uv | mais recente | Python 3.12, dependências, lint e testes dos workers | Quem mexe em `workers/` |
| Terraform | 1.10+ (CI usa 1.17.2) | Infra da AWS e `terraform fmt` no commit | Quem mexe em `infra/` |
| AWS CLI | v2 | Deploy do backend | Quem faz deploy |
| GitHub CLI (`gh`) | 2.x | Abrir PR pelo terminal e configurar o repositório | Opcional; obrigatório para o admin |
| shellcheck, tflint, gitleaks | mais recentes | Rodar localmente os mesmos checks do CI | Opcional |

O hook de commit só exige a ferramenta das pastas que você alterou. Quem mexe só em `frontend/` precisa de Git e Node (e do Docker, se quiser a API local).

**Windows:** use o **WSL2** com Ubuntu (`wsl --install` no PowerShell como administrador) e siga os comandos de Linux dentro dele. Instale o Docker Desktop com a integração WSL ligada. Clone o repositório dentro do WSL (`~/`), e não em `/mnt/c/`.

### 2. Como instalar

Comandos para Linux Debian/Ubuntu (inclui WSL) e para macOS com [Homebrew](https://brew.sh).

**Git**

```bash
sudo apt update && sudo apt install -y git unzip curl   # Linux
xcode-select --install                                  # macOS
```

**Node.js 26 LTS** (via nvm, sem `sudo`)

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.41.0/install.sh | bash
# feche e abra o terminal
nvm install 26 && nvm alias default 26
```

**Docker**

```bash
# Linux
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker "$USER"      # permite usar docker sem sudo
# saia da sessão e entre de novo (ou reinicie) para valer

# macOS / Windows: instale o Docker Desktop
# https://www.docker.com/products/docker-desktop/
```

**pnpm** (backend e indexador)

```bash
npm install --global corepack@0.36.0   # o Node 25+ não traz o corepack
corepack enable      # usa a versão de pnpm declarada em cada package.json
```

**uv** (workers Python)

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh    # Linux
brew install uv                                     # macOS
# feche e abra o terminal
```

O uv instala o Python 3.12 sozinho no primeiro `uv sync`. Não é preciso instalar Python à parte.

**Terraform** (infra)

```bash
# Linux: binário em ~/.local/bin
curl -sSLo /tmp/tf.zip https://releases.hashicorp.com/terraform/1.17.2/terraform_1.17.2_linux_amd64.zip
mkdir -p ~/.local/bin && unzip -o /tmp/tf.zip terraform -d ~/.local/bin

# macOS
brew tap hashicorp/tap && brew install hashicorp/tap/terraform
```

Se `terraform` não for encontrado, adicione `export PATH="$HOME/.local/bin:$PATH"` ao `~/.bashrc` ou `~/.zshrc`.

**AWS CLI v2** (deploy)

```bash
# Linux
curl -sSLo /tmp/awscliv2.zip https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip
unzip -q /tmp/awscliv2.zip -d /tmp && sudo /tmp/aws/install

# macOS
brew install awscli

aws configure sso    # ou: aws configure --profile traco-hml
```

**GitHub CLI** (opcional)

```bash
sudo apt install -y gh    # Linux (Debian 12+/Ubuntu 22.04+)
brew install gh           # macOS
gh auth login
```

**Checks opcionais do CI**

```bash
sudo apt install -y shellcheck                   # Linux
brew install shellcheck tflint gitleaks          # macOS
# tflint e gitleaks no Linux: binários em
# https://github.com/terraform-linters/tflint/releases e https://github.com/gitleaks/gitleaks/releases
```

### 3. Conferir a instalação

```bash
git --version
node --version          # v22.x
docker run --rm hello-world && docker compose version
pnpm --version          # backend e indexador
uv --version            # workers
terraform version       # infra
aws --version           # deploy
```

### 4. Preparar o projeto

```bash
git clone git@github.com:RafaelProfMgz/traco-time.git && cd traco-time

npm install                          # raiz: instala os hooks do Git (Husky). Obrigatório.
(cd frontend && npm ci)              # dependências do front
(cd backend && pnpm install)         # dependências da API NestJS
(cd indexador && pnpm install)       # dependências do indexador
(cd workers/similaridade && uv sync) # dependências do serviço de ranking (inclui ruff e pytest)
(cd workers/processamento && uv sync)
```

### 5. Rodar localmente

Se o Docker retornar `permission denied` no socket, abra uma sessão com o grupo `docker`.
No Linux, `newgrp docker` ativa o grupo quando o usuário já foi adicionado. Se ainda não
estiver cadastrado, siga a configuração do Docker Engine e entre de novo na sessão.
[Acesso ao Docker Engine no Linux](https://docs.docker.com/engine/install/linux-postinstall/)

Na raiz do repositório, execute:

```bash
docker compose up --build
```

O Compose sobe a API NestJS (porta 8000), o worker, o indexador, os serviços Python
`similaridade` e `processamento`, o PostgreSQL, o Meilisearch e os serviços locais de
armazenamento (MinIO), fila (ElasticMQ) e autenticação (Firebase Auth Emulator).
O serviço `migrate` aplica as migrações do Prisma e o `meili-init` cria as chaves do Meilisearch;
o indexador cria os índices.
O frontend roda fora do Docker, direto no Node (em produção vai para a Vercel):

```bash
cd frontend
npm run dev
```

O cadastro local usa o projeto fictício `demo-traco` e aceita um e-mail de teste, como
`teste@example.com`, e uma senha fictícia. As contas ficam no volume `firebase-auth-data`,
com exportação quando o emulador é encerrado normalmente. Se você já tem um `frontend/.env.local`,
confirme que `NEXT_PUBLIC_API_URL` aponta para a API local.
[Configuração de autenticação](docs/autenticacao-firebase.md)

| Serviço | Endereço |
|---|---|
| Frontend (`npm run dev`) | http://localhost:3000 |
| API (Swagger) | http://localhost:8000/docs |
| Firebase Auth Emulator | http://127.0.0.1:9099 |
| Health | http://localhost:8000/health e `/health/ready` (com banco) |
| Meilisearch | http://localhost:7700 |
| MinIO (console S3) | http://localhost:9001, usuário `minio_local` / `minio_local_secret` |
| Postgres | `localhost:5432`, banco/usuário `traco`, senha `traco_local` |

As portas do quadro são os padrões. Se alguma estiver ocupada por outro projeto, copie
`.env.example` para `.env` na raiz e troque só ela (ex.: `PORTA_MEILI=7701`). O projeto do Compose
se chama `traco-time` e os volumes, `traco-time_*`.

Abra **Criar conta** para cadastrar um usuário de teste. Depois, selecione ou crie uma empresa
e abra **Planejar** (`/projetar`).
Uma empresa nova vê resultados quando tem itens de planilha aprovados ou corrigidos.
O dashboard e as fichas consultam obras e orçamentos cadastrados para a empresa ativa.

Para rodar a API fora do Docker, mantendo o resto no compose:

```bash
docker compose up -d postgres migrate minio minio-init elasticmq meilisearch meili-init firebase-auth similaridade processamento
cd backend
pnpm install
pnpm build && pnpm start
```

Exporte antes as variáveis do bloco `x-backend-env` do `docker-compose.yml` apontando para
`localhost` (portas de cada serviço no quadro acima), `APP_ENV=local`,
`FIREBASE_PROJECT_ID=demo-traco` e `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`. A chave de busca
do Meilisearch vem de `MEILI_SEARCH_KEY` (fora do Docker não existe o volume das chaves).

#### Busca com Meilisearch

O Compose gera a chave mestra e chaves com permissões separadas para a API e o indexador.
Os dados do Meilisearch e as chaves ficam em volumes persistentes. O indexador carrega os
itens de planilha existentes e consome a fila gravada com as alterações no Postgres.

Em **Planejar**, busque um item pela descrição ou pelo nome e código do insumo vinculado
quando seu perfil tiver `insumo:ver`. A API usa `GET /busca/itens` e exige `projeto:ver`.
O Swagger permite filtrar por `obra_id` e `insumo_id` usando um ID token do Firebase e o
header `X-Empresa-Id` quando houver mais de uma empresa. Cada resultado inclui a origem na
planilha.

Em outro host Docker, rode o serviço com a mesma imagem, chave mestra e volume persistente.
Se a API e o indexador estiverem em outra máquina, disponibilize o Meilisearch em rede privada
com HTTPS e configure `MEILI_URL` nessa rede. Passe `MEILI_SEARCH_KEY` à API e `MEILI_INDEX_KEY`
ao indexador (`indexador/`, `node dist/main.js --intervalo 5`). O indexador usa as variáveis `DB_*` do usuário
dono para ler entre empresas e consumir a fila interna. Mantenha esse processo em um ambiente
com acesso privado ao Postgres. Se o volume precisar ser recriado, reinicie o indexador para
reconstruir o índice a partir do Postgres. [Documentação do Meilisearch com Docker](https://www.meilisearch.com/docs/resources/self_hosting/getting_started/docker)

### 6. Comandos do dia a dia

| Onde | Comando | O quê |
|---|---|---|
| `backend/` | `pnpm test` | Testes (`pnpm lint` e `pnpm typecheck` antes do PR) |
| `backend/` | `pnpm db:migrate` | Aplica as migrações do Prisma num banco local descartável (veja `backend/prisma/README.md`) |
| `backend/` | `pnpm comando:popular-ficticio --recriar --email <seu-email> --simular-revisao` | Popula a empresa "Demo (dados fictícios)" e dá acesso a você (entre no app uma vez antes) |
| `backend/` | `pnpm comando:importar-obra "<pasta da obra>" --criar-empresa "<empresa>"` | Importa a pasta de uma obra real. Tudo nasce `pendente`. Seguem `comando:extrair-textos` (lê o conteúdo dos documentos, precisa do serviço `processamento`) e `comando:importar-planilhas` |
| raiz | `./scripts/seed.sh "<pasta da obra>" --criar-empresa "<empresa>"` | Migrações + importação da obra + reindexação completa do Meilisearch (precisa do `docker compose up -d`) |
| `indexador/` | `pnpm install && pnpm lint && pnpm typecheck && pnpm test` | Checks do indexador |
| `workers/similaridade/`, `workers/processamento/` | `uv run ruff check && uv run pytest` | Lint e testes dos serviços Python |
| `frontend/` | `npm run lint && npm run typecheck && npm run build` | Mesmos checks do CI |
| raiz | `terraform fmt -recursive infra` | Formatar Terraform |
| raiz | `docker compose down -v` | Parar tudo e apagar os dados locais |

### 7. Problemas comuns

| Sintoma | Causa | Solução |
|---|---|---|
| `Task failed to spawn: uv ... ENOENT` no commit | uv não instalado ou fora do `PATH` | Instale o uv (passo 2) e abra um novo terminal |
| `Task failed to spawn: terraform fmt ENOENT` | Terraform não instalado | Instale o Terraform (passo 2) |
| `Task killed: eslint ... SIGKILL` | Outra tarefa do lint falhou antes | Resolva o primeiro erro da lista |
| `permission denied ... /var/run/docker.sock` | Usuário fora do grupo `docker` | `sudo usermod -aG docker $USER` e entre de novo na sessão |
| Commit passa sem nenhuma verificação | Hooks não instalados | Rode `npm install` na raiz |
| `✖ Commit direto na main bloqueado` | Você está na `main` | `git switch -c feat/minha-tarefa` (as mudanças vão junto) |
| `port is already allocated` no compose | Porta 5432, 7700, 8000 ou 9000 em uso por outro serviço ou projeto | Pare o outro serviço ou mude a porta no `.env` da raiz (`cp .env.example .env`, variáveis `PORTA_*`) |
| Front não acessa a API (CORS) | Origem fora de `CORS_ORIGINS` | Local já libera `http://localhost:3000`; para outra porta, ajuste no `docker-compose.yml` |

---

## Como contribuir

Estamos num hackathon: o objetivo é entregar rápido **sem quebrar a main**. A main precisa estar sempre pronta para a demonstração.

### Regras do grupo

1. **Ninguém commita nem dá push na `main`.** Tudo entra por Pull Request.
2. **PR pequeno e de um assunto só.** Mire em PRs revisáveis em até 15 minutos. Tarefa grande vira vários PRs.
3. **Puxe a main com frequência** (`git pull --rebase origin main`) para evitar conflito no fim do evento.
4. **Combine no grupo quem pega cada etapa** do [plano](docs/PLANEJAMENTO-MVP.md) antes de começar, para ninguém fazer a mesma coisa.
5. **Avise no grupo quando abrir PR.** Revisar PR de colega tem prioridade sobre começar tarefa nova.
6. **CI vermelho na sua branch é problema seu; na main é problema de todos.** Se a main quebrar, a próxima tarefa de quem quebrou é consertar.
7. **Nada de segredo, `.env` ou documento da BDR no repositório.** O repositório é **público**.
8. **Nunca use `--no-verify` nem force push.** Se um hook falhou, corrija a causa.

### Passo a passo

```bash
git switch main && git pull --rebase origin main
git switch -c feat/importar-planilhas          # 1. branch no padrão

# ... código ...

git add <arquivos>
git commit -m "feat(backend): importa planilhas de quantitativos"   # 2. commit no padrão
git push -u origin feat/importar-planilhas      # 3. push da branch
# 4. abra o PR no GitHub e preencha o template
```

Com Claude Code: `/checar-antes-do-pr` roda os checks locais e `/abrir-pr` faz o fluxo inteiro.

### Padrões

**Branch:** `<tipo>/<descricao-em-kebab-case>`, como `feat/busca-similaridade`, `fix/cors-vercel` ou `infra/rds-backup`.

**Commit e título do PR:** [Conventional Commits](https://www.conventionalcommits.org/pt-br/), no formato `tipo(escopo): descrição`.

| Tipo | Quando usar |
|---|---|
| `feat` | Funcionalidade nova |
| `fix` | Correção de bug |
| `docs` | Só documentação |
| `refactor` | Mudança interna sem alterar comportamento |
| `test` | Só testes |
| `perf` | Desempenho |
| `ci` | GitHub Actions, hooks |
| `infra` | Terraform, Docker, deploy |
| `chore` | Dependências, configs, limpeza |

Escopos: `backend`, `frontend`, `infra`, `ci`, `docs`.

**Pull Request:** o [template](.github/pull_request_template.md) abre sozinho. As seções abaixo são obrigatórias, e o CI reprova o PR se alguma estiver vazia:

- **O que foi feito**
- **Causa / motivo**: o problema ou a etapa do plano que motivou a mudança
- **Como foi feito**: a abordagem e as alternativas descartadas
- **Como testar**
- **Impacto e riscos**: escreva "Nenhum" se não houver

### O que é verificado e onde

| Momento | Verificação | Onde está |
|---|---|---|
| `git commit` | Bloqueia commit na `main` | `.husky/pre-commit` |
| `git commit` | Nome da branch no padrão | `.husky/pre-commit` |
| `git commit` | Bloqueia `.env`, `*.pem`, `*.key`, `*.tfstate`, `terraform.tfvars`, `backend.hcl` | `.husky/pre-commit` |
| `git commit` | Lint e formatação dos arquivos alterados: Ruff (Python), ESLint (TS), `terraform fmt` | `*/.lintstagedrc.json` |
| `git commit` | Mensagem em Conventional Commits | `commitlint.config.mjs` |
| `git push` | Bloqueia push para a `main` | `.husky/pre-push` |
| PR | Branch, título e template preenchido | job **Regras do PR** |
| PR | Segredos no histórico (gitleaks) e arquivos `.env` versionados | job **Segurança** |
| PR | Backend: ESLint, tipos, testes de contrato e build da imagem Docker | job **Backend** |
| PR | Indexador e workers Python: lint, tipos, testes e build da imagem | jobs **Indexador**, **Similaridade** e **Processamento** |
| PR | Frontend: ESLint, TypeScript e `next build` | job **Frontend** |
| PR | Infra: `terraform fmt`, `validate`, tflint e shellcheck | job **Infra** |
| Merge | Check **CI ok** verde, aprovações e conversas resolvidas | Rulesets do GitHub |
| Push no GitHub | Secret scanning com push protection | Settings → Security |

Os jobs por componente rodam quando seus arquivos relevantes mudam. O check **CI ok** junta todos os resultados e é o único exigido no merge.

Os hooks locais avisam cedo, mas podem ser contornados. Quem garante as regras é o ruleset do GitHub e o CI.

### Configuração do GitHub (admin, uma vez)

```bash
gh auth login
./scripts/setup-github.sh                 # 1 aprovação por PR
APROVACOES=0 ./scripts/setup-github.sh    # se o time preferir só o CI
```

Abra PRs de trabalho para `develop`. Depois de validar a versão em homologação, abra o
PR de promoção de `develop` para `main` no mesmo repositório. Use merge commit na
promoção para manter o histórico comum entre as branches nas próximas entregas.

O script configura os rulesets de `develop` e `main`, com squash na integração e
merge commit na promoção. Ambos exigem PR com **CI ok** e protegem contra exclusão
e force push. Só o admin faz merge nas duas branches: quem colabora abre PR para a
`develop`. PR para a `main` que não seja a promoção da `develop` aberta pelo dono é
fechado automaticamente (`.github/workflows/bloqueia-pr-main.yml`). O script também desativa a exclusão automática de branches após o merge
e solicita a ativação de secret scanning, push protection e reporte privado.

Se preferir pelo navegador: Settings → Rules → Rulesets, e Settings → Advanced Security.

## Deploy

- **Frontend:** a Vercel publica a cada merge na main, com `Root Directory = frontend` e a variável `NEXT_PUBLIC_API_URL`.
- **Backend (em uso: EC2 `traco-hml-app`):** `AWS_PROFILE=TRACO ./scripts/deploy-ec2.sh`. O script acha o IP pela tag e busca no AWS Secrets Manager a chave SSH (`traco-hml/ec2-ssh-key`) e o `.env` da instância (`traco-hml/ec2-env`); ninguém precisa guardar `.pem` nem `.env` local. Para criar ou trocar esses segredos: `./scripts/segredos-ec2.sh guardar-chave <arquivo.pem>` e `./scripts/segredos-ec2.sh guardar-env <arquivo .env>` (`ver-env` lista só os nomes). Seu IP precisa estar liberado na porta 22 do security group `traco-hml-app`.
- **Backend no ECS** (`./scripts/deploy-backend.sh` e o workflow `deploy-backend.yml`): depende de roles IAM que o usuário de deploy ainda não pode criar. Detalhes na seção 1.8 do [plano](docs/PLANEJAMENTO-MVP.md) e em `infra/RUNBOOK-NEST.md`.
- **NestJS em paralelo:** consulte [Execução local e evidências da migração](docs/api/referencia-migracao-nest.md).

## Limitações e caminho de expansão

O MVP cobre armazéns graneleiros (fundações e estrutura), com PDFs de texto selecionável e planilhas. Limites conhecidos:

| Limitação | Como aparece hoje | Caminho |
|---|---|---|
| PDF digitalizado (sem texto) | Detectado e sinalizado; nenhum campo é extraído | OCR no `processamento` (Fase 7.2) |
| DWG e IFC | Não são lidos; quadros dos desenhos ficam fora do acervo | Leitura dos formatos e dos quadros de desenho (Fase 7.3) |
| Uma tipologia | Campos e sinônimos são os de armazéns graneleiros | Silos, barracões, usinas e instalações industriais com novos campos no mesmo fluxo de importação e revisão (Fase 7.1) |
| Voz no Planejar | O áudio vai ao Amazon Transcribe no ritmo real da fala: 1 minuto gravado leva cerca de 1 minuto para virar texto | Transcrição enquanto a pessoa fala, em vez de depois da gravação |
| `.xlsb` | Valores lidos, mas o formato binário não diz quais células são datas: chegam como número serial | Mapear as colunas de data por modelo de planilha |
| Antes × depois | O painel de métricas (`/painel`) mostra *não medido* até a medição real | Preencher [docs/metricas/baseline.json](docs/metricas/baseline.json) com a medição das etapas 0.6 e 6.3 |

Roteiro da apresentação e texto do slide de limitações: [docs/DEMO.md](docs/DEMO.md).
