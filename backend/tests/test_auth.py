"""Autenticação e fluxo de login (docs/migrations, "Pronto quando"), com Firebase simulado."""

import uuid
from typing import Annotated

import pytest
from fastapi import Depends
from sqlalchemy import func, select

from app.core.auth import Contexto, ContextoAtual, exigir_permissao
from app.main import app
from app.models import LogAcesso, Usuario
from tests.conftest import AUTH_TIME, auth

# --- token ---


def test_sem_token_responde_401(client):
    r = client.get("/auth/me")
    assert r.status_code == 401
    assert r.headers["www-authenticate"] == "Bearer"


def test_token_invalido_responde_401(client, fb):
    assert client.get("/auth/me", headers=auth("forjado")).status_code == 401


def test_firebase_nao_configurado_responde_503(client, monkeypatch):
    """Antes virava 500 (RuntimeError)."""
    from app.services import firebase

    def sem_config(token):
        raise firebase.AutenticacaoNaoConfigurada("FIREBASE_PROJECT_ID não configurado")

    monkeypatch.setattr(firebase, "verificar_token", sem_config)
    assert client.get("/auth/me", headers=auth("qualquer")).status_code == 503


def test_conta_sem_email_responde_403(client, fb):
    fb.tokens["tk-tel"] = {"uid": "uid-tel", "auth_time": AUTH_TIME}
    assert client.get("/auth/me", headers=auth("tk-tel")).status_code == 403


# --- primeiro acesso e log de login ---


def test_primeiro_acesso_cria_usuario_sem_empresa(client, fb, db):
    tk = fb.token("tk-nova", "uid-nova", "Nova@Teste.com", name="Nova Pessoa")
    r = client.get("/auth/me", headers=auth(tk))
    assert r.status_code == 200
    corpo = r.json()
    assert corpo["email"] == "nova@teste.com"  # gravado em minúsculas
    assert corpo["nome"] == "Nova Pessoa"
    assert corpo["empresas"] == []  # o front mostra "Criar empresa"
    assert "firebase_uid" not in corpo
    with db() as s:
        assert s.scalar(select(func.count()).select_from(Usuario)) == 1


def test_acessos_seguintes_so_atualizam_o_usuario(client, fb, db):
    fb.token("tk-1", "uid-x", "x@teste.com", name="Antigo")
    client.get("/auth/me", headers=auth("tk-1"))
    fb.token("tk-2", "uid-x", "x.novo@teste.com", name="Novo")
    client.get("/auth/me", headers=auth("tk-2"))
    with db() as s:
        usuarios = s.scalars(select(Usuario)).all()
    assert [(u.email, u.nome) for u in usuarios] == [("x.novo@teste.com", "Novo")]


def test_uma_linha_de_login_por_sessao(client, fb, db):
    fb.token("tk-s1", "uid-s", "s@teste.com", provider="google.com")
    for _ in range(3):
        assert client.get("/auth/me", headers=auth("tk-s1")).status_code == 200
    fb.token("tk-s2", "uid-s", "s@teste.com", auth_time=AUTH_TIME + 3600)  # novo login
    client.get("/auth/me", headers=auth("tk-s2"))
    with db() as s:
        logins = s.scalars(select(LogAcesso).where(LogAcesso.evento == "login")).all()
    assert len(logins) == 2
    assert {lg.metodo for lg in logins} == {"google.com", "password"}


def test_metodo_desconhecido_fica_nulo(client, fb, db):
    fb.token("tk-anon", "uid-anon", "anon@teste.com", provider="custom")
    client.get("/auth/me", headers=auth("tk-anon"))
    with db() as s:
        assert s.scalar(select(LogAcesso.metodo)) is None


# --- /auth/me com empresas ---


def test_me_lista_empresas_grupo_e_permissoes(client, cenario):
    r = client.get("/auth/me", headers=auth("tk-comercial_a"))
    assert r.status_code == 200
    [empresa] = r.json()["empresas"]
    assert empresa["id"] == str(cenario.empresa_a)
    assert empresa["nome"] == "Empresa A"
    assert empresa["grupo"] == "comercial"
    assert "preco:ver" in empresa["permissoes"]
    assert "membro:gerenciar" not in empresa["permissoes"]


def test_engenheiro_nao_tem_permissao_de_preco(client, cenario):
    [empresa] = client.get("/auth/me", headers=auth("tk-engenheiro_a")).json()["empresas"]
    assert "preco:ver" not in empresa["permissoes"]
    assert "projeto:importar" in empresa["permissoes"]


