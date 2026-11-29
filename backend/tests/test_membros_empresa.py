"""Provisão de membros e limites de plano usando o papel real da API no Postgres."""

from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

import pytest
from sqlalchemy import text

from app.services import firebase
from tests.test_auth_api import client, criar_empresa, novo_usuario, tokens  # noqa: F401


@pytest.fixture
def contas(monkeypatch):
    registros = {}

    def obter(email, *, app):
        if email not in registros:
            raise firebase.auth.UserNotFoundError("Conta de teste não encontrada")
        return registros[email]

    def criar(*, email, uid, display_name, app):
        conta = SimpleNamespace(
            uid=uid, email=email, display_name=display_name, disabled=False, email_verified=False
        )
        registros[email] = conta
        return conta

    monkeypatch.setattr(firebase, "_app", object)
    monkeypatch.setattr(firebase.auth, "get_user_by_email", obter)
    monkeypatch.setattr(firebase.auth, "create_user", criar)
    return registros


def test_adiciona_usuario_e_limita_as_vagas_sob_concorrencia(client, tokens, contas, banco):  # noqa: F811
    admin, _ = novo_usuario(tokens)
    empresa = criar_empresa(client, admin)
    emails = [f"membro-{empresa[:8]}-{i}@example.com" for i in range(3)]

    def adicionar(email):
        return client.post(
            "/membros",
            json={"email": email, "nome": "Pessoa Teste", "grupo": "comercial"},
            headers=admin,
        )

    with ThreadPoolExecutor(max_workers=3) as executor:
        respostas = list(executor.map(adicionar, emails))
    assert sorted(r.status_code for r in respostas) == [201, 201, 409]
    assert len(contas) == 2
    lista = client.get("/membros", headers=admin).json()
    assert len(lista) == 3 and all(membro["ativo"] for membro in lista)
    dados = client.get("/empresas/ativa", headers=admin).json()
    assert dados["max_usuarios"] == 3 and dados["pode_gerenciar_membros"]

    conta = next(iter(contas.values()))
    acesso_membro, _ = novo_usuario(tokens, email=conta.email)
    token = acesso_membro["Authorization"].split()[1]
    tokens[token]["uid"] = conta.uid
    assert client.get("/auth/me", headers=acesso_membro).json()["empresas"][0]["id"] == empresa
    assert client.get("/membros", headers=acesso_membro).status_code == 403
    assert (
        client.get("/empresas/ativa", headers=acesso_membro).json()["pode_gerenciar_membros"]
        is False
    )
    assert (
        client.post(
            "/membros", json={"email": emails[-1], "grupo": "admin"}, headers=acesso_membro
        ).status_code
        == 403
    )

    dono, _ = banco
    with dono.connect() as db:
        assert (
            db.execute(
                text(
                    "SELECT count(*) FROM log_auditoria "
                    "WHERE empresa_id = :id AND entidade = 'membro'"
                ),
                {"id": empresa},
            ).scalar_one()
            == 3
        )


def test_rejeita_conta_nao_verificada_e_aceita_conta_existente_verificada(client, tokens, contas):  # noqa: F811
    admin, _ = novo_usuario(tokens)
    criar_empresa(client, admin)
    email = "conta-existente@example.com"
    contas[email] = SimpleNamespace(
        uid="conta-existente",
        email=email,
        display_name="Pessoa Existente",
        disabled=False,
        email_verified=False,
    )
    dados = {"email": " CONTA-EXISTENTE@example.com ", "grupo": "engenheiro"}
    assert client.post("/membros", json=dados, headers=admin).status_code == 409
    assert len(client.get("/membros", headers=admin).json()) == 1

    contas[email].email_verified = True
    adicionado = client.post("/membros", json=dados, headers=admin)
    assert adicionado.status_code == 201, adicionado.text
    assert adicionado.json()["nome"] == "Pessoa Existente"
    assert adicionado.json()["grupo"] == "engenheiro"
    assert client.post("/membros", json=dados, headers=admin).status_code == 409
    assert len(client.get("/membros", headers=admin).json()) == 2


def test_cadastro_grava_plano_disponivel(client, tokens):  # noqa: F811
    planos = client.get("/planos")
    assert planos.status_code == 200
    assert {p["codigo"]: p["max_usuarios"] for p in planos.json()} == {
        "free": 3,
        "pro": 20,
        "enterprise": None,
    }
    admin, _ = novo_usuario(tokens)
    invalido = client.post(
        "/empresas", json={"nome": "Empresa", "plano": "inexistente"}, headers=admin
    )
    assert invalido.status_code == 400
    criado = client.post("/empresas", json={"nome": "Empresa", "plano": "pro"}, headers=admin)
    assert criado.status_code == 201, criado.text
    dados = client.get("/empresas/ativa", headers=admin).json()
    assert (dados["plano"], dados["max_usuarios"]) == ("Pro", 20)
