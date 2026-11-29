"""Histórico, preços e arquivos com Postgres de verdade (fixture `banco`). Dados inventados.

As sessões usam o usuário do app (sujeito ao RLS), como a API em produção. O S3 é simulado.
"""

import uuid
from decimal import Decimal

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.tenant import fixar_contexto
from app.importar_planilhas_gestao import Extraido, Obras, Resumo, _documento, extrair, gravar
from app.schemas.historico import NovoArquivo
from app.services import arquivos, historico

SHA = "a" * 64


@pytest.fixture(scope="module")
def dados(banco, tmp_path_factory):
    """Duas empresas; a A recebe um armazém, uma obra e um fornecedor inventados."""
    dono, _ = banco
    a, b, usuario = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    with dono.begin() as c:
        plano = c.execute(text("SELECT id FROM plano WHERE codigo = 'free'")).scalar_one()
        for emp, nome in ((a, "A"), (b, "B")):
            c.execute(
                text("INSERT INTO empresa (id, nome, plano_id) VALUES (:i, :n, :p)"),
                {"i": emp, "n": nome, "p": plano},
            )
        c.execute(
            text("INSERT INTO usuario (id, firebase_uid, email) VALUES (:i, 'uid-x', 'x@ex.com')"),
            {"i": usuario},
        )
        fornecedor = c.execute(
            text(
                "INSERT INTO fornecedor (empresa_id, razao_social) VALUES (:e, 'Fornecedor Ficto')"
                " RETURNING id"
            ),
            {"e": a},
        ).scalar_one()
    planilha = tmp_path_factory.mktemp("pl") / "historico.xlsx"
    planilha.write_bytes(b"conteudo inventado")
    abas = {
        "Histórico Geral": [
            (1, ("OBRA", "STATUS", "CLASSE CUSTO", "ÁREA CONSTRUÍDA")),
            (2, ("900 - OBRA FICTA", "Finalizada", "Armazenagem", 1000.0)),
        ],
        "Materiais": [
            (1, ("Centro de Custo", "Materiais", "R$/un", "un", "Qtd.", "Custo Orçado")),
            (2, (601, "Aço fictício CA-50", 6.5, "kg", 100.0, 650.0)),
        ],
        "Armazéns Graneleiros": [
            (1, ("ARMAZENS", None, None, None, "ESTACAS")),
            (2, ("Ano", "Obra", "Vão", "Capacidade", "Tipo de Estaca")),
            (3, (2021, "900 - OBRA FICTA AZ 01", 40, 50000, "Hélice")),
        ],
    }
    with Session(dono) as db:
        fixar_contexto(db, empresa_id=a)
        resumo = Resumo()
        doc = _documento(db, a, planilha, resumo)
        ext: Extraido = extrair(abas)
        gravar(db, a, doc, ext, Obras(db, a, resumo), resumo)
        db.commit()
        obra_id = db.execute(text("SELECT id FROM obra WHERE codigo = '900'")).scalar_one()
    return {"a": a, "b": b, "usuario": usuario, "obra": obra_id, "fornecedor": fornecedor}


def _sessao(banco, empresa):
    _, app = banco
    db = Session(app)
    fixar_contexto(db, empresa_id=empresa)
    return db


def test_armazem_com_parametros_e_obra(banco, dados):
    with _sessao(banco, dados["a"]) as db:
        (arm,) = historico.listar_armazens(db, dados["a"])
        assert arm.obra_id == dados["obra"] and arm.vao == Decimal("40")
        assert arm.status == "pendente" and arm.origem.aba == "Armazéns Graneleiros"
        det = historico.detalhar_armazem(db, dados["a"], arm.id)
        estaca = next(p for p in det.parametros if p.indicador == "Tipo de Estaca")
        assert estaca.grupo == "ESTACAS" and estaca.valor_texto == "Hélice"
    with _sessao(banco, dados["b"]) as db:  # outra empresa não enxerga
        assert historico.listar_armazens(db, dados["b"]) == []


def test_historico_da_obra_sem_preco_nao_traz_custos(banco, dados):
    with _sessao(banco, dados["a"]) as db:
        h = historico.historico_da_obra(db, dados["a"], dados["obra"], pode_ver_precos=False)
        area = next(i for i in h.indicadores if i.indicador == "ÁREA CONSTRUÍDA")
        assert area.valor == Decimal("1000.0") and area.origem.coluna == 4
        assert h.custos == [] and h.pode_ver_precos is False


def _novo(dados, **kw) -> NovoArquivo:
    base = {
        "nome_arquivo": "planta.pdf",
        "tamanho_bytes": 10,
        "sha256": SHA,
        "content_type": "application/pdf",
        "entidade": "obra",
        "entidade_id": str(dados["obra"]),
    }
    return NovoArquivo(**(base | kw))


