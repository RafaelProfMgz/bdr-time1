"""Insumos, orçamentos e POST /auth/login no Postgres com RLS (fixture `banco` em conftest.py).

Matriz do seed 0003: insumo:ver (todos), insumo:gerenciar (admin, engenheiro),
orcamento:ver (todos), orcamento:criar (admin, comercial), preco:ver (admin, comercial).
"""

import pytest
from sqlalchemy import text

from tests.test_auth_api import client, criar_empresa, novo_usuario, tokens  # noqa: F401


def entrar(dono, empresa_id: str, uid: str, grupo: str) -> None:
    """Põe o usuário (já criado no primeiro acesso) na empresa, com o grupo pedido."""
    with dono.begin() as c:
        c.execute(
            text(
                "INSERT INTO membro (empresa_id, usuario_id, grupo_id) "
                "SELECT :e, u.id, g.id FROM usuario u, grupo g "
                "WHERE u.firebase_uid = :u AND g.codigo = :g AND g.empresa_id IS NULL"
            ),
            {"e": empresa_id, "u": uid, "g": grupo},
        )


@pytest.fixture
def equipe(client, tokens, banco):  # noqa: F811
    """Empresa A com admin, comercial e engenheiro; empresa B com admin."""
    dono, _ = banco
    admin, _ = novo_usuario(tokens)
    empresa_a = criar_empresa(client, admin, "Empresa A")
    pessoas = {"admin": admin}
    for grupo in ("comercial", "engenheiro"):
        h, uid = novo_usuario(tokens)
        client.get("/auth/me", headers=h)  # cria o usuário no primeiro acesso
        entrar(dono, empresa_a, uid, grupo)
        pessoas[grupo] = h
    admin_b, _ = novo_usuario(tokens)
    empresa_b = criar_empresa(client, admin_b, "Empresa B")
    pessoas["admin_b"] = admin_b
    return {"empresa_a": empresa_a, "empresa_b": empresa_b, **pessoas}


# ------------------------------------------------------------------ login


def test_login_responde_como_me_e_registra_uma_sessao(client, tokens, banco):  # noqa: F811
    dono, _ = banco
    h, uid = novo_usuario(tokens, metodo="microsoft.com")
    for _ in range(3):
        r = client.post("/auth/login", headers=h)
        assert r.status_code == 200
    assert r.json() == client.get("/auth/me", headers=h).json()
    with dono.connect() as c:
        metodos = (
            c.execute(
                text("SELECT metodo FROM log_acesso WHERE firebase_uid = :u AND evento = 'login'"),
                {"u": uid},
            )
            .scalars()
            .all()
        )
    assert metodos == ["microsoft.com"]


def test_login_sem_token_e_401_e_ignora_senha_no_corpo(client, tokens):  # noqa: F811
    assert client.post("/auth/login", json={"email": "x@x.com", "senha": "1"}).status_code == 401


# ------------------------------------------------------------------ insumos


INSUMO = {"descricao": "Concreto fck 30 MPa", "unidade": "m³", "codigo": "CONC-30"}


def test_engenheiro_cadastra_insumo_e_todos_veem(client, equipe):  # noqa: F811
    r = client.post("/insumos", json=INSUMO, headers=equipe["engenheiro"])
    assert r.status_code == 201, r.text
    for quem in ("admin", "comercial", "engenheiro"):
        lista = client.get("/insumos", headers=equipe[quem]).json()
        assert [i["codigo"] for i in lista] == ["CONC-30"]


def test_comercial_nao_cadastra_insumo(client, equipe):  # noqa: F811
    assert client.post("/insumos", json=INSUMO, headers=equipe["comercial"]).status_code == 403


def test_custo_de_referencia_exige_preco_ver(client, equipe):  # noqa: F811
    com_custo = {**INSUMO, "custo_referencia": "577.28"}
    # engenheiro gerencia insumos, mas não vê preço: não grava custo
    assert client.post("/insumos", json=com_custo, headers=equipe["engenheiro"]).status_code == 403
    r = client.post("/insumos", json=com_custo, headers=equipe["admin"])
    assert r.status_code == 201
    iid = r.json()["id"]
    assert (
        client.get(f"/insumos/{iid}", headers=equipe["comercial"]).json()["custo_referencia"]
        == "577.2800"
    )
    assert (
        client.get(f"/insumos/{iid}", headers=equipe["engenheiro"]).json()["custo_referencia"]
        is None
    )


