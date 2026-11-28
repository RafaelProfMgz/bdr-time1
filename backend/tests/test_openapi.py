"""A documentação OpenAPI/Swagger é válida, completa e está em dia com o arquivo do front."""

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
    assert esquema == {
        "FirebaseIdToken": {
            "type": "http",
            "scheme": "bearer",
            "bearerFormat": "JWT",
            "description": esquema["FirebaseIdToken"]["description"],
        }
    }


def test_rotas_publicas_e_protegidas():
    for caminho, metodo, op in _operacoes():
        if caminho in PUBLICAS:
            assert op["security"] == [], caminho
        else:
            assert op["security"] == [{"FirebaseIdToken": []}], (metodo, caminho)
            assert {"401", "503"} <= set(op["responses"]), (metodo, caminho)
            assert op["description"].startswith("**Permissão:**"), (metodo, caminho)


def test_toda_rota_com_empresa_documenta_permissao_e_header():
    for caminho, metodo, op in _operacoes():
        if caminho.startswith(("/materiais", "/orcamentos", "/empresas/")):
            assert op.get("x-permissao"), (metodo, caminho)
            assert {"400", "403"} <= set(op["responses"]), (metodo, caminho)
            headers = [p for p in op.get("parameters", []) if p["in"] == "header"]
            assert [h["name"] for h in headers] == ["x-empresa-id"], (metodo, caminho)
            assert headers[0]["description"], (metodo, caminho)


def test_permissoes_documentadas_batem_com_as_rotas():
    perm = {(m.upper(), c): op.get("x-permissao") for c, m, op in _operacoes()}
    assert perm[("GET", "/materiais")] == "projeto:ver"
    assert perm[("POST", "/materiais")] == "projeto:importar"
    assert perm[("GET", "/orcamentos")] == "orcamento:ver"
    assert perm[("DELETE", "/orcamentos/{orcamento_id}/itens/{item_id}")] == "orcamento:criar"
    assert perm[("POST", "/empresas/{empresa_id}/membros")] == "membro:gerenciar"
    assert perm[("POST", "/auth/login")] is None


def test_erros_usam_o_schema_erro():
    for caminho, metodo, op in _operacoes():
        for codigo, resp in op["responses"].items():
            if codigo in {"400", "401", "403", "404", "409", "503"}:
                schema = resp["content"]["application/json"]["schema"]
                assert schema == {"$ref": "#/components/schemas/Erro"}, (metodo, caminho, codigo)


def test_404_so_em_rotas_com_id_de_recurso():
    for caminho, metodo, op in _operacoes():
        tem_id = any(p in caminho for p in ("{material_id}", "{orcamento_id}", "{membro_id}"))
        assert ("404" in op["responses"]) == tem_id, (metodo, caminho)


def test_conflitos_documentados():
    ops = {(m.upper(), c): op for c, m, op in _operacoes()}
    for chave in [
        ("POST", "/materiais"),
        ("POST", "/orcamentos/{orcamento_id}/itens"),
        ("POST", "/empresas"),
        ("POST", "/empresas/{empresa_id}/membros"),
    ]:
        assert "409" in ops[chave]["responses"], chave


def test_corpos_de_requisicao_tem_exemplo():
    schemas = _esquema()["components"]["schemas"]
    for nome in ["MaterialCriar", "OrcamentoCriar", "ItemCriar", "EmpresaCriar", "MembroCriar"]:
        assert schemas[nome].get("examples"), nome


def test_arquivo_do_front_esta_atualizado():
    atual = DESTINO.read_text(encoding="utf-8") if DESTINO.exists() else ""
    assert atual == gerar_json(), (
        "docs/api/openapi.json desatualizado: rode "
        "`uv run python -m app.scripts.exportar_openapi` em backend/ e faça commit"
    )
    json.loads(atual)
