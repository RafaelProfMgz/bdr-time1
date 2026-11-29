"""Reindexação completa: esvazia, marca tudo e processa até não sobrar pendência."""

from unittest.mock import Mock

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.indexador_busca import (
    CONFIG_INDICE,
    CONFIG_INDICE_OBRAS,
    CONFIG_INDICE_ORCAMENTOS,
    CONFIG_INDICE_TEXTOS,
    indexar_alterados,
)
from app.indexar_tudo import Indices, indexar_tudo, pendentes
from app.models import (
    CampoExtraido,
    Documento,
    DocumentoTexto,
    ItemBuscaPendente,
    Obra,
    Orcamento,
    OrcamentoItem,
)
from app.services.meili import Meili
from tests.test_busca import _criar_documento, _criar_item


def _meili(indice: str, config: dict) -> Mock:
    meili = Mock(spec=Meili, indice=indice, caminho_indice=f"/indexes/{indice}")

    def requisicao(metodo, caminho, dados=None):  # noqa: ARG001
        return config if caminho.endswith("/settings") else {"primaryKey": "id"}

    meili.requisicao.side_effect = requisicao
    return meili


def _enviados(meili: Mock, caminho: str) -> list[dict]:
    return [
        doc
        for chamada in meili.escrever.call_args_list
        if chamada.args[:2] == ("POST", caminho)
        for doc in chamada.args[2]
    ]


def test_indexar_tudo_reconstroi_itens_e_textos(banco):
    dono, app = banco
    empresa_id, obra_id, documento_id = doc = _criar_documento(dono)
    aprovado = _criar_item(app, doc, 1, "aprovado")
    pendente = _criar_item(app, doc, 2, "pendente")
    with Session(dono) as db:
        documento = db.get(Documento, documento_id)
        documento.metadados = {
            "leitura": {"em": "2026-01-01T00:00:00+00:00"},
            "texto_indexado": "x",
        }
        db.add(
            DocumentoTexto(
                empresa_id=empresa_id,
                obra_id=obra_id,
                documento_id=documento_id,
                parte=1,
                pagina=1,
                metodo="pdf",
                texto="Memorial com estaca hélice contínua",
            )
        )
        db.commit()
    with dono.begin() as conn:
        conn.execute(ItemBuscaPendente.__table__.delete())

    itens = _meili("itens", CONFIG_INDICE)
    textos = _meili("itens_textos", CONFIG_INDICE_TEXTOS)
    obras = _meili("itens_obras", CONFIG_INDICE_OBRAS)
    orcamentos = _meili("itens_orcamentos", CONFIG_INDICE_ORCAMENTOS)
    t = indexar_tudo(dono, Indices(itens, textos, obras, orcamentos))

    itens.escrever.assert_any_call("DELETE", "/indexes/itens/documents", None)
    textos.escrever.assert_any_call("DELETE", "/indexes/itens_textos/documents", None)
    ids_itens = {d["id"] for d in _enviados(itens, "/indexes/itens/documents")}
    assert str(aprovado) in ids_itens
    assert str(pendente) not in ids_itens  # só o revisado entra
    trechos = _enviados(textos, "/indexes/itens_textos/documents")
    assert any(d["documento_id"] == documento_id for d in trechos)
    assert obra_id in {d["id"] for d in _enviados(obras, "/indexes/itens_obras/documents")}
    assert t.marcados["itens"] >= 1 and t.marcados["textos"] >= 1 and t.marcados["obras"] >= 1
    assert not any(pendentes(dono).values())
    with Session(dono) as db:
        meta = db.scalar(select(Documento.metadados).where(Documento.id == documento_id))
    assert meta["texto_indexado"] == meta["leitura"]["em"]


def test_orcamento_salvo_e_indexado_e_reindexado_quando_muda(banco):
    dono, _ = banco
    empresa_id, obra_id, _ = _criar_documento(dono)
    with Session(dono) as db:
        orcamento = Orcamento(
            empresa_id=empresa_id,
            codigo="ORC-TESTE-0001",
            titulo="Armazém com silo",
            pedido_texto="Armazém graneleiro de 3.000 m²",
        )
        db.add(orcamento)
        db.flush()
        db.add(
            OrcamentoItem(
                empresa_id=empresa_id,
                orcamento_id=orcamento.id,
                ordem=1,
                descricao="Concreto fck 30",
                unidade="m³",
                quantidade=10,
                estatistica="mediana",
            )
        )
        db.commit()
        orcamento_id = orcamento.id

    meili = _meili("itens_orcamentos", CONFIG_INDICE_ORCAMENTOS)
    while indexar_alterados(dono, meili, "orcamento"):
        pass
    enviados = {d["id"]: d for d in _enviados(meili, "/indexes/itens_orcamentos/documents")}
    doc = enviados[str(orcamento_id)]
    assert doc["empresa_id"] == str(empresa_id)
    assert doc["codigo"] == "ORC-TESTE-0001"
    assert doc["itens"] == ["Concreto fck 30"]
    assert isinstance(doc["criado_em"], int)
    assert indexar_alterados(dono, meili, "orcamento") == 0  # nada mudou: nada a indexar

    with Session(dono) as db:
        db.get(Orcamento, orcamento_id).titulo = "Armazém com silo (revisto)"
        db.commit()
    meili.escrever.reset_mock()
    assert indexar_alterados(dono, meili, "orcamento") == 1
    (reenviado,) = _enviados(meili, "/indexes/itens_orcamentos/documents")
    assert reenviado["titulo"] == "Armazém com silo (revisto)"

    obras = _meili("itens_obras", CONFIG_INDICE_OBRAS)
    while indexar_alterados(dono, obras, "obra"):
        pass
    obra = next(d for d in _enviados(obras, "/indexes/itens_obras/documents") if d["id"] == obra_id)
    assert obra["tipologia"] == "Galpão"
    with Session(dono) as db:
        assert db.get(Obra, obra_id).indexado_em is not None


def test_obra_indexada_leva_so_medidas_revisadas(banco):
    dono, _ = banco
    empresa_id, obra_id, documento_id = _criar_documento(dono)
    with Session(dono) as db:
        db.get(Obra, obra_id).area_m2 = 4800
        for campo, valor, status in [
            ("capacidade", "60.000,5", "aprovado"),
            ("altura", "12", "pendente"),
            ("largura", "não identificado", "aprovado"),
        ]:
            db.add(
                CampoExtraido(
                    empresa_id=empresa_id,
                    obra_id=obra_id,
                    documento_id=documento_id,
                    campo=campo,
                    valor=valor,
                    status=status,
                )
            )
        db.commit()
    obras = _meili("itens_obras", CONFIG_INDICE_OBRAS)
    while indexar_alterados(dono, obras, "obra"):
        pass
    doc = next(d for d in _enviados(obras, "/indexes/itens_obras/documents") if d["id"] == obra_id)
    assert doc["area"] == 4800.0
    assert doc["capacidade"] == 60000.5
    assert "altura" not in doc  # pendente de revisão: não entra
    assert doc["largura"] is None  # texto que não é número: sem valor, nunca estimado
    assert "area_m2" not in doc
    assert {"area", "capacidade", "altura"} <= set(CONFIG_INDICE_OBRAS["filterableAttributes"])
