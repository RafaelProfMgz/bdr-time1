"""Rotas de autenticação e usuários (M1 e M2 do MoSCoW), com Firebase simulado."""

from sqlalchemy import select

from app.models import Auditoria, Usuario
from app.scripts.criar_admin import criar_admin
from tests.conftest import auth

# --- autenticação (M1) ---


def test_sem_token_responde_401(client):
    r = client.get("/auth/me")
    assert r.status_code == 401
    assert r.headers["www-authenticate"] == "Bearer"


def test_token_invalido_responde_401(client):
    assert client.get("/auth/me", headers=auth("forjado")).status_code == 401


def test_me_devolve_usuario_perfil_e_empresa(client):
    r = client.get("/auth/me", headers=auth("tk-orc-a"))
    assert r.status_code == 200
    corpo = r.json()
    assert corpo["email"] == "orc@a.com"
    assert corpo["perfil"]["codigo"] == "orcamentista"
    assert corpo["empresa"] == {"id": 1, "nome": "Empresa A", "slug": "a"}
    assert "firebase_uid" not in corpo


def test_token_sem_claim_de_empresa_responde_403(client, fb):
    fb.tokens["tk-sem-empresa"] = {"uid": "uid-orc-a"}
    assert client.get("/auth/me", headers=auth("tk-sem-empresa")).status_code == 403


def test_conta_firebase_nao_cadastrada_responde_403(client, fb):
    fb.tokens["tk-estranho"] = {"uid": "uid-desconhecido", "empresa_id": 1}
    assert client.get("/auth/me", headers=auth("tk-estranho")).status_code == 403


def test_claim_de_outra_empresa_responde_403(client, fb):
    """M2: a empresa do token precisa bater com a do cadastro."""
    fb.tokens["tk-forjado-b"] = {"uid": "uid-orc-a", "empresa_id": 2}
    assert client.get("/auth/me", headers=auth("tk-forjado-b")).status_code == 403


def test_usuario_inativo_responde_403(client, db):
    with db() as s:
        s.get(Usuario, 2).ativo = False
        s.commit()
    assert client.get("/auth/me", headers=auth("tk-orc-a")).status_code == 403


# --- perfis e listagem ---


def test_lista_perfis_para_qualquer_logado(client):
    r = client.get("/perfis", headers=auth("tk-orc-a"))
    assert r.status_code == 200
    assert [p["codigo"] for p in r.json()] == [
        "administrador",
        "orcamentista",
        "engenheiro",
        "gestor",
    ]


def test_listar_usuarios_exige_administrador(client):
    assert client.get("/usuarios", headers=auth("tk-orc-a")).status_code == 403


def test_listar_usuarios_mostra_so_a_propria_empresa(client):
    """M2: o administrador da empresa B não vê ninguém da empresa A."""
    emails_b = {u["email"] for u in client.get("/usuarios", headers=auth("tk-admin-b")).json()}
    emails_a = {u["email"] for u in client.get("/usuarios", headers=auth("tk-admin-a")).json()}
    assert emails_b == {"admin@b.com"}
    assert emails_a == {"admin@a.com", "orc@a.com"}


# --- criação ---


def test_admin_cria_usuario_na_propria_empresa(client, fb, db):
    fb.contas["novo@a.com"] = "uid-novo"
    r = client.post(
        "/usuarios",
        headers=auth("tk-admin-a"),
        json={"nome": "Novo", "email": "Novo@A.com", "perfil": "engenheiro"},
    )
    assert r.status_code == 201
    assert r.json()["email"] == "novo@a.com"
    assert fb.claims["uid-novo"] == {"empresa_id": 1, "perfil": "engenheiro"}
    with db() as s:
        u = s.scalar(select(Usuario).where(Usuario.email == "novo@a.com"))
        assert u.empresa_id == 1
        aud = s.scalar(select(Auditoria).where(Auditoria.entidade_id == u.id))
        assert (aud.acao, aud.usuario_id, aud.empresa_id) == ("criar", 1, 1)


