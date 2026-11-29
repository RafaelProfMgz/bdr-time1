import uuid
from decimal import Decimal
from unittest.mock import Mock

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.db.tenant import fixar_contexto
from app.indexador_busca import CONFIG_INDICE, indexar_lote, preparar_indice
from app.models import (
    Documento,
    Fornecedor,
    Insumo,
    InsumoFornecedor,
    ItemBuscaPendente,
    ItemPlanilha,
    Obra,
    StatusDocumento,
)
from app.services.busca import buscar_itens, nome_parecido
from app.services.meili import Meili, MeiliErro


def _criar_documento(engine):
    empresa = uuid.uuid4()
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO empresa (id, nome, plano_id) "
                "SELECT :id, 'Busca', id FROM plano WHERE codigo = 'free'"
            ),
            {"id": empresa},
        )
    with Session(engine) as db:
        obra = Obra(empresa_id=empresa, nome="Obra de teste", tipologia="Galpão")
        db.add(obra)
        db.flush()
        documento = Documento(
            empresa_id=empresa,
            obra_id=obra.id,
            nome_arquivo="planilha.xlsx",
            revisao="01",
            s3_key=empresa.hex,
            sha256=empresa.hex,
            status=StatusDocumento.CONCLUIDO,
        )
        db.add(documento)
        db.flush()
        ids = (empresa, obra.id, documento.id)
        db.commit()
        return ids


def _criar_item(app, documento, linha, status):
    empresa_id, obra_id, documento_id = documento
    with Session(app, expire_on_commit=False) as db:
        fixar_contexto(db, empresa_id=empresa_id)
        item = ItemPlanilha(
            empresa_id=empresa_id,
            obra_id=obra_id,
            documento_id=documento_id,
            aba="Quantitativos",
            linha=linha,
            descricao="Concreto estrutural",
            quantidade=Decimal("12.3"),
            custo_total=Decimal("456"),
            status=status,
        )
        db.add(item)
        db.commit()
        return item.id


def test_busca_preserva_ranking_e_confere_empresa_e_revisao_no_postgres(banco, monkeypatch):
    dono, app = banco
    doc = _criar_documento(dono)
    empresa_id, obra_id, _ = doc
    aprovado = _criar_item(app, doc, 1, "aprovado")
    corrigido = _criar_item(app, doc, 2, "corrigido")
    pendente = _criar_item(app, doc, 3, "pendente")
    outro = _criar_item(app, _criar_documento(dono), 1, "aprovado")
    requisitar = Mock(
        return_value={
            "hits": [
                {"id": str(item_id)} for item_id in (outro, corrigido, pendente, aprovado, 999)
            ]
        }
    )
    monkeypatch.setattr(Meili, "requisicao", requisitar)

    with Session(app) as db:
        fixar_contexto(db, empresa_id=empresa_id)
        resultado = buscar_itens(db, empresa_id, "concreot", obra_id=obra_id, limite=4, offset=5)

    assert [item.id for item in resultado.itens] == [str(corrigido), str(aprovado)]
    assert resultado.proximo_offset == 9
    assert resultado.itens[0].nome_arquivo == "planilha.xlsx"
    assert resultado.itens[0].linha == 2
    assert resultado.itens[0].quantidade == Decimal("12.3")
    assert "custo_total" not in resultado.itens[0].model_dump()
    assert requisitar.call_args.args[2] == {
        "q": "concreot",
        "filter": [f'empresa_id = "{empresa_id}"', f"obra_id = {obra_id}"],
        "attributesToRetrieve": ["id"],
        "limit": 5,
        "offset": 5,
    }


def test_indexador_repete_lote_e_remove_item_quando_documento_e_superado(banco):
    dono, app = banco
    empresa_id, obra_id, documento_id = doc = _criar_documento(dono)
    with dono.begin() as conn:
        # A fixture compartilha o banco com as demais verificações.
        conn.execute(ItemBuscaPendente.__table__.delete())
    item_id = _criar_item(app, doc, 1, "pendente")
    meili = Mock(spec=Meili, caminho_indice="/indexes/itens")
    assert indexar_lote(dono, meili) == 0

    with Session(app) as db:
        fixar_contexto(db, empresa_id=empresa_id)
        db.get(ItemPlanilha, item_id).status = "aprovado"
        db.commit()
    meili.escrever.side_effect = MeiliErro("temporário")
    with pytest.raises(MeiliErro):
        indexar_lote(dono, meili)
    meili.escrever.side_effect = None
    assert indexar_lote(dono, meili) == 1
    meili.escrever.assert_called_with(
        "POST",
        "/indexes/itens/documents",
        [
            {
                "id": str(item_id),
                "empresa_id": str(empresa_id),
                "obra_id": obra_id,
                "descricao": "Concreto estrutural",
                "descricao_normalizada": None,
                "unidade": None,
                "quantidade": 12.3,
                "insumo_id": None,
                "insumo_codigo": None,
                "insumo_nome": None,
            }
        ],
    )

    with Session(app) as db:
        fixar_contexto(db, empresa_id=empresa_id)
        db.get(Documento, documento_id).status = StatusDocumento.SUPERADO
        db.commit()
    assert indexar_lote(dono, meili) == 1
    meili.escrever.assert_called_with(
        "POST", "/indexes/itens/documents/delete-batch", [str(item_id)]
    )
    assert indexar_lote(dono, meili) == 0


