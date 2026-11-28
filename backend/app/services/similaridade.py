"""Ranking de obras semelhantes a um pedido (M9 do MoSCoW; seção 1.5 do plano).

Busca por vizinhos mais próximos, sem treinar modelo:

1. **Filtro por categoria antes do ranking:** só entram obras da mesma tipologia (e dos demais
   filtros exatos informados, ex.: UF). Não faz sentido medir distância entre um armazém e um silo.
2. **Só os campos que o pedido informou** entram na comparação.
3. `StandardScaler` põe cada campo na mesma escala; cada coluna é multiplicada por √peso, de
   modo que o peso entra direto na soma dos quadrados.
4. `nan_euclidean_distances` compara só as coordenadas presentes nas duas pontas e reescala pela
   fração presente. **Não há imputer:** campo ausente nunca vira média, zero ou estimativa.
5. A distância sozinha favorece a obra com **menos** dados (compara só o que está presente). Por
   isso a similaridade final é `1 / (1 + distância) × cobertura`, em que cobertura é a fração
   (ponderada pelos pesos) dos campos do pedido que a obra tem. Obra sem nenhum campo comparável
   fica no fim, com similaridade `None`.

A explicação (campos coincidentes, diferença percentual, ausentes e alerta de validação da
engenharia) é montada aqui a partir dos dados, fora do scikit-learn.
"""

from dataclasses import dataclass, field
from typing import Any

import numpy as np
from sklearn.metrics.pairwise import nan_euclidean_distances
from sklearn.preprocessing import StandardScaler

# Peso de cada parâmetro na distância. Campos sem peso valem 1.
PESOS_PADRAO: dict[str, float] = {
    "area_m2": 3.0,
    "capacidade_t": 3.0,
    "comprimento_m": 1.0,
    "largura_m": 1.0,
    "altura_m": 1.0,
    "estacas_qtd": 1.0,
    "estaca_diametro_mm": 1.0,
}

COINCIDENTE_ATE = 0.10  # até 10% de diferença o campo conta como coincidente
ALERTA_ACIMA_DE = 0.30  # acima de 30%: "requer validação da engenharia" (S3)
AVISO = "Referência histórica. Não confirma aplicabilidade à nova obra."


@dataclass(frozen=True)
class Comparacao:
    campo: str
    valor_pedido: float
    valor_obra: float | None  # None = não identificado na obra
    diferenca_percentual: float | None  # (obra - pedido) / pedido; None se ausente ou pedido 0
    situacao: str  # "coincidente" | "diferente" | "alerta" | "ausente"


@dataclass
class Resultado:
    obra_id: Any
    nome: str
    similaridade: float | None  # proximidade × cobertura, entre 0 e 1
    distancia: float | None
    cobertura: float | None = None  # fração ponderada dos campos do pedido presentes na obra
    comparacoes: list[Comparacao] = field(default_factory=list)
    requer_validacao_engenharia: bool = False

    @property
    def coincidentes(self) -> list[str]:
        return [c.campo for c in self.comparacoes if c.situacao == "coincidente"]

    @property
    def ausentes(self) -> list[str]:
        return [c.campo for c in self.comparacoes if c.situacao == "ausente"]


@dataclass
class Ranking:
    resultados: list[Resultado]
    campos_usados: list[str]
    lacunas_do_pedido: list[str]  # parâmetros conhecidos que o pedido não informou (S4)
    descartadas_por_filtro: int
    aviso: str = AVISO


def _numero(v: Any) -> float | None:
    if v is None:
        return None
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if np.isfinite(x) else None


def _passa_filtros(obra: dict[str, Any], filtros: dict[str, Any]) -> bool:
    return all(
        str(obra.get(campo) or "").casefold() == str(valor).casefold()
        for campo, valor in filtros.items()
        if valor not in (None, "")
    )


def _comparar(campo: str, pedido: float, obra: float | None) -> Comparacao:
    if obra is None:
        return Comparacao(campo, pedido, None, None, "ausente")
    if pedido == 0:
        situacao = "coincidente" if obra == 0 else "alerta"
        return Comparacao(campo, pedido, obra, None, situacao)
    dif = (obra - pedido) / abs(pedido)
    if abs(dif) <= COINCIDENTE_ATE:
        situacao = "coincidente"
    elif abs(dif) > ALERTA_ACIMA_DE:
        situacao = "alerta"
    else:
        situacao = "diferente"
    return Comparacao(campo, pedido, obra, round(dif, 4), situacao)


