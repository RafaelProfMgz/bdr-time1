"""A documentação OpenAPI/Swagger é válida, completa e está em dia com o arquivo do front.

Roda sem banco (vale no CI).
"""

import json

from fastapi.testclient import TestClient
from openapi_spec_validator import validate

from app.main import app, create_app
from app.scripts.exportar_openapi import DESTINO, gerar_json

PUBLICAS = {"/health", "/health/ready"}


def _esquema() -> dict:
    return create_app().openapi()


def _operacoes():
    for caminho, ops in _esquema()["paths"].items():
        for metodo, op in ops.items():
            yield caminho, metodo, op


def test_openapi_e_valido_pela_especificacao():
    validate(_esquema())


def test_swagger_e_redoc_estao_no_ar():
    c = TestClient(app)
    assert c.get("/docs").status_code == 200
    assert c.get("/redoc").status_code == 200
    assert c.get("/openapi.json").json()["info"]["title"] == "Traço API"


def test_token_do_firebase_e_o_esquema_de_seguranca():
    esquema = _esquema()["components"]["securitySchemes"]
    assert list(esquema) == ["FirebaseIdToken"]
    assert esquema["FirebaseIdToken"]["scheme"] == "bearer"
    assert esquema["FirebaseIdToken"]["bearerFormat"] == "JWT"


def test_rotas_publicas_e_protegidas():
    for caminho, metodo, op in _operacoes():
        if caminho in PUBLICAS:
            assert op["security"] == [], caminho
        else:
            assert op["security"] == [{"FirebaseIdToken": []}], (metodo, caminho)
            assert {"401", "503"} <= set(op["responses"]), (metodo, caminho)
            assert op["description"].startswith("**Permissão:**"), (metodo, caminho)


def test_rota_com_empresa_ativa_documenta_permissao_header_e_erros():
    op = _esquema()["paths"]["/membros"]["get"]
    assert op["x-permissao"] == "membro:gerenciar"
    assert {"400", "403"} <= set(op["responses"])
    [header] = [p for p in op["parameters"] if p["in"] == "header"]
    assert header["name"] == "x-empresa-id" and header["description"]


def test_rotas_sem_empresa_nao_pedem_header():
    for caminho in ("/auth/me", "/empresas"):
        for op in _esquema()["paths"][caminho].values():
            assert "x-permissao" not in op
            assert not [p for p in op.get("parameters", []) if p["in"] == "header"]


def test_erros_usam_o_schema_erro():
    for caminho, metodo, op in _operacoes():
        for codigo, resp in op["responses"].items():
            if codigo in {"400", "401", "403", "404", "409", "503"}:
                schema = resp["content"]["application/json"]["schema"]
                assert schema == {"$ref": "#/components/schemas/Erro"}, (metodo, caminho, codigo)


def test_corpo_de_criar_empresa_tem_exemplo():
    assert _esquema()["components"]["schemas"]["EmpresaIn"].get("examples")


def test_tags_descritas():
    nomes = {t["name"] for t in _esquema()["tags"]}
    usadas = {t for _, _, op in _operacoes() for t in op.get("tags", [])}
    assert usadas <= nomes


def test_arquivo_do_front_esta_atualizado():
    atual = DESTINO.read_text(encoding="utf-8") if DESTINO.exists() else ""
    assert atual == gerar_json(), (
        "docs/api/openapi.json desatualizado: rode "
        "`uv run python -m app.scripts.exportar_openapi` em backend/ e faça commit"
    )
    json.loads(atual)
