# Traço

> *O histórico da obra a serviço do próximo orçamento.*

Biblioteca pesquisável de referências técnicas de obras anteriores da BDR. O orçamentista informa o que sabe do pedido e encontra obras semelhantes, com quantitativos e o link para o documento de origem. Projeto do HackaLucas, desafio "Orçamentos Inteligentes".

**Por que "Traço":** na obra, *traço* é a proporção do concreto (1 : 2 : 3 de cimento, areia e brita), a receita que se reaproveita de uma obra para outra. Também é o rastro que um valor deixa até a sua origem. O produto faz as duas coisas: reaproveita o que já foi executado e mostra de onde cada número veio. O logotipo usa três barras na proporção 1 : 2 : 3.

- Desafio: [docs/HackaLucas-BDR.md](docs/HackaLucas-BDR.md)
- Plano do MVP (fases e etapas): [docs/PLANEJAMENTO-MVP.md](docs/PLANEJAMENTO-MVP.md)

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `backend/` | API FastAPI + worker de extração (Python 3.12, `uv`, Docker) |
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
| Node.js + npm | 22 (ver `.nvmrc`) | Hooks do Git (Husky) e frontend | Todos |
| Docker + Docker Compose | Docker 24+, Compose v2 | Subir banco, S3, fila, API e worker localmente | Todos |
| uv | mais recente | Python 3.12, dependências, lint e testes do backend | Quem mexe em `backend/` |
| Terraform | 1.10+ (CI usa 1.17.2) | Infra da AWS e `terraform fmt` no commit | Quem mexe em `infra/` |
| AWS CLI | v2 | Deploy do backend | Quem faz deploy |
| GitHub CLI (`gh`) | 2.x | Abrir PR pelo terminal e configurar o repositório | Opcional; obrigatório para o admin |
| shellcheck, tflint, gitleaks | mais recentes | Rodar localmente os mesmos checks do CI | Opcional |

O hook de commit só exige a ferramenta das pastas que você alterou. Quem mexe só em `frontend/` precisa de Git, Node e Docker.

**Windows:** use o **WSL2** com Ubuntu (`wsl --install` no PowerShell como administrador) e siga os comandos de Linux dentro dele. Instale o Docker Desktop com a integração WSL ligada. Clone o repositório dentro do WSL (`~/`), e não em `/mnt/c/`.

### 2. Como instalar