def test_codigo_duplicado_na_mesma_empresa_e_409(client, equipe):  # noqa: F811
    assert client.post("/insumos", json=INSUMO, headers=equipe["admin"]).status_code == 201
    assert client.post("/insumos", json=INSUMO, headers=equipe["admin"]).status_code == 409
    # outra empresa pode usar o mesmo código
    assert client.post("/insumos", json=INSUMO, headers=equipe["admin_b"]).status_code == 201


def test_insumo_isolado_por_empresa_pelo_rls(client, equipe):  # noqa: F811
    iid = client.post("/insumos", json=INSUMO, headers=equipe["admin"]).json()["id"]
    assert client.get("/insumos", headers=equipe["admin_b"]).json() == []
    assert client.get(f"/insumos/{iid}", headers=equipe["admin_b"]).status_code == 404
    r = client.patch(f"/insumos/{iid}", json={"codigo": "X"}, headers=equipe["admin_b"])
    assert r.status_code == 404


def test_busca_categoria_e_desativar(client, equipe):  # noqa: F811
    h = equipe["admin"]
    client.post("/insumos", json={**INSUMO, "codigo": None}, headers=h)
    eq = client.post(
        "/insumos",
        json={"descricao": "Retroescavadeira", "unidade": "h", "categoria": "equipamento"},
        headers=h,
    ).json()
    assert [
        i["descricao"] for i in client.get("/insumos", params={"q": "retro"}, headers=h).json()
    ] == ["Retroescavadeira"]
    assert len(client.get("/insumos", params={"categoria": "equipamento"}, headers=h).json()) == 1
    assert client.delete(f"/insumos/{eq['id']}", headers=h).status_code == 204
    assert [i["descricao"] for i in client.get("/insumos", headers=h).json()] == [
        "Concreto fck 30 MPa"
    ]


# ------------------------------------------------------------------ orçamentos

ITENS = [
    {"descricao": "Concreto fck 30", "unidade": "m³", "quantidade": "10", "custo_unitario": "500"},
    {"descricao": "Aço CA-50", "unidade": "kg", "quantidade": "800.5", "custo_unitario": "7.2"},
]


