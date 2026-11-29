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
from app.models import (
    Documento,
    ItemPlanilha,
    Obra,
    Orcamento,
    OrcamentoItem,
    OrcamentoItemOrigem,
    OrcamentoReferencia,
    StatusDocumento,
)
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
    assert resp.json() == {
        "itens": [],
        "proximo_offset": None,
        "fator_faixa": None,
        "fornecedores": None,
    }

    def indisponivel(*args, **kwargs):
        raise MeiliErro("indisponível")

    monkeypatch.setattr(Meili, "requisicao", indisponivel)
    assert client.get("/busca/itens?q=concreto", headers=headers).status_code == 503


def test_acervo_consulta_obras_e_orcamentos_da_empresa_e_respeita_permissao(client, tokens, banco):
    dono, _ = banco
    admin, _ = novo_usuario(tokens)
    empresa_id = uuid.UUID(criar_empresa(client, admin))
    outra_empresa, _ = novo_usuario(tokens)
    criar_empresa(client, outra_empresa, "Outra empresa")
    assert client.get("/obras", headers=outra_empresa).json() == []
    assert client.get("/orcamentos", headers=outra_empresa).json()["orcamentos"] == []
    engenheiro, uid = novo_usuario(tokens)
    assert client.get("/auth/me", headers=engenheiro).status_code == 200

    with Session(dono, expire_on_commit=False) as db, db.begin():
        db.execute(
            text(
                "INSERT INTO membro (empresa_id, usuario_id, grupo_id) "
                "SELECT :empresa, u.id, g.id FROM usuario u, grupo g "
                "WHERE u.firebase_uid = :uid AND g.codigo = 'engenheiro' AND g.empresa_id IS NULL"
            ),
            {"empresa": empresa_id, "uid": uid},
        )
        obra = Obra(empresa_id=empresa_id, nome="Obra do acervo", tipologia="Galpão")
        db.add(obra)
        db.flush()
        documento = Documento(
            empresa_id=empresa_id,
            obra_id=obra.id,
            nome_arquivo="materiais.xlsx",
            s3_key=empresa_id.hex,
            sha256=empresa_id.hex,
            status=StatusDocumento.CONCLUIDO,
        )
        orcamento = Orcamento(
            empresa_id=empresa_id, titulo="Orçamento da obra", codigo="ORC-1", total=100
        )
        db.add_all([documento, orcamento])
        db.flush()
        aprovado = ItemPlanilha(
            empresa_id=empresa_id,
            obra_id=obra.id,
            documento_id=documento.id,
            aba="Materiais",
            linha=1,
            descricao="Argamassa",
            custo_unitario=50,
            status="aprovado",
        )
        pendente = ItemPlanilha(
            empresa_id=empresa_id,
            obra_id=obra.id,
            documento_id=documento.id,
            aba="Materiais",
            linha=2,
            descricao="Pendente",
            status="pendente",
        )
        item_orcado = OrcamentoItem(
            empresa_id=empresa_id,
            orcamento_id=orcamento.id,
            descricao="Argamassa",
            unidade="kg",
            quantidade=2,
            custo_unitario=50,
            ordem=1,
        )
        db.add_all([aprovado, pendente, item_orcado])
        db.flush()
        db.add_all(
            [
                OrcamentoItemOrigem(
                    empresa_id=empresa_id,
                    orcamento_item_id=item_orcado.id,
                    item_planilha_id=aprovado.id,
                ),
                OrcamentoReferencia(
                    empresa_id=empresa_id, orcamento_id=orcamento.id, obra_id=obra.id
                ),
            ]
        )

    assert client.get("/obras").status_code == 401
    assert client.get("/obras/0", headers=admin).status_code == 422
    assert client.get("/orcamentos/invalido", headers=admin).status_code == 422
    assert client.get("/obras", headers=admin).json()[0]["nome"] == obra.nome
    assert client.get(f"/obras/{obra.id}", headers=outra_empresa).status_code == 404
    assert client.get(f"/orcamentos/{orcamento.id}", headers=outra_empresa).status_code == 404

    ficha_obra = client.get(f"/obras/{obra.id}", headers=engenheiro).json()
    assert ficha_obra["documentos"][0]["nome_arquivo"] == documento.nome_arquivo
    assert [item["descricao"] for item in ficha_obra["itens"]] == ["Argamassa"]
    assert ficha_obra["itens"][0]["quantidade"] is None
    assert ficha_obra["itens"][0]["custo_unitario"] is None
    lista = client.get("/orcamentos", headers=engenheiro).json()
    assert lista["pode_ver_precos"] is False
    assert lista["orcamentos"][0]["total"] is None
    ficha_orcamento = client.get(f"/orcamentos/{orcamento.id}", headers=admin).json()
    assert ficha_orcamento["total"] == "100.00"
    assert ficha_orcamento["referencias"][0]["obra_nome"] == obra.nome
    assert ficha_orcamento["itens"][0]["custo_unitario"] == "50.0000"
    assert ficha_orcamento["itens"][0]["origens"][0]["linha"] == 1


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


