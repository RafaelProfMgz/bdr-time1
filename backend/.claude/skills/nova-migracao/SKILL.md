---
name: nova-migracao
description: Cria ou altera modelos SQLAlchemy do backend BDR e gera a migração Alembic correspondente, revisada e reversível. Use sempre que mudar tabelas, colunas, índices ou enums.
---

# Nova migração

## 1. Modelo

- Arquivo em `app/models/<entidade>.py`, herdando `TimestampMixin, Base` de `app/db/base.py`.
- Tipagem SQLAlchemy 2: `Mapped[...]` + `mapped_column(...)`. Opcional = `Mapped[X | None]`.
- Exporte em `app/models/__init__.py` (senão o Alembic não enxerga).
- Campos de valor extraído precisam de colunas de origem (documento, página/aba/linha, trecho) e de `status` de revisão.

## 2. Gerar

```bash
docker compose up -d postgres
cd backend
uv run alembic upgrade head
uv run alembic revision --autogenerate -m "<descricao_curta>"
```

Sem Docker: escreva a migração à mão em `migrations/versions/`, seguindo `20251127_0001_inicial.py`.

## 3. Revisar o arquivo gerado (obrigatório)

- Autogenerate não detecta renomeação: troque `drop` + `add` por `op.alter_column(..., new_column_name=...)`.
- Enum novo: confirme `CREATE TYPE` no upgrade e `DROP TYPE` no downgrade.
- Coluna `NOT NULL` em tabela com dados: adicione com `server_default` ou em duas etapas.
- `downgrade()` deve desfazer exatamente o `upgrade()`.
- Migração deve ser compatível com a versão anterior do código: o deploy roda a migração com a API antiga ainda no ar.

## 4. Validar

```bash
uv run alembic upgrade head
uv run alembic downgrade -1
uv run alembic upgrade head
uv run alembic upgrade head --sql | tail -30   # conferir o SQL
uv run pytest -q
```

No PR, cite a migração em **Impacto e riscos** e marque o item de migração no checklist.
