"""Login, materiais e orçamentos (dados alimentados pelo usuário).

Matriz do seed 0006: projeto:ver (todos), projeto:importar (admin, engenheiro),
orcamento:ver (todos), orcamento:criar (admin, comercial), preco:ver (admin, comercial).
"""

import uuid

from sqlalchemy import func, select

from app.models import LogAcesso, LogAuditoria, Usuario
from tests.conftest import auth

# ------------------------------------------------------------------ login


def test_login_sem_token_responde_401(client):
    assert client.post("/auth/login").status_code == 401


def test_login_cria_usuario_e_registra_uma_sessao(client, fb, db):
    tk = fb.token("tk-novo", "uid-novo", "Novo@Teste.com", name="Novo", provider="google.com")
    for _ in range(3):  # várias chamadas na mesma sessão do Firebase
        r = client.post("/auth/login", headers=auth(tk))
        assert r.status_code == 200
    corpo = r.json()
    assert corpo["email"] == "novo@teste.com"
    assert corpo["empresas"] == []  # o front mostra "Criar empresa"
    with db() as s:
        assert s.scalar(select(func.count()).select_from(Usuario)) == 1
        logs = s.scalars(select(LogAcesso).where(LogAcesso.evento == "login")).all()
        assert [(log.metodo, log.firebase_uid) for log in logs] == [("google.com", "uid-novo")]


def test_login_nao_aceita_senha_no_corpo(client, cenario):
    """A senha nunca passa pelo backend: o corpo é ignorado e o token manda."""
    r = client.post("/auth/login", json={"email": "x@x.com", "senha": "123"})
    assert r.status_code == 401
    r = client.post("/auth/login", headers=auth("tk-comercial_a"), json={"senha": "123"})
    assert r.status_code == 200
    assert r.json()["empresas"][0]["grupo"] == "comercial"


# ------------------------------------------------------------------ materiais


def _material(client, token="tk-engenheiro_a", **dados):
    corpo = {"descricao": "Concreto fck 30 MPa", "unidade": "m³", "categoria": "Concreto"}
    return client.post("/materiais", headers=auth(token), json={**corpo, **dados})


def test_engenheiro_cadastra_e_todos_listam(client, cenario):
    r = _material(client)
    assert r.status_code == 201
    assert r.json()["descricao"] == "Concreto fck 30 MPa"
    for tk in ("tk-admin_a", "tk-comercial_a", "tk-engenheiro_a"):
        lista = client.get("/materiais", headers=auth(tk)).json()
        assert [m["descricao"] for m in lista] == ["Concreto fck 30 MPa"]


def test_comercial_nao_cadastra_material(client, cenario, db):
    assert _material(client, "tk-comercial_a").status_code == 403
    with db() as s:
        motivos = s.scalars(select(LogAcesso.motivo).where(LogAcesso.evento == "acesso_negado"))
        assert "sem_permissao:projeto:importar" in list(motivos)


def test_material_duplicado_por_acento_ou_caixa_responde_409(client, cenario):
    assert _material(client, descricao="Fôrma de madeira", unidade="m²").status_code == 201
    r = _material(client, descricao="  FORMA   de Madeira ", unidade="m²")
    assert r.status_code == 409
    # mesma descrição com outra unidade é outro material
    assert _material(client, descricao="Fôrma de madeira", unidade="m³").status_code == 201


def test_busca_ignora_acento_e_caixa(client, cenario):
    _material(client, descricao="Armação aço CA-50", unidade="kg")
    _material(client, descricao="Concreto magro", unidade="m³")
    r = client.get("/materiais", headers=auth("tk-comercial_a"), params={"q": "ARMACAO"})
    assert [m["descricao"] for m in r.json()] == ["Armação aço CA-50"]


def test_material_isolado_por_empresa(client, cenario):
    mid = _material(client).json()["id"]
    assert client.get("/materiais", headers=auth("tk-admin_b")).json() == []
    assert client.get(f"/materiais/{mid}", headers=auth("tk-admin_b")).status_code == 404
    r = client.patch(f"/materiais/{mid}", headers=auth("tk-admin_b"), json={"codigo": "X"})
    assert r.status_code == 404


def test_header_de_outra_empresa_responde_403(client, cenario):
    """X-Empresa-Id de uma empresa da qual o usuário não é membro."""
    r = client.get("/materiais", headers=auth("tk-admin_a", cenario.empresa_b))
    assert r.status_code == 403