def _orc(client, h, **extra):  # noqa: F811
    corpo = {"titulo": "Armazém 5.000 t", "bdi_percentual": "10", "itens": ITENS, **extra}
    r = client.post("/orcamentos", json=corpo, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def test_comercial_cria_orcamento_com_codigo_total_e_bdi(client, equipe, banco):  # noqa: F811
    o = _orc(client, equipe["comercial"])
    assert o["codigo"].startswith("ORC-") and o["codigo"].endswith("-0001")
    assert o["status"] == "rascunho"
    assert [i["custo_total"] for i in o["itens"]] == ["5000.0000", "5763.6000"]
    assert o["total"] == "11839.96"  # (5000 + 5763,60) × 1,10
    o2 = _orc(client, equipe["comercial"])
    assert o2["codigo"].endswith("-0002")
    dono, _ = banco
    with dono.connect() as c:
        acao = c.execute(
            text(
                "SELECT acao FROM log_auditoria WHERE entidade = 'orcamento' AND entidade_id = :i"
            ),
            {"i": o["id"]},
        ).scalar_one()
    assert acao == "criar"


def test_engenheiro_ve_sem_custos_e_nao_cria(client, equipe):  # noqa: F811
    oid = _orc(client, equipe["comercial"])["id"]
    o = client.get(f"/orcamentos/{oid}", headers=equipe["engenheiro"]).json()
    assert o["custos_ocultos"] is True and o["total"] is None
    assert all(i["custo_unitario"] is None for i in o["itens"])
    r = client.post("/orcamentos", json={"titulo": "X"}, headers=equipe["engenheiro"])
    assert r.status_code == 403


def test_total_nulo_quando_falta_custo(client, equipe):  # noqa: F811
    itens = [ITENS[0], {"descricao": "Fôrma", "unidade": "m²", "quantidade": "30"}]
    o = _orc(client, equipe["admin"], itens=itens)
    assert o["total"] is None  # ausência nunca vira zero


def test_orcamento_isolado_por_empresa_pelo_rls(client, equipe):  # noqa: F811
    oid = _orc(client, equipe["admin"])["id"]
    assert client.get("/orcamentos", headers=equipe["admin_b"]).json() == []
    assert client.get(f"/orcamentos/{oid}", headers=equipe["admin_b"]).status_code == 404
    # cada empresa tem a própria numeração
    assert _orc(client, equipe["admin_b"])["codigo"].endswith("-0001")


def test_item_do_catalogo_e_insumo_de_outra_empresa(client, equipe):  # noqa: F811
    iid = client.post("/insumos", json=INSUMO, headers=equipe["admin"]).json()["id"]
    o = _orc(client, equipe["admin"], itens=[{"insumo_id": iid, "quantidade": "421.42"}])
    assert (o["itens"][0]["descricao"], o["itens"][0]["unidade"]) == ("Concreto fck 30 MPa", "m³")
    iid_b = client.post("/insumos", json=INSUMO, headers=equipe["admin_b"]).json()["id"]
    r = client.post(
        "/orcamentos",
        json={"titulo": "X", "itens": [{"insumo_id": iid_b, "quantidade": "1"}]},
        headers=equipe["admin"],
    )
    assert r.status_code == 422


def test_fluxo_de_validacao_humana(client, equipe):  # noqa: F811
    h = equipe["comercial"]
    o = _orc(client, h)
    oid, item = o["id"], o["itens"][0]["id"]
    r = client.patch(f"/orcamentos/{oid}", json={"status": "enviado"}, headers=h)
    assert r.status_code == 409  # rascunho não vai direto para enviado
    v = client.patch(f"/orcamentos/{oid}", json={"status": "validado"}, headers=h).json()
    assert v["status"] == "validado" and v["validado_por"] and v["validado_em"]
    # validado não aceita mudança de itens nem de dados
    assert (
        client.patch(
            f"/orcamentos/{oid}/itens/{item}", json={"quantidade": "1"}, headers=h
        ).status_code
        == 409
    )
    assert client.patch(f"/orcamentos/{oid}", json={"titulo": "Novo"}, headers=h).status_code == 409
    assert client.delete(f"/orcamentos/{oid}", headers=h).status_code == 409
    # reabrir limpa a validação
    r = client.patch(f"/orcamentos/{oid}", json={"status": "rascunho"}, headers=h).json()
    assert r["validado_por"] is None
    for st in ("validado", "enviado", "aprovado"):
        assert (
            client.patch(f"/orcamentos/{oid}", json={"status": st}, headers=h).json()["status"]
            == st
        )
    assert (
        client.patch(f"/orcamentos/{oid}", json={"status": "rascunho"}, headers=h).status_code
        == 409
    )  # aprovado é final


def test_editar_itens_recalcula_total(client, equipe):  # noqa: F811
    h = equipe["admin"]
    o = _orc(client, h, bdi_percentual=None)
    oid, item = o["id"], o["itens"][0]["id"]
    r = client.patch(f"/orcamentos/{oid}/itens/{item}", json={"quantidade": "20"}, headers=h)
    assert r.json()["total"] == "15763.60"
    r = client.post(
        f"/orcamentos/{oid}/itens",
        json={"descricao": "Lastro", "unidade": "m³", "quantidade": "2"},
        headers=h,
    )
    assert r.status_code == 201 and r.json()["total"] is None
    novo = r.json()["itens"][-1]["id"]
    r = client.delete(f"/orcamentos/{oid}/itens/{novo}", headers=h)
    assert len(r.json()["itens"]) == 2 and r.json()["total"] is not None


def test_excluir_rascunho_e_listar_por_status(client, equipe):  # noqa: F811
    h = equipe["admin"]
    a = _orc(client, h, titulo="A")["id"]
    b = _orc(client, h, titulo="B")["id"]
    client.patch(f"/orcamentos/{a}", json={"status": "validado"}, headers=h)
    assert [
        o["titulo"]
        for o in client.get("/orcamentos", params={"status": "validado"}, headers=h).json()
    ] == ["A"]
    assert client.delete(f"/orcamentos/{b}", headers=h).status_code == 204
    assert client.get(f"/orcamentos/{b}", headers=h).status_code == 404


def test_cliente_de_outra_empresa_e_422(client, equipe, banco):  # noqa: F811
    dono, _ = banco
    with dono.begin() as c:
        cliente_b = c.execute(
            text("INSERT INTO cliente (empresa_id, nome) VALUES (:e, 'Cliente B') RETURNING id"),
            {"e": equipe["empresa_b"]},
        ).scalar_one()
    r = client.post(
        "/orcamentos", json={"titulo": "X", "cliente_id": str(cliente_b)}, headers=equipe["admin"]
    )
    assert r.status_code == 422
