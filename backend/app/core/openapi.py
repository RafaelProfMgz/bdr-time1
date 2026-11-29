"""Documentação OpenAPI/Swagger da API.

A permissão exigida e os erros de cada rota são deduzidos das dependências
(`exigir_permissao`, token, `X-Empresa-Id`, parâmetros de caminho). Assim uma rota nova
já aparece documentada, sem depender de alguém lembrar de escrever.
"""

import re
from typing import Any

from fastapi import FastAPI
from fastapi.dependencies.models import Dependant
from fastapi.openapi.utils import get_openapi
from fastapi.routing import APIRoute

try:  # FastAPI 0.16x: rotas incluídas ficam dentro de _IncludedRouter
    from fastapi.openapi.utils import _get_api_route_for_openapi
    from fastapi.routing import iter_route_contexts
except ImportError:  # pragma: no cover - versões antigas
    iter_route_contexts = None

from app.schemas.comum import Erro

DESCRICAO = """
API do **Traço**: biblioteca de referências técnicas de obras para agilizar novos orçamentos.

## Autenticação

O login é feito **no front, pelo Firebase**; a API nunca recebe senha. As rotas protegidas exigem
o ID token do Firebase no header `Authorization: Bearer ...`.

## Empresa ativa (multiempresa)

Os dados pertencem a uma empresa. Informe qual no header **`X-Empresa-Id`** (UUID). Ele é
opcional quando o usuário pertence a uma única empresa. A API sempre confere o vínculo do usuário
com a empresa; a empresa **nunca** vem do corpo da requisição.

## Permissões

Cada rota exige uma permissão no formato `recurso:acao` (veja o campo **Permissão** na descrição
e a extensão `x-permissao`). Grupos padrão:

| Permissão | admin | comercial | engenheiro |
|---|:-:|:-:|:-:|
| `empresa:editar`, `membro:gerenciar`, `log:ver` | ✓ | | |
| `projeto:ver`, `projeto:exportar`, `orcamento:ver`, `obra:ver`, `insumo:ver` | ✓ | ✓ | ✓ |
| `projeto:importar`, `insumo:gerenciar`, `obra:gerenciar`, `estoque:movimentar` | ✓ | | ✓ |
| `orcamento:criar`, `orcamento:exportar`, `preco:ver`, `cliente:gerenciar` | ✓ | ✓ | |

(Matriz completa na migração `0003_seed_acesso`.)

Custos e preços só aparecem para quem tem `preco:ver`; para os demais vêm `null`.

## Erros

Todos no formato `{"detail": "mensagem"}`, exceto o 422 (lista de campos inválidos).

| Código | Quando |
|---|---|
| 400 | `X-Empresa-Id` inválido ou ausente quando o usuário tem várias empresas |
| 401 | Token ausente, inválido, expirado ou revogado |
| 403 | Sem vínculo com a empresa ou sem a permissão |
| 404 | Não existe **ou** pertence a outra empresa (não revela qual) |
| 409 | Conflito com uma regra de negócio |
| 422 | Corpo ou parâmetros inválidos |
| 503 | Autenticação não configurada no servidor |

Valores ausentes ficam `null` ("não identificado"); a API nunca preenche com valor presumido.
""".strip()

TAGS = [
    {"name": "health", "description": "Saúde da API. Sem autenticação."},
    {
        "name": "auth",
        "description": "Sessão do usuário. O login acontece no Firebase; aqui a API valida o token "
        "e devolve empresas e permissões.",
    },
    {"name": "empresas", "description": "Onboarding da empresa e membros da empresa ativa."},
    {
        "name": "Busca",
        "description": "Busca de itens revisados das planilhas no Meilisearch, com a origem.",
    },
    {
        "name": "Acervo",
        "description": "Obras, referências, orçamentos e propostas do painel da empresa ativa.",
    },
    {
        "name": "Histórico",
        "description": (
            "Armazéns graneleiros, indicadores, custos por centro de custo e quantitativos das"
            " obras; fornecedores, tabela de preços e arquivos vinculados (envio direto ao S3"
            " por URL assinada). Preço só com `preco:ver`."
        ),
    },
    {
        "name": "Pedido",
        "description": "Leitura do arquivo do pedido (PDF, XLSX, CSV, TXT, MD) e transcrição do "
        "áudio, feitas no próprio backend. Nada é guardado.",
    },
    {
        "name": "Planejamento",
        "description": "Obras semelhantes ao pedido, ranqueadas com scikit-learn só sobre os "
        "campos revisados. Campo ausente nunca vira valor estimado.",
    },
]

