"""Ranking de obras semelhantes ao pedido (porte do `semelhanca.py` do backend Python, removido).

Desenho aproximado (a busca é livre; o ranking ordena):
- entram todas as obras candidatas; a tipologia é mais um campo da distância, de 0 (mesmas
  palavras) a 1 (nenhuma palavra em comum);
- `StandardScaler` ajustado nos candidatos, por campo numérico;
- `nan_euclidean_distances`, que compara só os campos preenchidos nos dois lados e nunca imputa
  lacuna (campo ausente não vira média, zero nem estimativa);
- pesos por campo; fundação e UF contam 0 (igual) ou 1 (diferente); a fundação é igual quando
  uma descrição contém a outra;
- campo pedido que a obra não tem não entra na distância, mas reduz a nota (cobertura).

`nan_euclidean_distances` pondera pelo número de colunas presentes, não por peso. Para aplicar
os pesos sem perder esse ajuste, cada campo vira `REPETICOES[campo]` colunas idênticas
(peso × 2, para o 0,5 da UF virar inteiro). A distância resultante é √2 maior que a ponderada,
e o fator é removido no fim.
"""

import math
import re
import unicodedata
from dataclasses import dataclass

import numpy as np
from sklearn.metrics.pairwise import nan_euclidean_distances
from sklearn.preprocessing import StandardScaler

VERSAO_ALGORITMO = "semelhanca-1"

CAMPOS_NUMERICOS = ("area", "capacidade", "comprimento", "largura", "altura")
PESOS = {
    "tipologia": 2,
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
    "tipologia": "Tipologia",
    "area": "Área construída",
    "capacidade": "Capacidade",
    "comprimento": "Comprimento",
    "largura": "Largura",
    "altura": "Altura",
    "fundacao": "Tipo de fundação",
    "uf": "UF",
}
LIMITE_RESULTADOS = 8


class SaidaNaoFinita(ValueError):
    """A entrada, ainda que finita, não produz uma saída com todos os números finitos."""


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
class Candidato:
    id: str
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
    id: str
    similaridade: int
    comparados: list[Comparado]
    ausentes: list[str]


_IGNORADAS = {"de", "da", "do", "das", "dos", "e", "com", "para", "em", "a", "o"}


def _palavras(texto: str) -> set[str]:
    sem_acento = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return {p for p in re.findall(r"[a-z0-9]+", sem_acento.lower()) if p not in _IGNORADAS}


def distancia_tipologia(a: str, b: str) -> float:
    """1 − Jaccard das palavras (sem acento, caixa e preposições): 0 = iguais, 1 = nada em comum."""
    pa, pb = _palavras(a), _palavras(b)
    if not pa or not pb:
        return 0.0 if a.strip().casefold() == b.strip().casefold() else 1.0
    return 1 - len(pa & pb) / len(pa | pb)


_GENERICAS_FUNDACAO = {"estaca", "estacas", "fundacao", "tipo"}


def mesma_categoria(campo: str, a: str, b: str) -> bool:
    """UF: igual. Fundação: a descrição mais curta está contida na outra, sem acento, caixa e
    palavras genéricas ("Hélice Contínua" = "Estaca hélice contínua"; "Sapata" ≠ "Radier")."""
    if campo != "fundacao":
        return a == b
    pa, pb = _palavras(a) - _GENERICAS_FUNDACAO, _palavras(b) - _GENERICAS_FUNDACAO
    if not pa or not pb:
        return a.strip().casefold() == b.strip().casefold()
    return pa <= pb or pb <= pa


def _arredondar(x: float) -> int:
    """Arredonda 0,5 para cima, como o Math.round do front (o round do Python é bancário)."""
    return math.floor(x + 0.5)