def test_indexador_recupera_itens_existentes_ao_criar_indice(banco):
    dono, app = banco
    doc = _criar_documento(dono)
    aprovado = _criar_item(app, doc, 1, "aprovado")
    pendente = _criar_item(app, doc, 2, "pendente")
    with dono.begin() as conn:
        conn.execute(ItemBuscaPendente.__table__.delete())
    meili = Mock(spec=Meili, indice="itens", caminho_indice="/indexes/itens")
    meili.requisicao.side_effect = [MeiliErro("ausente", nao_encontrado=True), {}]
    preparar_indice(dono, meili)
    with dono.connect() as conn:
        ids = conn.execute(select(ItemBuscaPendente.item_id)).scalars().all()
    assert aprovado in ids
    assert pendente not in ids
    meili.escrever.assert_any_call("POST", "/indexes", {"uid": "itens", "primaryKey": "id"})
    meili.escrever.assert_called_with("PATCH", "/indexes/itens/settings", CONFIG_INDICE)


def test_fila_de_busca_e_privada(banco):
    _, app = banco
    with app.connect() as conn, pytest.raises(DBAPIError):
        conn.execute(select(ItemBuscaPendente.id))


@pytest.mark.parametrize(
    ("termo", "esperado"),
    [
        ("Gerdau", True),
        ("gerdao", True),  # erro de digitação
        ("acos longos", True),  # sem acento e fora de ordem
        ("Ger", True),  # começo do nome
        ("Votorantim", False),
        ("Gerdau cimento", False),  # toda palavra do termo precisa bater
        ("ltda", False),  # só palavra genérica não casa nada
    ],
)
def test_nome_de_fornecedor_aproximado(termo, esperado):
    assert nome_parecido(termo, "Gerdau Aços Longos S.A. Ltda") is esperado


def _meili_de_quantidades(quantidades: dict[str, float], chamadas: list):
    def requisicao(_meili, metodo, caminho, dados=None):
        chamadas.append(dados)
        faixas = [f.split() for f in dados["filter"] if " TO " in f]
        hits = [
            i
            for i, qtd in quantidades.items()
            if all(float(a) <= qtd <= float(b) for _, a, _, b in faixas)
        ]
        return {"hits": [{"id": i} for i in hits[: dados["limit"]]]}

    return requisicao


def test_quantidade_aproximada_abre_a_faixa_ate_5_itens(banco, monkeypatch):
    _, app = banco
    empresa_id = uuid.uuid4()
    # Pede 100 m³; o acervo tem 60, 85, 110, 140, 190 e 900: a faixa para no fator 2.
    quantidades = {str(i): q for i, q in enumerate([60, 85, 110, 140, 190, 900], 1)}
    chamadas: list = []
    monkeypatch.setattr(Meili, "requisicao", _meili_de_quantidades(quantidades, chamadas))
    with Session(app) as db:
        fixar_contexto(db, empresa_id=empresa_id)
        r = buscar_itens(
            db, empresa_id, "concreto", obra_id=None, limite=20, offset=0, quantidade=100
        )
    assert r.fator_faixa == 2
    assert chamadas[-1]["filter"] == [f'empresa_id = "{empresa_id}"', "quantidade 50 TO 200"]
    assert chamadas[-1]["limit"] == 21  # a consulta da página usa a faixa escolhida
    assert [c["filter"][-1] for c in chamadas[:-1]] == [
        "quantidade 90.9091 TO 110",
        "quantidade 80 TO 125",
        "quantidade 66.6667 TO 150",
        "quantidade 50 TO 200",
    ]

    chamadas.clear()
    with Session(app) as db:
        fixar_contexto(db, empresa_id=empresa_id)
        r = buscar_itens(db, empresa_id, "concreto", obra_id=None, limite=20, offset=0)
    assert r.fator_faixa is None and len(chamadas) == 1  # sem quantidade: busca como antes


def test_fornecedor_aproximado_filtra_pelos_insumos_dele(banco, monkeypatch):
    dono, app = banco
    empresa_id, _, _ = _criar_documento(dono)
    with Session(dono, expire_on_commit=False) as db:
        gerdau = Fornecedor(empresa_id=empresa_id, razao_social="Gerdau Aços Longos S.A.")
        outro = Fornecedor(empresa_id=empresa_id, razao_social="Votorantim Cimentos")
        vergalhao = Insumo(empresa_id=empresa_id, descricao="Vergalhão CA-50", unidade="kg")
        cimento = Insumo(empresa_id=empresa_id, descricao="Cimento CP-II", unidade="sc")
        db.add_all([gerdau, outro, vergalhao, cimento])
        db.flush()
        db.add_all(
            [
                InsumoFornecedor(
                    empresa_id=empresa_id, insumo_id=vergalhao.id, fornecedor_id=gerdau.id, preco=1
                ),
                InsumoFornecedor(
                    empresa_id=empresa_id, insumo_id=cimento.id, fornecedor_id=outro.id, preco=1
                ),
            ]
        )
        db.commit()
    requisitar = Mock(return_value={"hits": []})
    monkeypatch.setattr(Meili, "requisicao", requisitar)
    with Session(app) as db:
        fixar_contexto(db, empresa_id=empresa_id)
        r = buscar_itens(
            db, empresa_id, "aço", obra_id=None, limite=5, offset=0, fornecedor="gerdao"
        )
        assert r.fornecedores == ["Gerdau Aços Longos S.A."]
        assert requisitar.call_args.args[2]["filter"][-1] == f'insumo_id IN ["{vergalhao.id}"]'

        requisitar.reset_mock()
        r = buscar_itens(db, empresa_id, "aço", obra_id=None, limite=5, offset=0, fornecedor="xyz")
        assert (r.itens, r.fornecedores) == ([], [])
        requisitar.assert_not_called()  # nenhum fornecedor parecido: nem consulta o Meilisearch
