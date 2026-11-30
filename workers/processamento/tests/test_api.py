import tomllib
from pathlib import Path

import pytest

from processamento import leitura, main
from tests.conftest import pdf, xlsx


class _Segmento:
    def __init__(self, texto):
        self.text = texto


class _Modelo:
    def __init__(self, textos):
        self.textos = textos

    def transcribe(self, _audio, **opcoes):
        assert opcoes["language"] == "pt"
        return iter(_Segmento(t) for t in self.textos), None


def enviar_arquivo(client, nome, conteudo, campo="arquivo"):
    return client.post("/v1/texto", files={campo: (nome, conteudo, "application/octet-stream")})


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_texto_de_txt_csv_xlsx_e_pdf(client):
    assert enviar_arquivo(client, "p.txt", "Silo de 700 m²".encode()).json() == {
        "texto": "Silo de 700 m²"
    }
    assert enviar_arquivo(client, "i.csv", b"a;b\n1;2\n").json() == {"texto": "a | b\n1 | 2"}
    planilha = xlsx({"Pedido": [["Área", 4800], ["Capacidade", "60 mil t"]]})
    assert enviar_arquivo(client, "p.xlsx", planilha).json() == {
        "texto": "## Aba Pedido\nÁrea | 4800\nCapacidade | 60 mil t"
    }
    resposta = enviar_arquivo(client, "p.pdf", pdf([["Armazém graneleiro"]]))
    assert resposta.status_code == 200
    assert resposta.json() == {"texto": "Armazém graneleiro"}


@pytest.mark.parametrize(
    ("nome", "conteudo", "mensagem"),
    [
        ("p.docx", b"x", "Formato .docx não aceito. Envie PDF, XLSX, CSV, TXT, MD."),
        ("vazio.txt", b"  ", "O arquivo está vazio."),
        (
            "g.txt",
            b"x" * (leitura.TAMANHO_MAXIMO + 1),
            "Arquivo maior que 10 MB. Envie um arquivo menor ou cole o texto.",
        ),
        (
            "r.pdf",
            b"nao e pdf",
            "Não consegui abrir o PDF. Confira se o arquivo não está corrompido.",
        ),
    ],
)
def test_arquivo_recusado_devolve_422_com_detail_texto(client, nome, conteudo, mensagem):
    resposta = enviar_arquivo(client, nome, conteudo)
    assert resposta.status_code == 422
    assert resposta.json() == {"detail": mensagem}


def test_campo_ausente_devolve_422_em_lista_sem_input(client):
    resposta = enviar_arquivo(client, "p.txt", b"x", campo="outro")
    assert resposta.status_code == 422
    assert resposta.json() == {
        "detail": [{"type": "missing", "loc": ["body", "arquivo"], "msg": "Field required"}]
    }


def test_transcricao(client, monkeypatch):
    monkeypatch.setattr(leitura, "_whisper", lambda: _Modelo([" Silo metálico "]))
    resposta = client.post("/v1/transcricao", files={"audio": ("fala.webm", b"x", "audio/webm")})
    assert resposta.status_code == 200
    assert resposta.json() == {"texto": "Silo metálico"}


def test_transcricao_recusa_audio_vazio_grande_e_sem_fala(client, monkeypatch):
    monkeypatch.setattr(leitura, "_whisper", lambda: _Modelo([]))

    def enviar(conteudo):
        return client.post("/v1/transcricao", files={"audio": ("f.webm", conteudo, "audio/webm")})

    assert enviar(b"").json() == {"detail": "Nenhum áudio recebido."}
    assert enviar(b"x" * (leitura.TAMANHO_MAXIMO_AUDIO + 1)).json() == {
        "detail": "Áudio maior que 25 MB. Grave um trecho menor."
    }
    assert enviar(b"x").json() == {
        "detail": "Não identifiquei fala no áudio. Grave de novo, mais perto do microfone."
    }


def test_sem_vaga_de_transcricao_devolve_503_com_retry_after(client, monkeypatch):
    monkeypatch.setenv("PROCESSAMENTO_ESPERA_VAGA_SEGUNDOS", "0.05")
    monkeypatch.setattr(leitura, "_whisper", lambda: _Modelo(["x"]))
    ocupadas = 0
    while main._vagas.acquire(blocking=False):
        ocupadas += 1
    try:
        resposta = client.post("/v1/transcricao", files={"audio": ("f.webm", b"x", "audio/webm")})
    finally:
        for _ in range(ocupadas):
            main._vagas.release()
    assert resposta.status_code == 503
    assert resposta.headers["retry-after"] == "5"


def test_corpo_acima_do_limite_devolve_413(client, monkeypatch):
    monkeypatch.setenv("PROCESSAMENTO_MAX_CORPO_BYTES", "1000")
    resposta = enviar_arquivo(client, "p.txt", b"x" * 2000)
    assert resposta.status_code == 413


def test_servico_nao_tem_acesso_a_banco_firebase_ou_s3():
    projeto = tomllib.loads((Path(__file__).parents[1] / "pyproject.toml").read_text())
    dependencias = " ".join(projeto["project"]["dependencies"]).lower()
    for proibido in ("boto", "psycopg", "sqlalchemy", "asyncpg", "firebase", "google-cloud"):
        assert proibido not in dependencias
    codigo = Path(main.__file__).read_text() + Path(leitura.__file__).read_text()
    for proibido in ("boto3", "psycopg", "sqlalchemy", "firebase_admin"):
        assert proibido not in codigo