def ranquear(
    pedido: dict[str, Any],
    obras: list[dict[str, Any]],
    *,
    filtros: tuple[str, ...] = ("tipologia",),
    pesos: dict[str, float] | None = None,
    limite: int = 10,
) -> Ranking:
    """Ordena as obras pela semelhança com o pedido.

    `pedido` e cada obra: `{"tipologia": ..., "uf": ..., "parametros": {campo: número | None}}`;
    as obras também têm `id` e `nome`. `filtros` são os campos de igualdade exata aplicados antes
    do ranking (só os que o pedido preencheu).
    """
    pesos = {**PESOS_PADRAO, **(pesos or {})}
    exatos = {f: pedido.get(f) for f in filtros}
    candidatas = [o for o in obras if _passa_filtros(o, exatos)]
    descartadas = len(obras) - len(candidatas)

    params_pedido = {
        c: v for c, v in (pedido.get("parametros") or {}).items() if _numero(v) is not None
    }
    campos = sorted(params_pedido)
    conhecidos = set(PESOS_PADRAO) | {
        c for o in candidatas for c, v in (o.get("parametros") or {}).items() if _numero(v)
    }
    lacunas = sorted(conhecidos - set(campos))

    if not candidatas:
        return Ranking([], campos, lacunas, descartadas)

    if not campos:  # sem parâmetro numérico: não há como medir semelhança
        resultados = [Resultado(o.get("id"), o.get("nome", ""), None, None) for o in candidatas]
        return Ranking(resultados, campos, lacunas, descartadas)

    alvo = np.array([[float(params_pedido[c]) for c in campos]])
    matriz = np.array(
        [
            [
                v if (v := _numero((o.get("parametros") or {}).get(c))) is not None else np.nan
                for c in campos
            ]
            for o in candidatas
        ],
        dtype=float,
    )

    escala = StandardScaler().fit(np.vstack([alvo, matriz]))  # ignora NaN no ajuste
    raiz_pesos = np.sqrt([pesos.get(c, 1.0) for c in campos])
    alvo_p = escala.transform(alvo) * raiz_pesos
    matriz_p = escala.transform(matriz) * raiz_pesos  # NaN continua NaN
    distancias = nan_euclidean_distances(alvo_p, matriz_p)[0]

    peso_col = np.array([pesos.get(c, 1.0) for c in campos])
    cobertura = (~np.isnan(matriz) * peso_col).sum(axis=1) / peso_col.sum()
    sem_dados = np.isnan(distancias)
    score = np.where(sem_dados, -1.0, cobertura / (1.0 + np.nan_to_num(distancias)))

    # Maior similaridade primeiro; sem dados no fim; empate desfeito pelo nome. Só as `limite`
    # primeiras viram objetos (a ordenação é vetorizada, para milhares de candidatas).
    nomes = np.array([str(o.get("nome", "")) for o in candidatas])
    # Arredondar evita que ruído de ponto flutuante decida empates (e dependa da ordem de entrada).
    ordem = np.lexsort((nomes, -np.round(score, 6)))[:limite]

    resultados = []
    for i in ordem:
        linha = matriz[i]
        comparacoes = [
            _comparar(c, float(params_pedido[c]), None if np.isnan(v) else float(v))
            for c, v in zip(campos, linha, strict=True)
        ]
        vazio = bool(sem_dados[i])
        resultados.append(
            Resultado(
                obra_id=candidatas[i].get("id"),
                nome=candidatas[i].get("nome", ""),
                similaridade=None if vazio else round(float(score[i]), 4),
                distancia=None if vazio else round(float(distancias[i]), 4),
                cobertura=None if vazio else round(float(cobertura[i]), 4),
                comparacoes=comparacoes,
                requer_validacao_engenharia=any(c.situacao == "alerta" for c in comparacoes),
            )
        )
    return Ranking(resultados[:limite], campos, lacunas, descartadas)