def test_membro_inativo_ou_empresa_inativa_somem_do_me(client, cenario, db):
    from app.models import Empresa, Membro

    with db() as s:
        s.get(Membro, cenario.membro_comercial_a).ativo = False
        s.get(Empresa, cenario.empresa_b).ativa = False
        s.commit()
    assert client.get("/auth/me", headers=auth("tk-comercial_a")).json()["empresas"] == []
    assert client.get("/auth/me", headers=auth("tk-admin_b")).json()["empresas"] == []


# --- empresa ativa (X-Empresa-Id) e permissões ---


@pytest.fixture
def rota_protegida():
    """Rota de teste que exige preco:ver na empresa ativa."""

    @app.get("/_teste/preco")
    def _preco(ctx: Annotated[Contexto, Depends(exigir_permissao("preco:ver"))]):
        return {"empresa": str(ctx.empresa.id)}

    @app.get("/_teste/contexto")
    def _contexto(ctx: ContextoAtual):
        return {"empresa": str(ctx.empresa.id), "grupo": ctx.grupo.codigo}

    yield
    app.router.routes[:] = [
        r for r in app.router.routes if not str(getattr(r, "path", "")).startswith("/_teste")
    ]


def test_empresa_unica_dispensa_header(client, cenario, rota_protegida):
    r = client.get("/_teste/contexto", headers=auth("tk-comercial_a"))
    assert r.json() == {"empresa": str(cenario.empresa_a), "grupo": "comercial"}


def test_header_de_empresa_sem_vinculo_responde_403_e_loga(client, cenario, db, rota_protegida):
    r = client.get("/_teste/contexto", headers=auth("tk-comercial_a", cenario.empresa_b))
    assert r.status_code == 403
    with db() as s:
        negado = s.scalar(select(LogAcesso).where(LogAcesso.evento == "acesso_negado"))
    assert (negado.motivo, negado.empresa_id) == ("sem_vinculo", cenario.empresa_b)


def test_header_invalido_responde_400(client, cenario, rota_protegida):
    h = auth("tk-comercial_a")
    h["X-Empresa-Id"] = "nao-e-uuid"
    assert client.get("/_teste/contexto", headers=h).status_code == 400


def test_usuario_sem_empresa_responde_403(client, fb, rota_protegida):
    fb.token("tk-sem", "uid-sem", "sem@teste.com")
    assert client.get("/_teste/contexto", headers=auth("tk-sem")).status_code == 403


def test_varias_empresas_sem_header_responde_400(client, cenario, db, rota_protegida):
    from app.models import Grupo, Membro

    with db() as s:
        comercial = s.scalar(select(Grupo.id).where(Grupo.codigo == "comercial"))
        s.add(
            Membro(empresa_id=cenario.empresa_b, usuario_id=cenario.comercial_a, grupo_id=comercial)
        )
        s.commit()
    assert client.get("/_teste/contexto", headers=auth("tk-comercial_a")).status_code == 400
    r = client.get("/_teste/contexto", headers=auth("tk-comercial_a", cenario.empresa_b))
    assert r.json()["empresa"] == str(cenario.empresa_b)


def test_engenheiro_nao_recebe_precos(client, cenario, db, rota_protegida):
    assert client.get("/_teste/preco", headers=auth("tk-engenheiro_a")).status_code == 403
    assert client.get("/_teste/preco", headers=auth("tk-comercial_a")).status_code == 200
    with db() as s:
        motivo = s.scalar(select(LogAcesso.motivo).where(LogAcesso.evento == "acesso_negado"))
    assert motivo == "sem_permissao:preco:ver"


# --- SDK real do Firebase (sem rede: token malformado falha antes de buscar chaves) ---


def test_sdk_real_rejeita_token_malformado_sem_conta_de_servico(monkeypatch):
    """Regressão: o firebase-admin 7 exigia credencial até para validar (virava erro 500)."""
    import firebase_admin

    from app.services import firebase

    class Cfg:
        firebase_project_id = "projeto-teste"

    monkeypatch.delenv("GOOGLE_APPLICATION_CREDENTIALS", raising=False)
    monkeypatch.setattr(firebase, "get_settings", lambda: Cfg())
    firebase._app.cache_clear()
    try:
        with pytest.raises(firebase.TokenInvalido):
            firebase.verificar_token("nao.e.um.token")
    finally:
        firebase_admin.delete_app(firebase._app())
        firebase._app.cache_clear()


def test_sdk_real_sem_project_id_levanta_erro_de_configuracao(monkeypatch):
    from app.services import firebase

    class Cfg:
        firebase_project_id = ""

    monkeypatch.setattr(firebase, "get_settings", lambda: Cfg())
    firebase._app.cache_clear()
    try:
        with pytest.raises(firebase.AutenticacaoNaoConfigurada):
            firebase.verificar_token("x")
    finally:
        firebase._app.cache_clear()


def test_uuid_unico_por_usuario(cenario):
    assert isinstance(cenario.admin_a, uuid.UUID)
