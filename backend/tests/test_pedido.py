"""Leitura do arquivo do pedido e transcrição do áudio (Whisper mockado)."""

import io

import pytest
from openpyxl import Workbook

from app.services import pedido
from app.services.pedido import ArquivoInvalido, ler_arquivo
from tests.test_auth_api import client, criar_empresa, novo_usuario, tokens  # noqa: F401


def test_le_txt_e_md_em_utf8_e_cp1252():
    assert ler_arquivo("pedido.txt", "Armazém de 4.800 m²".encode()) == "Armazém de 4.800 m²"
    assert ler_arquivo("PEDIDO.MD", "# Silo metálico".encode("cp1252")) == "# Silo metálico"


def test_le_csv_com_ponto_e_virgula():
    texto = ler_arquivo("itens.csv", "descricao;un;qtd\nConcreto;m³;120\n;;\n".encode())
    assert texto == "descricao | un | qtd\nConcreto | m³ | 120"


def test_le_xlsx_por_aba():
    livro = Workbook()
    aba = livro.active
    aba.title = "Pedido"
    aba.append(["Área", 4800, None])
    aba.append([None, None, None])
    aba.append(["Capacidade", "60 mil t"])
    saida = io.BytesIO()
    livro.save(saida)
    assert ler_arquivo("pedido.xlsx", saida.getvalue()) == (
        "## Aba Pedido\nÁrea | 4800\nCapacidade | 60 mil t"
    )


@pytest.mark.parametrize(
    ("nome", "conteudo", "mensagem"),
    [
        ("pedido.docx", b"x", "Formato .docx"),
        ("sem-extensao", b"x", "desconhecido"),
        ("vazio.txt", b"   ", "vazio"),
        ("grande.txt", b"x" * (pedido.TAMANHO_MAXIMO + 1), "10 MB"),
        ("ruim.pdf", b"nao e pdf", "PDF"),
        ("ruim.xlsx", b"nao e xlsx", "XLSX"),
    ],
)
def test_recusa_arquivo_invalido(nome, conteudo, mensagem):
    with pytest.raises(ArquivoInvalido, match=mensagem):
        ler_arquivo(nome, conteudo)


def test_texto_longo_e_cortado_no_limite_do_pedido():
    assert len(ler_arquivo("a.txt", b"a" * 30_000)) == pedido.LIMITE_CARACTERES


class _Segmento:
    def __init__(self, texto):
        self.text = texto


class _Modelo:
    def __init__(self, textos):
        self.textos = textos

    def transcribe(self, _audio, **opcoes):
        assert opcoes["language"] == "pt"
        return iter(_Segmento(t) for t in self.textos), None


def test_transcricao_junta_segmentos(monkeypatch):
    monkeypatch.setattr(
        pedido, "_whisper", lambda: _Modelo([" Armazém graneleiro", " em Sorriso. "])
    )
    assert pedido.transcrever(b"audio") == "Armazém graneleiro em Sorriso."


def test_transcricao_sem_fala_ou_vazia(monkeypatch):
    monkeypatch.setattr(pedido, "_whisper", lambda: _Modelo([]))
    with pytest.raises(ArquivoInvalido, match="fala"):
        pedido.transcrever(b"audio")
    with pytest.raises(ArquivoInvalido, match="Nenhum"):
        pedido.transcrever(b"")


def test_rotas_exigem_login_e_empresa(client, tokens, monkeypatch):  # noqa: F811
    arquivo = {"arquivo": ("pedido.txt", b"Silo de 700 m2", "text/plain")}
    assert client.post("/pedidos/arquivo", files=arquivo).status_code == 401

    headers, _ = novo_usuario(tokens)
    criar_empresa(client, headers)
    resp = client.post("/pedidos/arquivo", files=arquivo, headers=headers)
    assert resp.status_code == 200, resp.text
    assert resp.json() == {"texto": "Silo de 700 m2"}

    resp = client.post(
        "/pedidos/arquivo", files={"arquivo": ("a.exe", b"x", "application/x")}, headers=headers
    )
    assert resp.status_code == 422

    monkeypatch.setattr(pedido, "_whisper", lambda: _Modelo(["Silo metálico"]))
    resp = client.post(
        "/pedidos/transcricao", files={"audio": ("fala.webm", b"x", "audio/webm")}, headers=headers
    )
    assert resp.status_code == 200, resp.text
    assert resp.json() == {"texto": "Silo metálico"}


def test_validacao_do_token_tolera_diferenca_de_relogio(monkeypatch):
    """Token recém-emitido não pode dar 401 por o relógio do servidor estar um pouco atrás."""
    from app.services import firebase

    chamadas = {}

    def verificar(token, **opcoes):
        chamadas.update(opcoes)
        return {"uid": "u"}

    monkeypatch.setattr(firebase.auth, "verify_id_token", verificar)
    monkeypatch.setattr(firebase, "_app", lambda: None)
    assert firebase.verificar_token("tok") == {"uid": "u"}
    assert chamadas["clock_skew_seconds"] == firebase.TOLERANCIA_RELOGIO_S >= 5
