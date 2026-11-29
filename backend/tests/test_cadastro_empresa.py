"""Cadastro da empresa em etapas: endereço da sede e aceite dos termos de uso."""

from sqlalchemy import text

from app.services.empresa_service import TERMOS_VERSAO
from tests.test_auth_api import client, novo_usuario, tokens  # noqa: F401

ENDERECO = {
    "cep": "78455000",
    "logradouro": "Avenida das Indústrias",
    "numero": "100",
    "complemento": "  ",
    "bairro": "Distrito Industrial",
    "cidade": "Lucas do Rio Verde",
    "uf": "MT",
}


def test_grava_endereco_e_aceite_dos_termos(client, tokens, banco):  # noqa: F811
    headers, uid = novo_usuario(tokens)
    resp = client.post(
        "/empresas",
        json={"nome": "Construtora", "endereco": ENDERECO, "termos_versao": TERMOS_VERSAO},
        headers=headers,
    )
    assert resp.status_code == 201, resp.text
    dono, _ = banco
    with dono.connect() as c:
        linha = c.execute(
            text(
                "SELECT e.cep, e.cidade, e.uf, e.complemento, e.termos_versao, "
                "e.termos_aceitos_em IS NOT NULL, u.firebase_uid "
                "FROM empresa e JOIN usuario u ON u.id = e.termos_aceitos_por WHERE e.id = :id"
            ),
            {"id": resp.json()["id"]},
        ).one()
    # Complemento em branco vira nulo: ausência explícita, não texto vazio.
    assert tuple(linha) == ("78455000", "Lucas do Rio Verde", "MT", None, TERMOS_VERSAO, True, uid)


def test_endereco_e_termos_sao_opcionais_na_api(client, tokens):  # noqa: F811
    headers, _ = novo_usuario(tokens)
    assert (
        client.post("/empresas", json={"nome": "Sem endereço"}, headers=headers).status_code == 201
    )


def test_recusa_termos_desatualizados_e_endereco_invalido(client, tokens):  # noqa: F811
    headers, _ = novo_usuario(tokens)
    resp = client.post(
        "/empresas", json={"nome": "Construtora", "termos_versao": "2020-01-01"}, headers=headers
    )
    assert resp.status_code == 400
    assert "termos" in resp.json()["detail"]

    for campo, valor in (("uf", "XX"), ("cep", "7845-000"), ("numero", "")):
        resp = client.post(
            "/empresas",
            json={"nome": "Construtora", "endereco": {**ENDERECO, campo: valor}},
            headers=headers,
        )
        assert resp.status_code == 422, (campo, resp.text)


def test_empresa_ativa_devolve_dados_cadastrais(client, tokens):  # noqa: F811
    headers, _ = novo_usuario(tokens)
    resp = client.post(
        "/empresas",
        json={"nome": "Construtora", "cnpj": "11222333000181", "endereco": ENDERECO},
        headers=headers,
    )
    assert resp.status_code == 201, resp.text
    dados = client.get("/empresas/ativa", headers=headers).json()
    assert dados["nome"] == "Construtora" and dados["cnpj"] == "11222333000181"
    assert (dados["cidade"], dados["uf"], dados["complemento"]) == (
        "Lucas do Rio Verde",
        "MT",
        None,
    )
    assert dados["grupo"] == "admin" and dados["plano"]

    sem_empresa, _ = novo_usuario(tokens)
    assert client.get("/empresas/ativa", headers=sem_empresa).status_code == 403
