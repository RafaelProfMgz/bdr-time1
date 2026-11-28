"""Onboarding de empresa e gestão de membros (docs/migrations, endpoints mínimos)."""

import uuid

from sqlalchemy import select

from app.models import Empresa, LogAuditoria, Membro, Plano
from tests.conftest import auth

# --- POST /empresas ---


def test_usuario_sem_empresa_cria_empresa_e_vira_admin(client, fb, db):
    tk = fb.token("tk-dona", "uid-dona", "dona@teste.com")
    r = client.post(
        "/empresas",
        headers=auth(tk),
        json={"nome": " Construtora X ", "cnpj": "12.345.678/0001-90"},
    )
    assert r.status_code == 201
    corpo = r.json()
    assert corpo["nome"] == "Construtora X"
    assert corpo["grupo"] == "admin"
    assert "membro:gerenciar" in corpo["permissoes"]
    [empresa] = client.get("/auth/me", headers=auth(tk)).json()["empresas"]
    assert empresa["id"] == corpo["id"]
    with db() as s:
        e = s.get(Empresa, uuid.UUID(corpo["id"]))
        assert e.cnpj == "12345678000190"
        assert s.get(Plano, e.plano_id).codigo == "free"
        acoes = {(a.entidade, a.acao) for a in s.scalars(select(LogAuditoria))}
    assert acoes == {("empresa", "criar"), ("membro", "criar")}


def test_criar_empresa_ignora_plano_enviado_pelo_front(client, fb, db):
    tk = fb.token("tk-y", "uid-y", "y@teste.com")
    r = client.post("/empresas", headers=auth(tk), json={"nome": "Y", "plano": "enterprise"})
    assert r.status_code == 201
    with db() as s:
        e = s.get(Empresa, uuid.UUID(r.json()["id"]))
        assert s.get(Plano, e.plano_id).codigo == "free"


def test_criar_empresa_valida_nome_e_cnpj(client, fb):
    tk = fb.token("tk-z", "uid-z", "z@teste.com")
    assert client.post("/empresas", headers=auth(tk), json={"nome": "  "}).status_code == 422
    assert (
        client.post("/empresas", headers=auth(tk), json={"nome": "Z", "cnpj": "123"}).status_code
        == 422
    )


def test_cnpj_duplicado_responde_409(client, fb):
    tk = fb.token("tk-w", "uid-w", "w@teste.com")
    dados = {"nome": "W", "cnpj": "11222333000181"}
    assert client.post("/empresas", headers=auth(tk), json=dados).status_code == 201
    assert client.post("/empresas", headers=auth(tk), json=dados).status_code == 409


def test_criar_empresa_exige_token(client):
    assert client.post("/empresas", json={"nome": "Sem login"}).status_code == 401


# --- GET /empresas/{id}/membros ---


def test_admin_lista_membros_da_propria_empresa(client, cenario):
    r = client.get(f"/empresas/{cenario.empresa_a}/membros", headers=auth("tk-admin_a"))
    assert r.status_code == 200
    emails = {m["usuario"]["email"]: m["grupo"] for m in r.json()}
    assert emails == {
        "admin_a@teste.com": "admin",
        "comercial_a@teste.com": "comercial",
        "engenheiro_a@teste.com": "engenheiro",
    }


def test_admin_de_outra_empresa_recebe_403(client, cenario):
    r = client.get(f"/empresas/{cenario.empresa_a}/membros", headers=auth("tk-admin_b"))
    assert r.status_code == 403


def test_comercial_nao_lista_membros(client, cenario):
    r = client.get(f"/empresas/{cenario.empresa_a}/membros", headers=auth("tk-comercial_a"))
    assert r.status_code == 403


def test_header_divergente_da_rota_responde_400(client, cenario):
    r = client.get(
        f"/empresas/{cenario.empresa_a}/membros", headers=auth("tk-admin_a", cenario.empresa_b)
    )
    assert r.status_code == 400


# --- POST /empresas/{id}/membros ---


def test_comercial_recebe_403_ao_adicionar_membro(client, cenario):
    r = client.post(
        f"/empresas/{cenario.empresa_a}/membros",
        headers=auth("tk-comercial_a"),
        json={"email": "novo@teste.com", "grupo": "comercial"},
    )
    assert r.status_code == 403