def test_editar_e_desativar_material_com_auditoria(client, cenario, db):
    mid = _material(client).json()["id"]
    r = client.patch(f"/materiais/{mid}", headers=auth("tk-admin_a"), json={"codigo": "CONC-30"})
    assert r.status_code == 200 and r.json()["codigo"] == "CONC-30"
    assert client.delete(f"/materiais/{mid}", headers=auth("tk-admin_a")).status_code == 204
    assert client.get("/materiais", headers=auth("tk-admin_a")).json() == []
    inativos = client.get(
        "/materiais", headers=auth("tk-admin_a"), params={"incluir_inativos": True}
    ).json()
    assert inativos[0]["ativo"] is False
    with db() as s:
        acoes = [
            a.acao
            for a in s.scalars(
                select(LogAuditoria)
                .where(LogAuditoria.entidade == "material")
                .order_by(LogAuditoria.id)
            )
        ]
    assert acoes == ["criar", "alterar", "alterar"]


def test_material_com_descricao_vazia_responde_422(client, cenario):
    assert _material(client, descricao="   ").status_code == 422


# ------------------------------------------------------------------ orçamentos

ITENS = [
    {"descricao": "Concreto fck 30", "unidade": "m³", "quantidade": "10", "custo_unitario": "500"},
    {"descricao": "Aço CA-50", "unidade": "kg", "quantidade": "800.5", "custo_unitario": "7.2"},
]


def _orcamento(client, token="tk-comercial_a", itens=ITENS, **extra):
    corpo = {"titulo": "Armazém 5.000 t", "descricao": "Pedido de teste", "itens": itens}
    return client.post("/orcamentos", headers=auth(token), json={**corpo, **extra})


def test_comercial_cria_orcamento_com_itens_e_total(client, cenario, db):
    r = _orcamento(client)
    assert r.status_code == 201
    o = r.json()
    assert o["status"] == "rascunho"
    assert o["autor"]["email"] == "comercial_a@teste.com"
    assert [float(i["custo_total"]) for i in o["itens"]] == [5000.0, 5763.6]
    assert float(o["total"]) == 10763.6
    assert o["custos_ocultos"] is False
    with db() as s:
        aud = s.scalar(select(LogAuditoria).where(LogAuditoria.entidade == "orcamento"))
        assert (aud.acao, aud.dados_depois["itens"]) == ("criar", 2)


def test_engenheiro_ve_orcamento_sem_custos(client, cenario):
    oid = _orcamento(client).json()["id"]
    o = client.get(f"/orcamentos/{oid}", headers=auth("tk-engenheiro_a")).json()
    assert o["custos_ocultos"] is True
    assert o["total"] is None
    assert all(i["custo_unitario"] is None and i["custo_total"] is None for i in o["itens"])
    assert [i["quantidade"] for i in o["itens"]] == ["10.0000", "800.5000"]


def test_engenheiro_nao_cria_orcamento(client, cenario):
    assert _orcamento(client, "tk-engenheiro_a", itens=[]).status_code == 403


def test_orcamento_isolado_por_empresa(client, cenario):
    oid = _orcamento(client).json()["id"]
    assert client.get("/orcamentos", headers=auth("tk-admin_b")).json() == []
    assert client.get(f"/orcamentos/{oid}", headers=auth("tk-admin_b")).status_code == 404
    assert client.delete(f"/orcamentos/{oid}", headers=auth("tk-admin_b")).status_code == 404


def test_total_fica_nulo_se_algum_item_nao_tem_custo(client, cenario):
    itens = [{**ITENS[0]}, {"descricao": "Fôrma", "unidade": "m²", "quantidade": "30"}]
    o = _orcamento(client, itens=itens).json()
    assert o["total"] is None  # nunca soma como se o custo ausente fosse zero
    assert o["itens"][1]["custo_unitario"] is None


def test_item_a_partir_do_catalogo(client, cenario):
    mid = _material(client, descricao="Telha trapezoidal", unidade="m²").json()["id"]
    o = _orcamento(client, itens=[{"material_id": mid, "quantidade": "1200"}]).json()
    assert (o["itens"][0]["descricao"], o["itens"][0]["unidade"]) == ("Telha trapezoidal", "m²")
    assert o["itens"][0]["material_id"] == mid


