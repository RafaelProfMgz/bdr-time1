"""Mede cálculo e serialização num acervo grande: `uv run python -m tests.medir_latencia`."""

import json
import statistics
import time

from fastapi.testclient import TestClient

from similaridade.algoritmo import ranquear
from similaridade.main import app
from tests.conftest import chaves_legado, para_legado, pedido_json, sorteio
from tests.legado import semelhanca_legado as legado
from tests.test_paridade_legado import CHAVES_COMPLETAS

REPETICOES = 30


def medir(funcao) -> list[float]:
    funcao()
    amostras = []
    for _ in range(REPETICOES):
        inicio = time.perf_counter()
        funcao()
        amostras.append((time.perf_counter() - inicio) * 1000)
    return amostras


def resumo(nome: str, amostras: list[float]) -> None:
    amostras = sorted(amostras)
    p95 = amostras[int(len(amostras) * 0.95) - 1]
    print(f"{nome:<42} mediana {statistics.median(amostras):8.2f} ms   p95 {p95:8.2f} ms")


def main() -> None:
    client = TestClient(app)
    for n in (12, 100, 1000):
        candidatos = sorteio(2026, n)
        obras = para_legado(candidatos)
        chaves_antigas = chaves_legado(CHAVES_COMPLETAS)
        corpo = json.dumps(pedido_json(CHAVES_COMPLETAS, candidatos))
        print(f"--- {n} candidatos, corpo de {len(corpo) / 1024:.0f} KiB")
        resumo(
            "legado: ranquear",
            medir(lambda c=chaves_antigas, o=obras: legado.ranquear(c, o)),
        )
        resumo(
            "novo: ranquear",
            medir(lambda c=CHAVES_COMPLETAS, o=candidatos: ranquear(c, o)),
        )
        resumo(
            "novo: POST /v1/ranquear (TestClient)",
            medir(
                lambda b=corpo: client.post(
                    "/v1/ranquear",
                    content=b,
                    headers={"content-type": "application/json"},
                )
            ),
        )


if __name__ == "__main__":
    main()
