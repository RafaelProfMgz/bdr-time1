"""Autenticação com Firebase (token mockado), empresa ativa e permissões, no Postgres com RLS."""

import itertools
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.erros import NaoAutenticado
from app.db.session import get_db
from app.main import app
from app.services import firebase
from app.services.meili import Meili, MeiliErro

_seq = itertools.count()
AUTH_TIME = 1_800_000_000


def claims(uid: str, *, email: str | None = None, auth_time: int = AUTH_TIME, metodo="password"):
    return {
        "uid": uid,
        "email": email if email is not None else f"{uid}@exemplo.com",
        "name": f"Pessoa {uid}",
        "auth_time": auth_time,
        "firebase": {"sign_in_provider": metodo},
    }


@pytest.fixture
def tokens(monkeypatch):
    """Token "tok-N" → claims registradas no dict. Qualquer outro token é inválido."""
    registro: dict[str, dict] = {}

    def verificar(token: str) -> dict:
        if token not in registro:
            raise NaoAutenticado("Token inválido")
        return registro[token]

    monkeypatch.setattr(firebase, "verificar_token", verificar)
    return registro


@pytest.fixture
def client(banco):
    _, engine_app = banco

    def _db():
        with Session(engine_app, expire_on_commit=False) as s:
            yield s

    app.dependency_overrides[get_db] = _db
    yield TestClient(app)
    app.dependency_overrides.clear()


def novo_usuario(tokens, **kw) -> tuple[dict, str]:
    """Registra um usuário único e devolve (headers, uid)."""
    uid = f"uid-{uuid.uuid4().hex[:10]}"
    token = f"tok-{next(_seq)}"
    tokens[token] = claims(uid, **kw)
    return {"Authorization": f"Bearer {token}"}, uid


def criar_empresa(client, headers, nome="Construtora") -> str:
    resp = client.post("/empresas", json={"nome": nome}, headers=headers)
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def test_sem_token_e_token_invalido_dao_401(client, tokens):
    assert client.get("/auth/me").status_code == 401
    resp = client.get("/auth/me", headers={"Authorization": "Bearer lixo"})
    assert resp.status_code == 401
    assert resp.headers["www-authenticate"] == "Bearer"


def test_busca_valida_entrada_e_exige_empresa_ativa(client, tokens, monkeypatch):
    assert client.get("/busca/itens?q=concreto").status_code == 401
    headers, _ = novo_usuario(tokens)
    assert client.get("/busca/itens?q=concreto", headers=headers).status_code == 403
    criar_empresa(client, headers)
    assert client.get("/busca/itens?q=%20%20", headers=headers).status_code == 422

    monkeypatch.setattr(Meili, "requisicao", lambda *args: {"hits": []})
    resp = client.get("/busca/itens?q=concreto", headers=headers)
    assert resp.status_code == 200
    assert resp.json() == {"itens": [], "proximo_offset": None}

    def indisponivel(*args, **kwargs):
        raise MeiliErro("indisponível")

    monkeypatch.setattr(Meili, "requisicao", indisponivel)
    assert client.get("/busca/itens?q=concreto", headers=headers).status_code == 503


def test_primeiro_acesso_cria_usuario_sem_empresa(client, tokens):
    headers, uid = novo_usuario(tokens, email="Ana@Exemplo.COM")
    corpo = client.get("/auth/me", headers=headers).json()
    assert corpo["usuario"]["email"] == "ana@exemplo.com"
    assert corpo["empresas"] == []
    # sem empresa, rotas de empresa respondem 403 (front mostra "Criar empresa")
    assert client.get("/membros", headers=headers).status_code == 403


def test_acessos_seguintes_atualizam_sem_duplicar(client, tokens, banco):
    dono, _ = banco
    headers, uid = novo_usuario(tokens)
    client.get("/auth/me", headers=headers)
    token = headers["Authorization"].split()[1]
    tokens[token] = {**tokens[token], "name": "Nome Novo"}
    client.get("/auth/me", headers=headers)
    with dono.connect() as c:
        linhas = c.execute(
            text("SELECT nome FROM usuario WHERE firebase_uid = :u"), {"u": uid}
        ).all()
    assert [tuple(r) for r in linhas] == [("Nome Novo",)]


def test_um_login_por_sessao_com_metodo(client, tokens, banco):
    dono, _ = banco
    headers, uid = novo_usuario(tokens, metodo="google.com")
    for _ in range(3):
        assert client.get("/auth/me", headers=headers).status_code == 200
    # nova sessão (auth_time diferente) gera outra linha
    token = headers["Authorization"].split()[1]
    tokens[token] = {**tokens[token], "auth_time": AUTH_TIME + 60}
    client.get("/auth/me", headers=headers)
    with dono.connect() as c:
        linhas = c.execute(
            text("SELECT metodo FROM log_acesso WHERE firebase_uid = :u AND evento = 'login'"),
            {"u": uid},
        ).all()
    assert [r[0] for r in linhas] == ["google.com", "google.com"]


