"""Promoção do histórico para a base consultável e aprovação em lote. Dados inventados."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.tenant import fixar_contexto
from app.historico_consulta import aprovar, geometria_confere, promover
from app.importar_planilhas_gestao import Obras, Resumo, _documento, extrair, gravar
from app.services import acervo, historico

ABAS = {
    "Histórico Geral": [
        (1, ("OBRA", "STATUS", "CLASSE CUSTO", "ÁREA CONSTRUÍDA", "CAPACIDADE\nTONELADAS")),
        (2, ("910 - OBRA FICTA", "Finalizada", "Armazenagem", 2000.0, 30000.0)),
        (3, ("911 - OUTRA FICTA", "Em andamento", "Armazenagem", 0, 0)),
    ],
    "Quantitativos Globais": [
        (1, ("Nº OBRA", "OBRA ", "STATUS", "CONCRETO M³ ORÇ", "CUSTO ORÇADO")),
        (2, (910, "910 - OBRA FICTA", "Encerrada", 1500.0, 9_000_000.0)),
    ],
    # COP sem a coluna Nível (como o 729): serviço = linha com quantidade orçada.
    "Relatório R01": [
        (4, ("Obra", "910 OBRA FICTA")),
        (
            8,
            (
                "Unidade Construtiva",
                "Etapa",
                "Item",
                "Descrição Serviço",
                "Código GC",
                "Un.",
                "Qtd Orçado",
            ),
        ),  # fmt: skip
        (9, ("GALPÃO", None, "1.1", "FUNDAÇÕES", None, None, None)),
        (10, ("GALPÃO", "Fundações", "1.1.1.1.1", "Concreto fck 30", 501, "m³", 12.0)),
    ],
    "Orçamento": [
        (
            1,
            (
                "Memorial de Cálculo",
                None,
                10,
                0,
                "Item",
                "Descrição",
                "Qtde",
                "un",
                "Custo unit insumo",
                "Material",
            ),
        ),  # fmt: skip
        (
            2,
            (
                "Área do galpão",
                "m²",
                2000,
                4,
                "1.1.1.1",
                "Concreto fck 30",
                12.0,
                "m³",
                600.0,
                7200.0,
            ),
        ),  # fmt: skip
    ],
    "Armazéns Graneleiros": [
        (1, ("ARMAZENS", None, None, None, None, "ESTACAS")),
        (2, ("Ano", "Obra", "Vão", "Comp", "Área", "Tipo de Estaca")),
        (3, (2021, "910 - OBRA FICTA AZ 01", 40, 50, 2000, "Hélice Contínua")),
        (4, (2022, "911 - OUTRA FICTA AZ 01", 30, 60, 1800, "Trado Mecânico")),
        (5, (2022, "911 - OUTRA FICTA AZ 02", 40, 60, 9999, "Hélice Contínua")),
    ],
}


@pytest.fixture(scope="module")
def cenario(banco, tmp_path_factory):
    dono, _ = banco
    empresa, usuario = uuid.uuid4(), uuid.uuid4()
    with dono.begin() as c:
        plano = c.execute(text("SELECT id FROM plano WHERE codigo = 'free'")).scalar_one()
        c.execute(
            text("INSERT INTO empresa (id, nome, plano_id) VALUES (:i, 'C', :p)"),
            {"i": empresa, "p": plano},
        )
        c.execute(
            text("INSERT INTO usuario (id, firebase_uid, email) VALUES (:i, 'uid-c', 'c@ex.com')"),
            {"i": usuario},
        )
    planilha = tmp_path_factory.mktemp("hc") / "gestao.xlsx"
    planilha.write_bytes(b"outro conteudo inventado")
    with Session(dono) as db:
        fixar_contexto(db, empresa_id=empresa)
        resumo = Resumo()
        doc = _documento(db, empresa, planilha, resumo)
        gravar(db, empresa, doc, extrair(ABAS), Obras(db, empresa, resumo), resumo)
        db.commit()
        obras = dict(db.execute(text("SELECT codigo, id FROM obra WHERE empresa_id = :e"),
                                {"e": empresa}).all())  # fmt: skip
    return {"empresa": empresa, "usuario": usuario, "obras": obras, "dono": dono}


def test_geometria_confere():
    assert geometria_confere(40, 50, 2000)
    assert geometria_confere(40, 50, 2010)  # até 1%
    assert not geometria_confere(40, 60, 9999)
    assert not geometria_confere(None, 50, 2000)


def test_promover_so_o_que_e_coerente_e_sem_duplicar(cenario):
    e = cenario["empresa"]
    with Session(cenario["dono"]) as db:
        fixar_contexto(db, empresa_id=e)
        contagem = promover(db, e)
        assert contagem["campo_extraido"] > 0
        assert contagem["item_planilha"] == 1  # só a linha com quantidade, não o título
        db.commit()
        assert promover(db, e)["campo_extraido"] == 0  # idempotente
        db.commit()
        campos = {
            (cod, campo): valor
            for cod, campo, valor in db.execute(
                text(
                    "SELECT o.codigo, c.campo, c.valor FROM campo_extraido c "
                    "JOIN obra o ON o.id = c.obra_id WHERE c.empresa_id = :e"
                ),
                {"e": e},
            )
        }
    assert campos[("910", "largura")] == "40" and campos[("910", "comprimento")] == "50"
    assert campos[("910", "fundacao")] == "Hélice Contínua"
    assert campos[("910", "capacidade")] == "30000" and campos[("910", "area_total")] == "2000"
    # 911: geometria do AZ 02 não confere; estacas diferentes entre armazéns; zeros não entram.
    assert not any(cod == "911" for cod, _ in campos)


def test_nada_consultavel_antes_de_aprovar(cenario):
    e, obra = cenario["empresa"], cenario["obras"]["910"]
    with Session(cenario["dono"]) as db:
        fixar_contexto(db, empresa_id=e)
        (ref,) = acervo.listar_referencias(db, e, ids=[obra])
        assert ref.largura is None and ref.capacidade is None
        assert historico.contexto_tecnico(db, e, [obra]) == {}


def test_aprovar_libera_para_sklearn_e_ia_sem_dinheiro(cenario):
    e, obra, u = cenario["empresa"], cenario["obras"]["910"], cenario["usuario"]
    with Session(cenario["dono"]) as db:
        fixar_contexto(db, empresa_id=e)
        for aba in ("Armazéns Graneleiros", "Histórico Geral", "Quantitativos Globais"):
            aprovar(db, e, u, aba, None)
        db.commit()
        (ref,) = acervo.listar_referencias(db, e, ids=[obra])
        assert (ref.largura, ref.comprimento, ref.capacidade) == (40, 50, 30000)
        assert ref.fundacao == "Hélice Contínua" and ref.area_m2 == 2000
        ctx = historico.contexto_tecnico(db, e, [obra])[obra]
        assert ctx["indicadores"]["Concreto orçado (m³)"]["valor"] == 1500.0
        assert "Capacidade (t)" in ctx["indicadores"]
        assert not any("custo" in k.lower() for k in ctx["indicadores"])  # sem dinheiro
        assert ctx["armazens"][0]["tipo_estaca"] == "Hélice Contínua"
        revisor = db.execute(
            text("SELECT DISTINCT revisado_por FROM campo_extraido WHERE empresa_id = :e"),
            {"e": e},
        ).scalar_one()
        assert revisor == u


def test_abas_da_obra_contagens_orcamento_e_preco(cenario):
    e, obra = cenario["empresa"], cenario["obras"]["910"]
    with Session(cenario["dono"]) as db:
        fixar_contexto(db, empresa_id=e)
        h = historico.historico_da_obra(db, e, obra, pode_ver_precos=False)
        assert h.contagens.orcamento == 1 and h.contagens.quantitativos == 2
        assert h.contagens.armazens == 1 and len(h.armazens) == 1
        com = historico.orcamento_da_obra(db, e, obra, "orcamento", True, None, 10, 0)
        (linha,) = com.itens
        assert linha.memorial_parametro == "Área do galpão" and linha.memorial_unidade == "m²"
        assert linha.custo_unitario == 600 and linha.material == 7200
        sem = historico.orcamento_da_obra(db, e, obra, "orcamento", False, None, 10, 0)
        assert sem.itens[0].quantidade == 12 and sem.itens[0].custo_unitario is None
        assert sem.itens[0].material is None and sem.pode_ver_precos is False
        assert historico.orcamento_da_obra(db, e, obra, "orcamento", True, "aço", 10, 0).total == 0