def test_arquivo_envio_confirmacao_e_reuso(banco, dados, monkeypatch):
    monkeypatch.setattr(arquivos.aws, "presigned_put_url", lambda k, ct: f"https://s3/put/{k}")
    monkeypatch.setattr(arquivos.aws, "presigned_get_url", lambda k, e: f"https://s3/get/{k}")
    a = dados["a"]
    with _sessao(banco, a) as db:
        criado = arquivos.registrar(db, a, dados["usuario"], _novo(dados))
        assert criado.upload_url.startswith("https://s3/put/empresas/")
        assert criado.arquivo.status == "na_fila" and not criado.ja_existia
        doc_id = criado.arquivo.id

        monkeypatch.setattr(arquivos.aws, "tamanho_no_s3", lambda k: None)
        with pytest.raises(arquivos.EnvioIncompleto):
            arquivos.confirmar(db, a, doc_id)
        monkeypatch.setattr(arquivos.aws, "tamanho_no_s3", lambda k: 10)
        assert arquivos.confirmar(db, a, doc_id).status == "concluido"
        assert arquivos.url_de_leitura(db, a, doc_id).url.startswith("https://s3/get/")

        # Mesmo conteúdo para o fornecedor: reaproveita o arquivo, sem novo envio.
        outro = arquivos.registrar(
            db, a, dados["usuario"],
            _novo(dados, entidade="fornecedor", entidade_id=str(dados["fornecedor"])),
        )  # fmt: skip
        assert outro.ja_existia and outro.upload_url is None and outro.arquivo.id == doc_id
        assert [x.id for x in arquivos.listar(db, a, "obra", str(dados["obra"]))] == [doc_id]
        (forn,) = historico.listar_fornecedores(db, a)
        assert forn.n_arquivos == 1


def test_arquivo_nao_vincula_entidade_de_outra_empresa(banco, dados):
    with _sessao(banco, dados["b"]) as db, pytest.raises(arquivos.EntidadeInexistente):
        arquivos.registrar(db, dados["b"], dados["usuario"], _novo(dados, sha256="b" * 64))


def test_vinculo_exige_exatamente_uma_entidade(banco, dados):
    with _sessao(banco, dados["a"]) as db, pytest.raises(IntegrityError):
        doc = db.execute(text("SELECT id FROM documento LIMIT 1")).scalar_one()
        db.execute(
            text("INSERT INTO documento_vinculo (empresa_id, documento_id) VALUES (:e, :d)"),
            {"e": dados["a"], "d": doc},
        )


def test_precos_juntam_planilha_e_fornecedor(banco, dados):
    with _sessao(banco, dados["a"]) as db:
        pagina = historico.listar_precos(db, dados["a"], None, None, 50, 0)
        assert pagina.total == len(pagina.itens)


def test_preco_detalhe_e_revisao_com_auditoria(banco, dados):
    from app.schemas.historico import CorrecaoPreco, RevisaoPreco

    a, u = dados["a"], dados["usuario"]
    with _sessao(banco, a) as db:
        pagina = historico.listar_precos(db, a, "aço fictício", None, 10, 0)
        (preco,) = [p for p in pagina.itens if p.fonte == "planilha"]
        det = historico.detalhar_preco(db, a, preco.id)
        celulas = {c.cabecalho: c.valor for c in det.linha_planilha}
        assert celulas["R$/un"] == 6.5 and celulas["Materiais"] == "Aço fictício CA-50"
        assert det.status == "pendente" and det.revisoes == []

        with pytest.raises(historico.RevisaoInvalida):  # corrigir exige justificativa
            historico.revisar_preco(db, a, u, preco.id, RevisaoPreco(acao="corrigir"))
        with pytest.raises(historico.RevisaoInvalida):  # e algum valor diferente
            historico.revisar_preco(
                db, a, u, preco.id,
                RevisaoPreco(acao="corrigir", justificativa="sem mudança",
                             correcao=CorrecaoPreco(preco_unitario=Decimal("6.5"))),
            )  # fmt: skip
        db.rollback()

        r = historico.revisar_preco(
            db, a, u, preco.id,
            RevisaoPreco(acao="corrigir", justificativa="preço conferido na nota",
                         correcao=CorrecaoPreco(preco_unitario=Decimal("7.10"))),
        )  # fmt: skip
        assert r.status == "corrigido" and r.preco_unitario == Decimal("7.10")
        (rev,) = r.revisoes
        assert rev.acao == "corrigir" and rev.justificativa == "preço conferido na nota"
        assert rev.antes["preco_unitario"] == "6.5000" and rev.depois["preco_unitario"] == "7.10"

        r = historico.revisar_preco(db, a, u, preco.id, RevisaoPreco(acao="aprovar"))
        assert r.status == "aprovado" and len(r.revisoes) == 2
    with _sessao(banco, dados["b"]) as db, pytest.raises(historico.PrecoInexistente):
        historico.detalhar_preco(db, dados["b"], preco.id)  # outra empresa não vê


def test_cadastro_de_fornecedor(banco, dados):
    from app.schemas.historico import NovoFornecedor

    a, u = dados["a"], dados["usuario"]
    with _sessao(banco, a) as db:
        with pytest.raises(historico.CnpjInvalido):
            invalido = NovoFornecedor(razao_social="Ficto", cnpj="11.222.333/0001-82")
            historico.criar_fornecedor(db, a, u, invalido)
        f = historico.criar_fornecedor(
            db, a, u,
            NovoFornecedor(razao_social="Fornecedor Teste", cnpj="11.222.333/0001-81", uf="MT"),
        )  # fmt: skip
        assert f.cnpj == "11222333000181" and f.uf == "MT" and f.n_insumos == 0
        with pytest.raises(historico.FornecedorDuplicado):
            historico.criar_fornecedor(
                db, a, u, NovoFornecedor(razao_social="Outro", cnpj="11222333000181")
            )
        sem_cnpj = historico.criar_fornecedor(db, a, u, NovoFornecedor(razao_social="Sem CNPJ"))
        assert sem_cnpj.cnpj is None