def test_salva_orcamento_com_868_itens_e_unidade_nao_identificada(client, tokens, banco):
    admin, _ = novo_usuario(tokens)
    empresa_id = uuid.UUID(criar_empresa(client, admin))
    dono, _ = banco

    with Session(dono, expire_on_commit=False) as db, db.begin():
        obra = Obra(empresa_id=empresa_id, nome="Obra do orçamento de teste", tipologia="Galpão")
        db.add(obra)
        db.flush()
        documento = Documento(
            empresa_id=empresa_id,
            obra_id=obra.id,
            nome_arquivo="origem.xlsx",
            s3_key=empresa_id.hex,
            sha256=empresa_id.hex,
            status=StatusDocumento.CONCLUIDO,
        )
        db.add(documento)
        db.flush()
        origem = ItemPlanilha(
            empresa_id=empresa_id,
            obra_id=obra.id,
            documento_id=documento.id,
            aba="Materiais",
            linha=1,
            descricao="Origem de teste",
            quantidade=2,
            status="aprovado",
        )
        db.add(origem)
        db.flush()

    itens = [
        {
            "descricao": f"Item de teste {i + 1}",
            "unidade": "" if i == 0 else "un",
            "quantidade": "2",
            "custo_unitario": "10",
            "estatistica_quantidade": "mediana",
            "estatistica_custo": "mediana",
            "n_obras": 1,
            "origens": [origem.id, origem.id],
        }
        for i in range(868)
    ]
    criado = client.post(
        "/orcamentos",
        json={
            "titulo": "Orçamento com muitas linhas",
            "pedido_texto": "Galpão de teste",
            "referencias": [{"obra_id": obra.id, "similaridade": 90}],
            "itens": itens,
        },
        headers=admin,
    )
    assert criado.status_code == 201, criado.text
    ficha = client.get(f"/orcamentos/{criado.json()['id']}", headers=admin).json()
    assert ficha["total"] == "17360.00"
    assert len(ficha["itens"]) == 868
    assert ficha["itens"][0]["unidade"] == ""
    assert ficha["itens"][-1]["descricao"] == "Item de teste 868"
    assert len(ficha["itens"][867]["origens"]) == 1
    assert ficha["referencias"][0]["obra_id"] == obra.id


def test_edita_orcamento_status_e_itens_e_recalcula_total(client, tokens, banco):
    dono, _ = banco
    admin, _ = novo_usuario(tokens)
    empresa_id = uuid.UUID(criar_empresa(client, admin))
    outra_empresa, _ = novo_usuario(tokens)
    criar_empresa(client, outra_empresa, "Outra empresa")
    with Session(dono, expire_on_commit=False) as db, db.begin():
        orcamento = Orcamento(empresa_id=empresa_id, titulo="Galpão", codigo="ORC-E1", total=100)
        db.add(orcamento)
        db.flush()
        item = OrcamentoItem(
            empresa_id=empresa_id,
            orcamento_id=orcamento.id,
            descricao="Concreto",
            unidade="m³",
            quantidade=2,
            custo_unitario=50,
            ordem=1,
        )
        db.add(item)
    base = f"/orcamentos/{orcamento.id}"

    assert client.patch(base, json={"status": "aprovado"}, headers=outra_empresa).status_code == 404
    assert client.patch(base, json={"status": "perdido"}, headers=admin).status_code == 422
    assert client.patch(base, json={"titulo": "   "}, headers=admin).status_code == 422

    ficha = client.patch(
        base,
        json={"titulo": "Galpão revisado", "observacao": "  ", "status": "recusado"},
        headers=admin,
    ).json()
    assert (ficha["titulo"], ficha["status"], ficha["observacao"]) == (
        "Galpão revisado",
        "recusado",
        None,
    )
    with Session(dono) as db:
        assert db.get(Orcamento, orcamento.id).validado_por is not None
    client.patch(base, json={"status": "rascunho"}, headers=admin)
    with Session(dono) as db:
        assert db.get(Orcamento, orcamento.id).validado_por is None

    ficha = client.patch(
        f"{base}/itens/{item.id}", json={"quantidade": "3", "custo_unitario": "10"}, headers=admin
    ).json()
    assert ficha["itens"][0]["ajustado"] is True
    assert ficha["total"] == "30.00"

    ficha = client.post(
        f"{base}/itens",
        json={"descricao": "Frete", "unidade": "un", "quantidade": "1"},
        headers=admin,
    )
    assert ficha.status_code == 201
    novo = ficha.json()["itens"][1]
    assert (novo["estatistica"], novo["custo_unitario"], ficha.json()["total"]) == (
        "manual",
        None,
        "30.00",
    )

    ficha = client.patch(
        f"{base}/itens/{item.id}", json={"custo_unitario": None}, headers=admin
    ).json()
    assert ficha["total"] is None

    assert client.delete(f"{base}/itens/{novo['id']}", headers=admin).status_code == 204
    assert client.delete(f"{base}/itens/{novo['id']}", headers=admin).status_code == 404
    assert len(client.get(base, headers=admin).json()["itens"]) == 1