def test_conta_sem_email_e_recusada(client, tokens):
    headers, _ = novo_usuario(tokens, email="")
    assert client.get("/auth/me", headers=headers).status_code == 401


def test_criar_empresa_torna_admin(client, tokens):
    headers, _ = novo_usuario(tokens)
    empresa_id = criar_empresa(client, headers, "Construtora Alfa")
    empresas = client.get("/auth/me", headers=headers).json()["empresas"]
    assert [(e["id"], e["nome"], e["grupo"]) for e in empresas] == [
        (empresa_id, "Construtora Alfa", "admin")
    ]
    assert "membro:gerenciar" in empresas[0]["permissoes"]
    membros = client.get("/membros", headers=headers)
    assert membros.status_code == 200
    assert [m["grupo"] for m in membros.json()] == ["admin"]


def test_criar_empresa_grava_auditoria(client, tokens, banco):
    dono, _ = banco
    headers, _ = novo_usuario(tokens)
    empresa_id = criar_empresa(client, headers)
    with dono.connect() as c:
        entidades = (
            c.execute(
                text("SELECT entidade FROM log_auditoria WHERE empresa_id = :e ORDER BY id"),
                {"e": empresa_id},
            )
            .scalars()
            .all()
        )
    assert entidades == ["empresa", "membro"]


def test_empresa_de_outro_da_403_e_registra(client, tokens, banco):
    dono, _ = banco
    dono_a, _ = novo_usuario(tokens)
    empresa_a = criar_empresa(client, dono_a, "Empresa A")
    intruso, uid = novo_usuario(tokens)
    criar_empresa(client, intruso, "Empresa B")
    resp = client.get("/membros", headers={**intruso, "X-Empresa-Id": empresa_a})
    assert resp.status_code == 403
    with dono.connect() as c:
        motivo = c.execute(
            text(
                "SELECT motivo FROM log_acesso WHERE firebase_uid = :u AND evento = 'acesso_negado'"
            ),
            {"u": uid},
        ).scalar_one()
    assert motivo == "sem_vinculo"


def test_varias_empresas_exigem_header(client, tokens):
    headers, _ = novo_usuario(tokens)
    a = criar_empresa(client, headers, "Empresa A")
    criar_empresa(client, headers, "Empresa B")
    assert client.get("/membros", headers=headers).status_code == 400
    resp = client.get("/membros", headers={**headers, "X-Empresa-Id": a})
    assert resp.status_code == 200


def test_cada_empresa_so_ve_seus_membros(client, tokens):
    h1, _ = novo_usuario(tokens)
    h2, _ = novo_usuario(tokens)
    criar_empresa(client, h1, "Um")
    criar_empresa(client, h2, "Dois")
    emails_1 = [m["email"] for m in client.get("/membros", headers=h1).json()]
    emails_2 = [m["email"] for m in client.get("/membros", headers=h2).json()]
    assert len(emails_1) == len(emails_2) == 1
    assert emails_1 != emails_2


def test_sem_permissao_da_403(client, tokens, banco):
    dono, _ = banco
    admin, _ = novo_usuario(tokens)
    empresa_id = criar_empresa(client, admin)
    comercial, uid = novo_usuario(tokens)
    client.get("/auth/me", headers=comercial)  # cria o usuário
    with dono.begin() as c:
        c.execute(
            text(
                "INSERT INTO membro (empresa_id, usuario_id, grupo_id) "
                "SELECT :e, u.id, g.id FROM usuario u, grupo g "
                "WHERE u.firebase_uid = :u AND g.codigo = 'comercial' AND g.empresa_id IS NULL"
            ),
            {"e": empresa_id, "u": uid},
        )
    perms = client.get("/auth/me", headers=comercial).json()["empresas"][0]["permissoes"]
    assert "preco:ver" in perms
    assert "membro:gerenciar" not in perms
    assert client.get("/membros", headers=comercial).status_code == 403


def test_membro_desativado_perde_acesso(client, tokens, banco):
    dono, _ = banco
    headers, uid = novo_usuario(tokens)
    criar_empresa(client, headers)
    with dono.begin() as c:
        c.execute(
            text(
                "UPDATE membro SET ativo = false FROM usuario u "
                "WHERE membro.usuario_id = u.id AND u.firebase_uid = :u"
            ),
            {"u": uid},
        )
    assert client.get("/auth/me", headers=headers).json()["empresas"] == []
    assert client.get("/membros", headers=headers).status_code == 403


def test_cnpj_invalido_e_recusado(client, tokens):
    headers, _ = novo_usuario(tokens)
    resp = client.post("/empresas", json={"nome": "X", "cnpj": "12.345"}, headers=headers)
    assert resp.status_code == 422