def test_criar_ignora_empresa_enviada_pelo_front(client, fb, db):
    """M2: o front nunca escolhe a empresa; campos extras não mudam nada."""
    fb.contas["x@a.com"] = "uid-x"
    r = client.post(
        "/usuarios",
        headers=auth("tk-admin-a"),
        json={"nome": "X", "email": "x@a.com", "perfil": "orcamentista", "empresa_id": 2},
    )
    assert r.status_code == 201
    with db() as s:
        assert s.scalar(select(Usuario.empresa_id).where(Usuario.email == "x@a.com")) == 1


def test_criar_email_fora_do_firebase_responde_404(client):
    r = client.post(
        "/usuarios",
        headers=auth("tk-admin-a"),
        json={"nome": "Y", "email": "y@a.com", "perfil": "orcamentista"},
    )
    assert r.status_code == 404


def test_criar_email_duplicado_responde_409(client, fb):
    fb.contas["orc@a.com"] = "uid-orc-a"
    r = client.post(
        "/usuarios",
        headers=auth("tk-admin-a"),
        json={"nome": "Dup", "email": "orc@a.com", "perfil": "orcamentista"},
    )
    assert r.status_code == 409


def test_criar_com_perfil_ou_email_invalido_responde_422(client, fb):
    fb.contas["z@a.com"] = "uid-z"
    h = auth("tk-admin-a")
    ruim = {"nome": "Z", "email": "z@a.com", "perfil": "rei"}
    assert client.post("/usuarios", headers=h, json=ruim).status_code == 422
    sem_arroba = {"nome": "Z", "email": "nao-e-email", "perfil": "gestor"}
    assert client.post("/usuarios", headers=h, json=sem_arroba).status_code == 422


def test_orcamentista_nao_cria_usuario(client, fb):
    fb.contas["w@a.com"] = "uid-w"
    r = client.post(
        "/usuarios",
        headers=auth("tk-orc-a"),
        json={"nome": "W", "email": "w@a.com", "perfil": "administrador"},
    )
    assert r.status_code == 403


# --- atualização ---


def test_admin_altera_perfil_atualiza_claims_e_audita(client, fb, db):
    r = client.patch("/usuarios/2", headers=auth("tk-admin-a"), json={"perfil": "gestor"})
    assert r.status_code == 200
    assert r.json()["perfil"]["codigo"] == "gestor"
    assert fb.claims["uid-orc-a"] == {"empresa_id": 1, "perfil": "gestor"}
    with db() as s:
        aud = s.scalar(select(Auditoria).where(Auditoria.acao == "alterar"))
        assert aud.dados_antes["perfil"] == "orcamentista"
        assert aud.dados_depois["perfil"] == "gestor"


def test_admin_de_outra_empresa_recebe_404(client):
    """M2: não revela nem a existência de usuários de outra empresa."""
    r = client.patch("/usuarios/2", headers=auth("tk-admin-b"), json={"ativo": False})
    assert r.status_code == 404


def test_admin_nao_pode_se_rebaixar_nem_se_desativar(client):
    h = auth("tk-admin-a")
    assert client.patch("/usuarios/1", headers=h, json={"perfil": "gestor"}).status_code == 409
    assert client.patch("/usuarios/1", headers=h, json={"ativo": False}).status_code == 409
    assert client.patch("/usuarios/1", headers=h, json={"nome": "Admin A2"}).status_code == 200


# --- script de bootstrap ---


def test_script_cria_empresa_e_primeiro_admin(db, fb):
    fb.contas["dona@nova.com"] = "uid-dona"
    with db() as s:
        u = criar_admin(s, "Empresa Nova", "nova", "Dona", "Dona@Nova.com")
        assert u.perfil.codigo == "administrador"
        assert fb.claims["uid-dona"] == {"empresa_id": u.empresa_id, "perfil": "administrador"}
        assert u.empresa_id not in (1, 2)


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
        try:
            firebase.verificar_token("nao.e.um.token")
        except firebase.TokenInvalido:
            pass
        else:
            raise AssertionError("token malformado foi aceito")
    finally:
        firebase_admin.delete_app(firebase._app())
        firebase._app.cache_clear()