SWAGGER_UI = {
    "displayRequestDuration": True,
    "docExpansion": "none",
    "filter": True,
    "tryItOutEnabled": True,
}

_DESC_ERRO = {
    "400": "`X-Empresa-Id` ausente quando o usuário tem várias empresas",
    "401": "Token ausente, inválido, expirado ou revogado",
    "403": "Sem vínculo com a empresa ou sem a permissão exigida",
    "404": "Não encontrado (ou pertence a outra empresa)",
    "409": "Conflito com uma regra de negócio",
    "503": "Autenticação não configurada no servidor",
}


def conflito(motivo: str) -> dict[int | str, dict[str, Any]]:
    """`responses=` para rotas que podem responder 409, com o motivo específico."""
    return {409: {"description": f"Conflito: {motivo}", "model": Erro}}


def _dependencias(d: Dependant):
    for sub in d.dependencies:
        yield sub
        yield from _dependencias(sub)


def _analisar(rota: Any) -> dict[str, Any]:
    deps = list(_dependencias(rota.dependant))
    permissao = next(
        (getattr(x.call, "permissao", None) for x in deps if getattr(x.call, "permissao", None)),
        None,
    )
    nomes = {getattr(x.call, "__name__", "") for x in deps}
    return {
        "permissao": permissao,
        "autenticada": "usuario_logado" in nomes,
        "empresa": "empresa_ativa" in nomes,
        "com_id": bool(re.findall(r"{(\w+)}", rota.path_format)),
    }


def _rotas(app: FastAPI) -> list[Any]:
    """Mesmas rotas, com caminho completo, que o FastAPI usa para gerar o OpenAPI.

    No FastAPI 0.16x vêm como `RouteContext` (com path_format, methods e dependant),
    não como instâncias de APIRoute.
    """
    if iter_route_contexts is None:
        return [r for r in app.routes if isinstance(r, APIRoute)]
    rotas = (_get_api_route_for_openapi(c) for c in iter_route_contexts(app.routes))
    return [r for r in rotas if r is not None]


def _ref_erro() -> dict[str, Any]:
    return {"application/json": {"schema": {"$ref": "#/components/schemas/Erro"}}}


def gerar(app: FastAPI) -> dict[str, Any]:
    if app.openapi_schema:
        return app.openapi_schema
    esquema = get_openapi(
        title=app.title,
        version=app.version,
        description=app.description,
        routes=app.routes,
        tags=TAGS,
    )
    esquema["components"]["schemas"]["Erro"] = Erro.model_json_schema()

    for rota in _rotas(app):
        info = _analisar(rota)
        for metodo in rota.methods:
            op = esquema["paths"][rota.path_format].get(metodo.lower())
            if op is None:
                continue
            codigos: list[str] = []
            if info["autenticada"]:
                codigos += ["401", "503"]
            if info["empresa"]:
                codigos += ["400", "403"]
            if info["com_id"]:
                codigos.append("404")
            for c in codigos:
                op["responses"].setdefault(
                    c, {"description": _DESC_ERRO[c], "content": _ref_erro()}
                )
            for c, r in op["responses"].items():
                if c in _DESC_ERRO and "content" not in r:
                    r["content"] = _ref_erro()
            if info["permissao"]:
                op["x-permissao"] = info["permissao"]
                prefixo = f"**Permissão:** `{info['permissao']}`"
                op["description"] = f"{prefixo}\n\n{op.get('description', '')}".strip()
            elif info["autenticada"]:
                prefixo = "**Permissão:** qualquer usuário autenticado"
                op["description"] = f"{prefixo}\n\n{op.get('description', '')}".strip()
            else:
                op["security"] = []  # rota pública (health)
    app.openapi_schema = esquema
    return esquema


def configurar(app: FastAPI) -> None:
    app.openapi = lambda: gerar(app)  # type: ignore[method-assign]