def ranquear(chaves: Chaves, acervo: list[Candidato]) -> list[Semelhante]:
    candidatos = list(acervo)
    if not candidatos:
        return []

    numericos = [c for c in CAMPOS_NUMERICOS if getattr(chaves, c) is not None]
    categoricos = [c for c in ("fundacao", "uf") if getattr(chaves, c) is not None]
    campos = numericos + categoricos + ["tipologia"]

    obras = np.full((len(candidatos), len(campos)), np.nan)
    pedido = np.full((1, len(campos)), np.nan)
    for j, campo in enumerate(numericos):
        pedido[0, j] = getattr(chaves, campo)
        for i, obra in enumerate(candidatos):
            valor = getattr(obra, campo)
            if valor is not None:
                obras[i, j] = valor

    escalaveis = ~np.all(np.isnan(obras[:, : len(numericos)]), axis=0)
    if numericos and escalaveis.any():
        # Ajustado só nos candidatos; o fit ignora NaN e usa desvio populacional (ddof=0).
        colunas = np.flatnonzero(escalaveis)
        try:
            escala = StandardScaler().fit(obras[:, colunas])
        except ValueError as erro:
            raise SaidaNaoFinita("a padronização das medidas não é finita") from erro
        # Variância zero (uma obra só, ou todas iguais): a diferença passa a ser relativa ao
        # valor, não em unidade bruta.
        constantes = escala.var_ == 0
        escala.scale_[constantes] = np.where(
            escala.mean_[constantes] != 0, np.abs(escala.mean_[constantes]), 1.0
        )
        try:
            obras[:, colunas] = escala.transform(obras[:, colunas])
            pedido[:, colunas] = escala.transform(pedido[:, colunas])
        except ValueError as erro:
            raise SaidaNaoFinita("a padronização das medidas não é finita") from erro

    # Categóricos: o pedido é 0 e a obra é 0 (igual), 1 (diferente) ou NaN (não identificado).
    for k, campo in enumerate(categoricos, start=len(numericos)):
        pedido[0, k] = 0.0
        for i, obra in enumerate(candidatos):
            valor = getattr(obra, campo)
            if valor is not None:
                obras[i, k] = 0.0 if mesma_categoria(campo, valor, getattr(chaves, campo)) else 1.0

    t = len(campos) - 1
    pedido[0, t] = 0.0
    for i, obra in enumerate(candidatos):
        obras[i, t] = distancia_tipologia(chaves.tipologia, obra.tipologia)

    repeticoes = [REPETICOES[c] for c in campos]
    try:
        distancias = (
            nan_euclidean_distances(
                pedido.repeat(repeticoes, axis=1), obras.repeat(repeticoes, axis=1)
            )[0]
            / FATOR_REPETICAO
        )
    except ValueError as erro:
        raise SaidaNaoFinita("a distância entre as medidas não é finita") from erro

    resultado = []
    for i, obra in enumerate(candidatos):
        presentes = ~np.isnan(obras[i])
        if not presentes.any():
            continue
        if not math.isfinite(distancias[i]):
            raise SaidaNaoFinita(f"a distância do candidato {obra.id!r} não é finita")
        comparados = []
        for j, campo in enumerate(numericos):
            if presentes[j]:
                q, o = getattr(chaves, campo), getattr(obra, campo)
                diferenca = 0.0 if q == 0 else (o - q) / q * 100
                if not math.isfinite(diferenca):
                    raise SaidaNaoFinita(
                        f"a diferença percentual de {ROTULOS[campo]} do candidato {obra.id!r} "
                        "não é finita"
                    )
                comparados.append(Comparado(ROTULOS[campo], diferenca))
        ausentes = [ROTULOS[c] for j, c in enumerate(campos) if not presentes[j]]
        # Falta de dado não pode valer como semelhança: a nota cai até a metade conforme os
        # campos pedidos que a obra não tem (pelo peso de cada um).
        cobertura = sum(PESOS[c] for j, c in enumerate(campos) if presentes[j]) / sum(
            PESOS[c] for c in campos
        )
        resultado.append(
            Semelhante(
                id=obra.id,
                similaridade=_arredondar(
                    100 * math.exp(-float(distancias[i]) / 2) * (0.5 + 0.5 * cobertura)
                ),
                comparados=comparados,
                ausentes=ausentes,
            )
        )

    resultado.sort(key=lambda s: s.similaridade, reverse=True)
    return resultado[:LIMITE_RESULTADOS]
