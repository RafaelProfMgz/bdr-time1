"""Índice de busca do histórico: documentos sem dinheiro e filtro de revisão. Dados inventados."""

import uuid
from decimal import Decimal
from types import SimpleNamespace

from app.indexar_historico import _documentos
from app.services import busca

# Fixo: um uuid4 aleatório pode conter "612" e confundir a checagem de valores.
EMPRESA = uuid.UUID("00000000-0000-4000-8000-000000000001")


def _registro(**kw):
    base = {"id": 7, "empresa_id": EMPRESA, "documento_id": 3, "aba": "Orçamento", "linha": 12}
    return SimpleNamespace(**(base | kw))


def test_item_de_orcamento_indexa_texto_sem_valores():
    r = _registro(
        obra_id=900, status="pendente", descricao="Concreto fck 30", unidade="m³", item="1.1.1",
        codigo_gc="501", fonte="orcamento", memorial_parametro="Comprimento", memorial_texto=None,
        custo_unitario=Decimal("612.34"), venda_total=Decimal("98765.43"),
    )  # fmt: skip
    (doc,) = _documentos("orcamento_planilha_item", [(r, "orcamento.xlsx")])
    assert doc["id"] == "orcamento_planilha_item-7" and doc["status"] == "pendente"
    assert doc["titulo"] == "Concreto fck 30" and doc["codigo"] == "1.1.1 · 501"
    assert doc["empresa_id"] == str(EMPRESA) and doc["obra_id"] == 900
    pesquisavel = " ".join(str(doc[c]) for c in ("titulo", "texto", "codigo"))
    assert "612" not in pesquisavel and "98765" not in pesquisavel  # dinheiro fica fora


def test_linha_bruta_so_leva_celulas_de_texto():
    r = _registro(obra_id=None, valores=["Seguro da obra", 40000, "vb", 1, None])
    (doc,) = _documentos("planilha_linha", [(r, "po.xlsb")])
    assert doc["status"] == "bruto"
    assert doc["texto"] == "Seguro da obra · vb"
    assert "40000" not in " ".join(str(doc[c]) for c in ("titulo", "texto", "codigo"))


class _MeiliFalso:
    def __init__(self, *args):
        self.caminho_indice = "/indexes/x"
        self.chamadas = []

    def requisicao(self, metodo, caminho, dados):
        _MeiliFalso.ultima = dados
        return {"hits": [], "estimatedTotalHits": 0}


def test_busca_sem_pendentes_filtra_so_revisados(monkeypatch):
    monkeypatch.setattr(busca, "Meili", _MeiliFalso)
    busca.buscar_historico(
        EMPRESA, "concreto", tipo=None, obra_id=None, incluir_pendentes=False, limite=5, offset=0
    )
    assert f'empresa_id = "{EMPRESA}"' in _MeiliFalso.ultima["filter"]
    assert "status IN [aprovado, corrigido]" in _MeiliFalso.ultima["filter"]

    busca.buscar_historico(
        EMPRESA, "concreto", tipo="armazem_graneleiro", obra_id=9, incluir_pendentes=True,
        limite=5, offset=0,
    )  # fmt: skip
    filtros = _MeiliFalso.ultima["filter"]
    assert not any(f.startswith("status") for f in filtros)
    assert 'tipo = "armazem_graneleiro"' in filtros and "obra_id = 9" in filtros
