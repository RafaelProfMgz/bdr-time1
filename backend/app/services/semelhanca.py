"""Ranking de obras semelhantes ao pedido com scikit-learn (seção 1.5 do plano, M9).

Mesmo desenho do ranking que rodava no front (antigo `frontend/lib/ranking.ts`):
- só entram obras da mesma tipologia (filtro antes do ranking);
- `StandardScaler` ajustado nos candidatos, por campo numérico;
- `nan_euclidean_distances`, que compara só os campos preenchidos nos dois lados e nunca imputa
  lacuna (campo ausente não vira média, zero nem estimativa);
- pesos por campo; fundação e UF contam 0 (igual) ou 1 (diferente).

`nan_euclidean_distances` pondera pelo número de colunas presentes, não por peso. Para aplicar
os pesos sem perder esse ajuste, cada campo vira `REPETICOES[campo]` colunas idênticas
(peso × 2, para o 0,5 da UF virar inteiro). A distância resultante é √2 maior que a ponderada,
e o fator é removido no fim.
"""

import math
from dataclasses import dataclass
from decimal import Decimal

import numpy as np
from sklearn.metrics.pairwise import nan_euclidean_distances
from sklearn.preprocessing import StandardScaler

from app.schemas.acervo import ObraReferencia

CAMPOS_NUMERICOS = ("area", "capacidade", "comprimento", "largura", "altura")
PESOS = {
    "area": 2,
    "capacidade": 2,
    "comprimento": 1,
    "largura": 1,
    "altura": 1,
    "fundacao": 1,
    "uf": 0.5,
}
REPETICOES = {campo: int(peso * 2) for campo, peso in PESOS.items()}
FATOR_REPETICAO = math.sqrt(2)
ROTULOS = {
    "area": "Área construída",
    "capacidade": "Capacidade",
    "comprimento": "Comprimento",
    "largura": "Largura",
    "altura": "Altura",
    "fundacao": "Tipo de fundação",
    "uf": "UF",
}
LIMITE_RESULTADOS = 8


@dataclass(frozen=True)
class Chaves:
    tipologia: str
    area: float | None = None
    capacidade: float | None = None
    comprimento: float | None = None
    largura: float | None = None
    altura: float | None = None
    fundacao: str | None = None
    uf: str | None = None


@dataclass(frozen=True)
class Comparado:
    campo: str
    diferenca_pct: float


@dataclass(frozen=True)
class Semelhante:
    obra: ObraReferencia
    similaridade: int
    comparados: list[Comparado]
    ausentes: list[str]


def tem_chave_comparavel(chaves: Chaves) -> bool:
    return any(getattr(chaves, campo) is not None for campo in PESOS)


def _valor(obra: ObraReferencia, campo: str) -> float | None:
    bruto: Decimal | None = obra.area_m2 if campo == "area" else getattr(obra, campo)
    return None if bruto is None else float(bruto)


def _arredondar(x: float) -> int:
    """Arredonda 0,5 para cima, como o Math.round do front (o round do Python é bancário)."""
    return math.floor(x + 0.5)


def ranquear(chaves: Chaves, acervo: list[ObraReferencia]) -> list[Semelhante]:
    candidatos = [o for o in acervo if o.tipologia == chaves.tipologia]
    if not candidatos:
        return []

    numericos = [c for c in CAMPOS_NUMERICOS if getattr(chaves, c) is not None]
    categoricos = [c for c in ("fundacao", "uf") if getattr(chaves, c) is not None]
    campos = numericos + categoricos
    if not campos:
        return []

    # Matriz dos candidatos: NaN = não identificado. Nada é preenchido.
    obras = np.full((len(candidatos), len(campos)), np.nan)
    pedido = np.full((1, len(campos)), np.nan)
    for j, campo in enumerate(numericos):
        pedido[0, j] = getattr(chaves, campo)
        for i, obra in enumerate(candidatos):
            valor = _valor(obra, campo)
            if valor is not None:
                obras[i, j] = valor

    escalaveis = ~np.all(np.isnan(obras[:, : len(numericos)]), axis=0)
    if numericos and escalaveis.any():
        # Ajustado só nos candidatos; o fit ignora NaN e usa desvio populacional (ddof=0).
        colunas = np.flatnonzero(escalaveis)
        escala = StandardScaler().fit(obras[:, colunas])
        obras[:, colunas] = escala.transform(obras[:, colunas])
        pedido[:, colunas] = escala.transform(pedido[:, colunas])
    # Campo que nenhum candidato tem continua todo NaN e aparece como ausente.

    # Categóricos: o pedido é 0 e a obra é 0 (igual), 1 (diferente) ou NaN (não identificado).
    for k, campo in enumerate(categoricos, start=len(numericos)):
        pedido[0, k] = 0.0
        for i, obra in enumerate(candidatos):
            valor = getattr(obra, campo)
            if valor is not None:
                obras[i, k] = 0.0 if valor == getattr(chaves, campo) else 1.0

    repeticoes = [REPETICOES[c] for c in campos]
    distancias = (
        nan_euclidean_distances(
            pedido.repeat(repeticoes, axis=1), obras.repeat(repeticoes, axis=1)
        )[0]
        / FATOR_REPETICAO
    )

    resultado = []
    for i, obra in enumerate(candidatos):
        presentes = ~np.isnan(obras[i])
        if not presentes.any():
            continue  # nada em comum para comparar
        comparados = []
        for j, campo in enumerate(numericos):
            if presentes[j]:
                q, o = getattr(chaves, campo), _valor(obra, campo)
                comparados.append(Comparado(ROTULOS[campo], 0.0 if q == 0 else (o - q) / q * 100))
        ausentes = [ROTULOS[c] for j, c in enumerate(campos) if not presentes[j]]
        resultado.append(
            Semelhante(
                obra=obra,
                similaridade=_arredondar(100 * math.exp(-float(distancias[i]) / 2)),
                comparados=comparados,
                ausentes=ausentes,
            )
        )

    resultado.sort(key=lambda s: s.similaridade, reverse=True)
    return resultado[:LIMITE_RESULTADOS]
