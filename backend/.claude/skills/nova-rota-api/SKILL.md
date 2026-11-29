---
name: nova-rota-api
description: Cria um endpoint novo no FastAPI do backend BDR (router, schemas Pydantic, serviço e testes) seguindo o padrão do projeto. Use ao adicionar ou alterar rotas da API.
---

# Nova rota da API

## 1. Onde fica cada parte

| Parte | Arquivo |
|---|---|
| Router | `app/api/<recurso>.py`, com `router = APIRouter(prefix="/<recurso>", tags=["<recurso>"])` |
| Schemas de entrada/saída | `app/schemas/<recurso>.py` (crie a pasta se não existir) |
| Regra de negócio | `app/services/<recurso>.py` |
| Registro | `app.include_router(<recurso>.router)` em `app/main.py` |
| Testes | `tests/test_<recurso>.py` |

## 2. Regras

- Rotas finas: validação via Pydantic, lógica no serviço, banco via `Depends(get_db)`.
- Schemas separados de modelos SQLAlchemy; nunca retorne o modelo direto.
- Use `Annotated[..., Depends(...)]` (padrão de `app/api/health.py`).
- Erros esperados viram `HTTPException` com status correto (404, 409, 422); não vaze stack trace.
- Rota protegida usa `Depends(exigir_permissao("<recurso>:<acao>"))` de `app/api/deps.py` (dá usuário, empresa ativa e RLS).
  Só `/health*` é pública; o `tests/test_openapi.py` falha se uma rota ficar sem permissão.
- Campos restritos (cliente, preços) só para perfis autorizados (etapa 1.7 do plano).
- Valores extraídos sempre com origem (obra, arquivo, página/linha). Ausência = `None`, nunca estimativa.
- Upload/download de documento: a API gera URL assinada (`app/services/aws.py`), nunca trafega o arquivo pela rota.
- Trabalho pesado (extração, reindexação) vai para a fila SQS, tratado em `app/worker.py`.

## 3. Testes mínimos

- Caminho feliz com o formato exato da resposta.
- Entrada inválida → 422.
- Recurso inexistente → 404 (quando aplicável).
- Permissão negada → 403 (quando aplicável).

Mocke S3/SQS/Meilisearch; não chame AWS real. Para banco, use fixture com Postgres do `docker compose` ou sobrescreva `get_db`.

## 4. Finalizar

```bash
uv run ruff check --fix . && uv run ruff format .
uv run python -m app.scripts.exportar_openapi   # regenera docs/api/openapi.json (contrato do front)
uv run pytest -q
```

Faça commit do `docs/api/openapi.json` junto: o teste de OpenAPI falha no CI se ele estiver desatualizado.

Se a rota exige tabela nova ou alterada, use também a skill `nova-migracao`.
