"""Mesmas entradas fictícias no porte e no código congelado do legado: mesma saída, mesmo erro."""

import pytest

from processamento import leitura
from tests.conftest import pdf, xlsx
from tests.legado import pedido_legado as legado

LINHAS_LONGAS = "\n".join(f"item {i};un;{i}" for i in range(700)).encode()


def casos_arquivo():
    pagina_com_texto = [["Armazém graneleiro de 4.800 m²", "Capacidade (60 mil t)"]]
    return [
        ("pedido.txt", "Armazém de 4.800 m²".encode()),
        ("bom.txt", "\ufeffSilo vertical".encode()),
        ("PEDIDO.MD", "# Silo metálico".encode("cp1252")),
        ("itens.csv", "descricao;un;qtd\nConcreto;m³;120\n;;\n".encode()),
        ("virgula.csv", b"a,b,c\n1,2,3\n,,\n4,,\n"),
        ("tab.csv", b"a\tb\n1\t2\n"),
        ("barra.csv", b"a|b|c\n1|2|3\n"),
        ("sem-delimitador.csv", b"uma linha so\noutra linha\n"),
        ("cp1252.csv", "nome;area\nGalpão;4800\n".encode("cp1252")),
        ("longo.csv", LINHAS_LONGAS),
        ("ilegivel.txt", b"abc\x81\x8d\xff"),
        ("vazio.txt", b"   \n "),
        ("sem-conteudo.csv", b""),
        ("longo.txt", b"a" * 30_000),
        ("limite.txt", b"a" * leitura.TAMANHO_MAXIMO),
        ("grande.txt", b"x" * (leitura.TAMANHO_MAXIMO + 1)),
        ("pedido.docx", b"x"),
        ("pedido.exe", b"x"),
        ("sem-extensao", b"x"),
        (".txt", b"x"),
        ("pasta/subpasta/nome.TXT", b"em subpasta"),
        ("", b"x"),
        ("a.tar.gz", b"x"),
        (
            "pedido.xlsx",
            xlsx(
                {
                    "Pedido": [
                        ["Área", 4800, None],
                        [None, None, None],
                        ["Capacidade", "60 mil t"],
                    ],
                    "Vazia": [[None, None]],
                    "Itens": [["Concreto", 1.5, True], [3, "m³"]],
                }
            ),
        ),
        ("sem-abas-com-texto.xlsx", xlsx({"A": [[None]], "B": []})),
        ("longo.xlsx", xlsx({"Itens": [[f"item {i}", i] for i in range(700)]})),
        ("ruim.xlsx", b"nao e xlsx"),
        ("ruim.pdf", b"nao e pdf"),
        ("pedido.pdf", pdf(pagina_com_texto + [["Segunda página"], []])),
        ("sem-texto.pdf", pdf([[], []])),
        ("muitas.pdf", pdf([[f"pagina {i}"] for i in range(52)])),
    ]


def resultado(funcao, *args):
    try:
        return ("ok", funcao(*args))
    except Exception as erro:  # noqa: BLE001
        return ("erro", type(erro).__name__, getattr(erro, "status_code", None), str(erro))


@pytest.mark.parametrize(("nome", "conteudo"), casos_arquivo(), ids=lambda v: str(v)[:30])
def test_ler_arquivo_igual_ao_legado(nome, conteudo):
    atual = resultado(leitura.ler_arquivo, nome, conteudo)
    esperado = resultado(legado.ler_arquivo, nome, conteudo)
    assert atual == esperado


def test_casos_cobrem_sucessos_e_erros():
    tipos = {resultado(legado.ler_arquivo, n, c)[0] for n, c in casos_arquivo()}
    assert tipos == {"ok", "erro"}


def test_pdf_fictício_devolve_o_texto_das_paginas():
    conteudo = pdf([["Armazém graneleiro de 4.800 m²"], ["Segunda página"]])
    assert leitura.ler_arquivo("p.pdf", conteudo) == (
        "Armazém graneleiro de 4.800 m²\n\nSegunda página"
    )


def test_pdf_le_so_as_primeiras_50_paginas():
    texto = leitura.ler_arquivo("muitas.pdf", pdf([[f"pagina {i}"] for i in range(52)]))
    assert "pagina 49" in texto
    assert "pagina 50" not in texto


class _Segmento:
    def __init__(self, texto):
        self.text = texto


class _Modelo:
    def __init__(self, textos=(), erro=None):
        self.textos = textos
        self.erro = erro
        self.chamadas = []

    def transcribe(self, audio, **opcoes):
        self.chamadas.append((audio.read(), opcoes))
        if self.erro:
            raise self.erro
        return iter(_Segmento(t) for t in self.textos), None


MODELOS = {
    "junta-segmentos": lambda: _Modelo([" Armazém graneleiro", " em Sorriso. "]),
    "sem-fala": lambda: _Modelo([]),
    "so-espacos": lambda: _Modelo(["  ", " "]),
    "audio-corrompido": lambda: _Modelo(erro=RuntimeError("formato")),
}


@pytest.mark.parametrize("modelo", MODELOS)
@pytest.mark.parametrize("audio", [b"audio", b"", b"x" * (leitura.TAMANHO_MAXIMO_AUDIO + 1)])
def test_transcrever_igual_ao_legado(monkeypatch, modelo, audio):
    atual_modelo, legado_modelo = MODELOS[modelo](), MODELOS[modelo]()
    monkeypatch.setattr(leitura, "_whisper", lambda: atual_modelo)
    monkeypatch.setattr(legado, "_whisper", lambda: legado_modelo)
    atual = resultado(leitura.transcrever, audio)
    esperado = resultado(legado.transcrever, audio)
    assert atual == esperado
    assert atual_modelo.chamadas == legado_modelo.chamadas
    for _, opcoes in atual_modelo.chamadas:
        assert opcoes == {"language": "pt", "vad_filter": True}


def test_modelo_whisper_usa_a_configuracao_local(monkeypatch):
    criados = []

    class ModeloFalso:
        def __init__(self, nome, **opcoes):
            criados.append((nome, opcoes))

    import faster_whisper

    monkeypatch.setattr(faster_whisper, "WhisperModel", ModeloFalso)
    monkeypatch.setattr(leitura, "_modelo", None)
    monkeypatch.setenv("PROCESSAMENTO_WHISPER_MODEL", "small")
    monkeypatch.setenv("PROCESSAMENTO_WHISPER_DIR", "/var/cache/whisper")
    leitura._whisper()
    leitura._whisper()
    monkeypatch.setattr(leitura, "_modelo", None)
    assert criados == [
        ("small", {"device": "cpu", "compute_type": "int8", "download_root": "/var/cache/whisper"})
    ]
