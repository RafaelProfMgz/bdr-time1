# CLAUDE.md: backend

API FastAPI + worker de extração. Python 3.12, dependências com `uv`, roda em Docker (local via `docker compose`, produção no ECS Fargate).
Regras gerais e fluxo de Git: `../CLAUDE.md`.

## Layout

- `app/main.py`: cria o app, CORS e registra routers.
- `app/api/`: um módulo por recurso (`health.py`, ...), cada um com `router = APIRouter(...)`.
- `app/core/config.py`: `Settings` (pydantic-settings). Toda configuração vem de variável de ambiente; nunca hardcode.
- `app/db/`: `Base` (com naming convention) e sessão; use a dependência `get_db`.
- `app/models/`: SQLAlchemy 2 (`Mapped`, `mapped_column`). Registre novos modelos em `app/models/__init__.py`.
- `app/services/`: regras de negócio e integrações (`aws.py` para S3/SQS).
- `app/worker.py`: consome SQS; novo tipo de job = nova função em `HANDLERS`.
- `migrations/`: Alembic. Toda mudança de modelo exige migração.

## Comandos

```bash
uv sync                               # instala dependências (inclui dev)
uv run pytest -q                      # testes
uv run ruff check --fix . && uv run ruff format .
uv run alembic revision --autogenerate -m "descricao"   # com Postgres no ar (docker compose up postgres)
uv run alembic upgrade head
uv add <pacote>                       # nunca editar uv.lock na mão
```

## Convenções

- Nomes de domínio em português (`obra`, `documento`, `tipologia`), código técnico em inglês quando é padrão da lib.
- Ruff com `line-length = 100`; o CI roda `ruff check` e `ruff format --check`.
- Testes em `tests/`, sem depender de AWS real: mocke clientes de `app/services/aws.py`.
- Busca/similaridade com scikit-learn (seção 1.5 do plano): `nan_euclidean_distances`, **sem imputer**.
- Logs em JSON via `logging`; nunca logar senha, token ou conteúdo de documento.
- Dependência nova pesada (ex.: OCR, LLM) precisa de justificativa no PR.