Comandos para Linux Debian/Ubuntu (inclui WSL) e para macOS com [Homebrew](https://brew.sh).

**Git**

```bash
sudo apt update && sudo apt install -y git unzip curl   # Linux
xcode-select --install                                  # macOS
```

**Node.js 22** (via nvm, sem `sudo`)

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.41.0/install.sh | bash
# feche e abra o terminal
nvm install 22 && nvm alias default 22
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

**uv** (backend)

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
uv --version            # backend
terraform version       # infra
aws --version           # deploy
```

### 4. Preparar o projeto

```bash
git clone git@github.com:RafaelProfMgz/traco-time.git && cd traco-time

npm install                          # raiz: instala os hooks do Git (Husky). Obrigatório.
(cd frontend && npm ci)              # dependências do front
(cd backend && uv sync)              # dependências do back (inclui ruff e pytest)
```

### 5. Rodar localmente

```bash
docker compose up --build            # Postgres, MinIO (S3), ElasticMQ (SQS), migração, API e worker
```

| Serviço | Endereço |
|---|---|
| API (Swagger) | http://localhost:8000/docs |
| Health | http://localhost:8000/health e `/health/ready` (com banco) |
| MinIO (console S3) | http://localhost:9001, usuário `minio_local` / `minio_local_secret` |
| Postgres | `localhost:5432`, banco/usuário `traco`, senha `traco_local` |

Essas credenciais valem só para o ambiente local.

Em outro terminal:

```bash
cd frontend && npm run dev           # http://localhost:3000
```

Para rodar a API fora do Docker com hot reload, mantendo o resto no compose:

```bash
docker compose up -d postgres minio minio-init elasticmq
cd backend && cp .env.example .env
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

#### Busca com Meilisearch

O serviço `meilisearch` do Compose usa uma imagem versionada, modo de produção e volume
persistente. A porta `7700` fica acessível no host pelo loopback. A integração cobre a busca
textual nos itens de planilha prevista na etapa 4.4 do MVP.

1. Gere uma chave mestra com `openssl rand -hex 32` e salve como `MEILI_MASTER_KEY` no `.env`
   da raiz. Carregue o mesmo valor no terminal usado para criar as chaves abaixo.
2. Inicie o serviço com `docker compose --profile busca up -d meilisearch`.
3. Gere duas chaves limitadas ao índice `traco_itens` e salve-as como `MEILI_SEARCH_KEY` e
   `MEILI_INDEX_KEY` no `.env` da raiz. Se configurar outro `MEILI_INDEX`, ajuste o nome nos
   dois pedidos.

```bash
# MEILI_SEARCH_KEY
curl -fsS http://127.0.0.1:7700/keys \
  -H "Authorization: Bearer $MEILI_MASTER_KEY" -H 'Content-Type: application/json' \
  -d '{"actions":["search"],"indexes":["traco_itens"],"expiresAt":null}'

# MEILI_INDEX_KEY
curl -fsS http://127.0.0.1:7700/keys \
  -H "Authorization: Bearer $MEILI_MASTER_KEY" -H 'Content-Type: application/json' \
  -d '{"actions":["indexes.get","indexes.create","settings.get","settings.update","tasks.get","documents.add","documents.delete"],"indexes":["traco_itens"],"expiresAt":null}'
```

O campo `key` de cada resposta contém a chave correspondente. Com as duas no `.env`, rode
`docker compose --profile busca up --build`. O indexador cria o índice, carrega os itens de
planilha existentes e consome a fila gravada junto com as alterações no Postgres. Use o Swagger
da API para chamar `GET /busca/itens?q=concreto`, com ID token do Firebase e `X-Empresa-Id`
quando houver mais de uma empresa. A busca exige `projeto:ver`, aceita `obra_id`, `limite` e
`offset`, e retorna a referência de arquivo, revisão, aba e linha. Se uma página vier vazia
com `proximo_offset`, use esse valor para avançar. Isso pode ocorrer enquanto o Meilisearch
processa remoções que a API já conferiu no Postgres.

Em outro host Docker, rode o serviço com a mesma imagem, chave mestra e volume persistente.
Se a API e o indexador estiverem em outra máquina, disponibilize o Meilisearch em rede privada
com HTTPS e configure `MEILI_URL` nessa rede. Passe `MEILI_SEARCH_KEY` à API e `MEILI_INDEX_KEY`
ao indexador (`python -m app.indexador_busca`). O indexador usa as variáveis `DB_*` do usuário
dono para ler entre empresas e consumir a fila interna. Mantenha esse processo em um ambiente
com acesso privado ao Postgres. Se o volume precisar ser recriado, reinicie o indexador para
reconstruir o índice a partir do Postgres. [Documentação do Meilisearch com Docker](https://www.meilisearch.com/docs/resources/self_hosting/getting_started/docker)

### 6. Comandos do dia a dia

| Onde | Comando | O quê |
|---|---|---|
| `backend/` | `uv run pytest -q` | Testes |
| `backend/` | `uv run ruff check --fix . && uv run ruff format .` | Lint e formatação |
| `backend/` | `uv add <pacote>` | Nova dependência (nunca editar `uv.lock` à mão) |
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
| `port is already allocated` no compose | Porta 5432, 8000 ou 9000 em uso | Pare o serviço local (ex.: Postgres instalado) ou mude a porta no `docker-compose.yml` |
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
| PR | Backend: Ruff, formatação e pytest; build e hadolint da imagem Docker | jobs **Backend** |
| PR | Frontend: ESLint, TypeScript e `next build` | job **Frontend** |
| PR | Infra: `terraform fmt`, `validate`, tflint e shellcheck | job **Infra** |
| Merge | Check **CI ok** verde, 1 aprovação, conversas resolvidas, só squash | Ruleset do GitHub |
| Push no GitHub | Secret scanning com push protection | Settings → Security |

Os jobs de backend, frontend e infra só rodam quando a pasta correspondente mudou. O check **CI ok** junta todos os resultados e é o único exigido no merge.

Os hooks locais avisam cedo, mas podem ser contornados. Quem garante as regras é o ruleset do GitHub e o CI.

### Configuração do GitHub (admin, uma vez)

```bash
gh auth login
./scripts/setup-github.sh                 # 1 aprovação por PR
APROVACOES=0 ./scripts/setup-github.sh    # se o time preferir só o CI
```

O script:
- cria o ruleset `proteger-main`, que exige PR com o check **CI ok** e bloqueia push direto, force push e exclusão da branch;
- ativa o **secret scanning** e o **push protection** em Settings → Security;
- deixa o merge só por squash e apaga a branch depois do merge.

Se preferir pelo navegador: Settings → Rules → Rulesets, e Settings → Advanced Security.

## Deploy

- **Frontend:** a Vercel publica a cada merge na main, com `Root Directory = frontend` e a variável `NEXT_PUBLIC_API_URL`.
- **Backend:** `AWS_PROFILE=traco-hml ./scripts/deploy-backend.sh`. Detalhes na seção 1.8 do [plano](docs/PLANEJAMENTO-MVP.md).