def test_admin_adiciona_pessoa_nova_e_cria_conta(client, cenario, fb, db):
    # plano free = 3 usuários; a empresa B só tem 1
    r = client.post(
        f"/empresas/{cenario.empresa_b}/membros",
        headers=auth("tk-admin_b"),
        json={"email": "Novo@Teste.com", "grupo": "engenheiro"},
    )
    assert r.status_code == 201
    corpo = r.json()
    assert corpo["usuario"]["email"] == "novo@teste.com"
    assert (corpo["grupo"], corpo["ativo"], corpo["conta_criada"]) == ("engenheiro", True, True)
    assert fb.criadas == ["novo@teste.com"]
    with db() as s:
        aud = s.scalar(select(LogAuditoria).where(LogAuditoria.entidade == "membro"))
        assert (aud.acao, aud.usuario_id, aud.empresa_id) == (
            "criar",
            cenario.admin_b,
            cenario.empresa_b,
        )


def test_pessoa_ja_cadastrada_em_outra_empresa_reaproveita_usuario(client, cenario, fb):
    r = client.post(
        f"/empresas/{cenario.empresa_b}/membros",
        headers=auth("tk-admin_b"),
        json={"email": "comercial_a@teste.com", "grupo": "comercial"},
    )
    assert r.status_code == 201
    assert r.json()["usuario"]["id"] == str(cenario.comercial_a)
    assert r.json()["conta_criada"] is False
    assert len(client.get("/auth/me", headers=auth("tk-comercial_a")).json()["empresas"]) == 2


def test_membro_ja_ativo_responde_409(client, cenario):
    r = client.post(
        f"/empresas/{cenario.empresa_a}/membros",
        headers=auth("tk-admin_a"),
        json={"email": "comercial_a@teste.com", "grupo": "engenheiro"},
    )
    assert r.status_code == 409


def test_limite_do_plano_responde_409(client, cenario):
    # empresa A já tem 3 membros ativos, o máximo do plano free
    r = client.post(
        f"/empresas/{cenario.empresa_a}/membros",
        headers=auth("tk-admin_a"),
        json={"email": "quarto@teste.com", "grupo": "comercial"},
    )
    assert r.status_code == 409
    assert "plano" in r.json()["detail"]


def test_grupo_ou_email_invalido_responde_422(client, cenario):
    url = f"/empresas/{cenario.empresa_b}/membros"
    h = auth("tk-admin_b")
    assert client.post(url, headers=h, json={"email": "a@b.com", "grupo": "rei"}).status_code == 422
    assert (
        client.post(url, headers=h, json={"email": "nao-e-email", "grupo": "admin"}).status_code
        == 422
    )


def test_sem_conta_de_servico_responde_503(client, cenario, monkeypatch):
    from app.services import firebase

    def sem_conta(email):
        raise firebase.ContaServicoAusente("sem conta de serviço")

    monkeypatch.setattr(firebase, "buscar_ou_criar_conta", sem_conta)
    r = client.post(
        f"/empresas/{cenario.empresa_b}/membros",
        headers=auth("tk-admin_b"),
        json={"email": "x@teste.com", "grupo": "comercial"},
    )
    assert r.status_code == 503


# --- DELETE /empresas/{id}/membros/{membro_id} ---


def test_admin_desativa_membro_e_ele_perde_o_acesso(client, cenario, db):
    url = f"/empresas/{cenario.empresa_a}/membros/{cenario.membro_engenheiro_a}"
    assert client.delete(url, headers=auth("tk-admin_a")).status_code == 204
    assert client.get("/auth/me", headers=auth("tk-engenheiro_a")).json()["empresas"] == []
    with db() as s:
        assert s.get(Membro, cenario.membro_engenheiro_a).ativo is False
        aud = s.scalar(select(LogAuditoria).where(LogAuditoria.acao == "alterar"))
        assert (aud.dados_antes, aud.dados_depois) == ({"ativo": True}, {"ativo": False})


def test_membro_desativado_pode_ser_readicionado(client, cenario):
    base = f"/empresas/{cenario.empresa_a}/membros"
    client.delete(f"{base}/{cenario.membro_engenheiro_a}", headers=auth("tk-admin_a"))
    r = client.post(
        base,
        headers=auth("tk-admin_a"),
        json={"email": "engenheiro_a@teste.com", "grupo": "comercial"},
    )
    assert r.status_code == 201
    assert (r.json()["id"], r.json()["grupo"]) == (str(cenario.membro_engenheiro_a), "comercial")


def test_admin_nao_remove_a_si_mesmo(client, cenario):
    url = f"/empresas/{cenario.empresa_a}/membros/{cenario.membro_admin_a}"
    assert client.delete(url, headers=auth("tk-admin_a")).status_code == 409


def test_membro_de_outra_empresa_responde_404(client, cenario):
    url = f"/empresas/{cenario.empresa_a}/membros/{cenario.membro_admin_b}"
    assert client.delete(url, headers=auth("tk-admin_a")).status_code == 404
