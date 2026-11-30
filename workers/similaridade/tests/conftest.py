import random
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from similaridade.algoritmo import Candidato, Chaves
from similaridade.config import configuracao
from similaridade.main import app
from tests.legado import semelhanca_legado as legado
from tests.legado.obra import ObraReferencia

CAMPOS = ("area", "capacidade", "comprimento", "largura", "altura", "fundacao", "uf")
TIPOLOGIAS = [
    "Barracão industrial",
    "Barracão de máquinas",
    "Armazém graneleiro",
    "Silo vertical",
    "Galpão logístico",
    "Pátio de contêineres",
]
FUNDACOES = ["Hélice Contínua", "Estaca hélice contínua", "Sapata", "Radier", "Tubulão"]
UFS = ["SP", "MG", "PR", "RS", "GO"]


@pytest.fixture(autouse=True)
def configuracao_limpa(monkeypatch):
    for nome in ("MAX_CANDIDATOS", "MAX_CORPO_BYTES", "MAX_CONCORRENCIA", "ESPERA_VAGA_SEGUNDOS"):
        monkeypatch.delenv(f"SIMILARIDADE_{nome}", raising=False)
    configuracao.cache_clear()
    yield
    configuracao.cache_clear()


@pytest.fixture
def client():
    return TestClient(app)


def candidato(id_: str, tipologia: str = "Armazém graneleiro", **campos) -> Candidato:
    return Candidato(id=id_, tipologia=tipologia, **campos)


def para_legado(candidatos: list[Candidato]) -> list[ObraReferencia]:
    def decimal(valor):
        return None if valor is None else Decimal(repr(valor))

    return [
        ObraReferencia(
            id=int(c.id),
            tipologia=c.tipologia,
            area_m2=decimal(c.area),
            capacidade=decimal(c.capacidade),
            comprimento=decimal(c.comprimento),
            largura=decimal(c.largura),
            altura=decimal(c.altura),
            fundacao=c.fundacao,
            uf=c.uf,
        )
        for c in candidatos
    ]


def chaves_legado(chaves: Chaves) -> legado.Chaves:
    return legado.Chaves(**chaves.__dict__)


def sorteio(semente: int, n: int, esparsidade: float = 0.3) -> list[Candidato]:
    """Acervo fictício: valores sorteados, com lacunas e repetições para forçar empates."""
    rng = random.Random(semente)

    def medida(base: float, escala: float) -> float | None:
        if rng.random() < esparsidade:
            return None
        return round(base + rng.randint(-3, 3) * escala, 2)

    return [
        candidato(
            str(i),
            rng.choice(TIPOLOGIAS),
            area=medida(4800, 400),
            capacidade=medida(12000, 1500),
            comprimento=medida(80, 5),
            largura=medida(40, 4),
            altura=medida(12, 1),
            fundacao=None if rng.random() < esparsidade else rng.choice(FUNDACOES),
            uf=None if rng.random() < esparsidade else rng.choice(UFS),
        )
        for i in range(n)
    ]


def pedido_json(chaves: Chaves, candidatos: list[Candidato]) -> dict:
    def sem_id(c):
        return {k: v for k, v in c.__dict__.items()}

    return {
        "chaves": chaves.__dict__.copy(),
        "candidatos": [sem_id(c) for c in candidatos],
    }