def test_material_de_outra_empresa_no_item_responde_422(client, cenario):
    mid_b = _material(client, "tk-admin_b").json()["id"]
    r = _orcamento(client, itens=[{"material_id": mid_b, "quantidade": "1"}])
    assert r.status_code == 422


def test_item_sem_descricao_nem_material_responde_422(client, cenario):
    assert _orcamento(client, itens=[{"quantidade": "1"}]).status_code == 422
    assert _orcamento(client, itens=[{**ITENS[0], "quantidade": "-1"}]).status_code == 422


def test_editar_itens_e_finalizar(client, cenario):
    h = auth("tk-comercial_a")
    o = _orcamento(client).json()
    oid, item = o["id"], o["itens"][0]["id"]

    r = client.post(
        f"/orcamentos/{oid}/itens",
        headers=h,
        json={"descricao": "Lastro", "unidade": "m³", "quantidade": "2"},
    )
    assert r.status_code == 201 and len(r.json()["itens"]) == 3
    r = client.patch(f"/orcamentos/{oid}/itens/{item}", headers=h, json={"quantidade": "12"})
    assert r.json()["itens"][0]["quantidade"] == "12.0000"
    r = client.delete(f"/orcamentos/{oid}/itens/{r.json()['itens'][2]['id']}", headers=h)
    assert len(r.json()["itens"]) == 2

    assert (
        client.patch(f"/orcamentos/{oid}", headers=h, json={"status": "finalizado"}).json()[
            "status"
        ]
        == "finalizado"
    )
    novo = {"descricao": "X", "unidade": "un", "quantidade": "1"}
    assert client.post(f"/orcamentos/{oid}/itens", headers=h, json=novo).status_code == 409
    assert (
        client.patch(
            f"/orcamentos/{oid}/itens/{item}", headers=h, json={"quantidade": "1"}
        ).status_code
        == 409
    )
    client.patch(f"/orcamentos/{oid}", headers=h, json={"status": "rascunho"})
    assert client.post(f"/orcamentos/{oid}/itens", headers=h, json=novo).status_code == 201


def test_status_invalido_responde_422(client, cenario):
    oid = _orcamento(client).json()["id"]
    r = client.patch(
        f"/orcamentos/{oid}", headers=auth("tk-comercial_a"), json={"status": "aprovado"}
    )
    assert r.status_code == 422


def test_listar_filtra_por_status_e_mostra_resumo(client, cenario):
    h = auth("tk-admin_a")
    a = _orcamento(client, titulo="A").json()["id"]
    _orcamento(client, titulo="B")
    client.patch(f"/orcamentos/{a}", headers=h, json={"status": "finalizado"})
    finalizados = client.get("/orcamentos", headers=h, params={"status": "finalizado"}).json()
    assert [(o["titulo"], o["quantidade_itens"]) for o in finalizados] == [("A", 2)]
    assert len(client.get("/orcamentos", headers=h).json()) == 2


def test_excluir_orcamento_audita_os_itens(client, cenario, db):
    oid = _orcamento(client).json()["id"]
    assert client.delete(f"/orcamentos/{oid}", headers=auth("tk-admin_a")).status_code == 204
    assert client.get(f"/orcamentos/{oid}", headers=auth("tk-admin_a")).status_code == 404
    with db() as s:
        aud = s.scalar(select(LogAuditoria).where(LogAuditoria.acao == "excluir"))
        assert aud.entidade == "orcamento" and len(aud.dados_antes["itens"]) == 2
        assert aud.usuario_id == cenario.admin_a


def test_id_inexistente_responde_404(client, cenario):
    falso = uuid.uuid4()
    assert client.get(f"/orcamentos/{falso}", headers=auth("tk-admin_a")).status_code == 404
    assert client.get(f"/materiais/{falso}", headers=auth("tk-admin_a")).status_code == 404


def test_ip_que_nao_e_endereco_vira_nulo():
    """Regressão: log_acesso.ip é inet no Postgres; 'testclient' ou socket davam erro 500."""
    from app.core.auth import _ip_valido

    assert _ip_valido("testclient") is None
    assert _ip_valido(None) is None
    assert _ip_valido("10.0.0.7") == "10.0.0.7"
    assert _ip_valido("::1") == "::1"
