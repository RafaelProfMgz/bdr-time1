# Documentação da API (OpenAPI / Swagger)

O backend (FastAPI) gera a documentação sozinho a partir do código. Com a API rodando
(`docker compose up` ou `uv run uvicorn app.main:app --reload` em `backend/`):

| Endereço | O que é |
|---|---|
| http://localhost:8000/docs | **Swagger UI**: documentação interativa, com "Try it out" |
| http://localhost:8000/redoc | **ReDoc**: a mesma documentação em formato de leitura |
| http://localhost:8000/openapi.json | O contrato OpenAPI 3.1 em JSON |

## Como testar uma rota no Swagger

1. Faça login no front (Firebase) e copie o ID token (`await auth.currentUser.getIdToken()` no console).
2. Em `/docs`, clique em **Authorize** e cole só o token (sem `Bearer`). Ele fica salvo ao recarregar.
3. Chame `POST /auth/login` para ver suas empresas. Nas rotas de dados, preencha `x-empresa-id`
   com o id da empresa (opcional se você estiver em uma só).
4. Use **Try it out** → **Execute**. Os corpos já vêm com exemplos.

Cada rota mostra a **permissão** exigida (também na extensão `x-permissao`) e os erros possíveis
(400, 401, 403, 404, 409, 422, 503), todos no formato `{"detail": "..."}`.

## Contrato para o front: `openapi.json`

`docs/api/openapi.json` é a cópia versionada do contrato. O front pode gerar os tipos TypeScript
a partir dele, sem precisar da API no ar:

```bash
cd frontend
npx openapi-typescript ../docs/api/openapi.json -o src/lib/api/schema.d.ts
```

Ao mudar uma rota ou schema no backend, regenere o arquivo e faça commit junto:

```bash
cd backend
uv run python -m app.scripts.exportar_openapi
```

O teste `tests/test_openapi.py` falha no CI se o arquivo estiver desatualizado, se o contrato
deixar de ser válido pela especificação OpenAPI ou se alguma rota protegida ficar sem permissão
ou sem os erros documentados.

## Onde fica o código

- `backend/app/core/openapi.py`: descrição geral, tags, opções do Swagger UI e a pós-geração que
  documenta automaticamente permissão, erros e o header `X-Empresa-Id` de cada rota.
- `backend/app/core/auth.py`: esquema de segurança `FirebaseIdToken` (botão **Authorize**).
- Exemplos dos corpos: `model_config` dos schemas em `backend/app/schemas/`.
