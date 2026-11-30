"""Regenera os casos congelados usando o algoritmo legado de similaridade."""

from __future__ import annotations

import json
import sys
from dataclasses import asdict, dataclass
from decimal import Decimal
from pathlib import Path

DESTINO = Path(__file__).resolve().parent
RAIZ = DESTINO.parents[2]
SERVICO = RAIZ / "services" / "similaridade"
sys.path.insert(0, str(SERVICO))

from tests.legado.semelhanca_legado import Chaves, ranquear

FIXTURE_VERSION = "traco-legado-v1"
ALGORITMO = "services/similaridade/tests/legado/semelhanca_legado.py"


@dataclass(frozen=True)
class ObraReferencia:
    """Obra candidata com os campos que a fixture grava. A ordem dos campos é a do JSON."""

    id: int
    nome: str
    tipologia: str
    cidade: str | None
    uf: str | None
    ano: int | None
    area_m2: Decimal | None
    status: str
    comprimento: Decimal | None
    largura: Decimal | None
    altura: Decimal | None
    capacidade: Decimal | None
    fundacao: str | None
    arquivo: str | None


def obra(
    identificador: str,
    nome: str,
    *,
    tipologia: str,
    area: float | None = None,
    capacidade: float | None = None,
    comprimento: float | None = None,
    largura: float | None = None,
    altura: float | None = None,
    fundacao: str | None = None,
    cidade: str | None = None,
    uf: str | None = None,
    ano: int | None = None,
) -> ObraReferencia:
    def decimal(valor: float | None) -> Decimal | None:
        return None if valor is None else Decimal(str(valor))

    return ObraReferencia(
        id=int(identificador[1:]) + 1,
        nome=nome,
        tipologia=tipologia,
        cidade=cidade,
        uf=uf,
        ano=ano,
        area_m2=decimal(area),
        status="aprovado",
        comprimento=decimal(comprimento),
        largura=decimal(largura),
        altura=decimal(altura),
        capacidade=decimal(capacidade),
        fundacao=fundacao,
        arquivo=None,
    )


def serializar_chaves(chaves: Chaves) -> dict[str, object]:
    return {
        campo: getattr(chaves, campo)
        for campo in (
            "tipologia",
            "area",
            "capacidade",
            "comprimento",
            "largura",
            "altura",
            "fundacao",
            "uf",
        )
    }


def serializar_obra(item: ObraReferencia, identificador: str) -> dict[str, object]:
    dados = {campo: str(valor) if isinstance(valor, Decimal) else valor for campo, valor in asdict(item).items()}
    dados["id_fixture"] = identificador
    return dados


def congelar(nome: str, descricao: str, chaves: Chaves, candidatos: list[tuple[str, ObraReferencia]]) -> None:
    resultados = ranquear(chaves, [candidato for _, candidato in candidatos])
    ids_por_obra = {id(candidato): identificador for identificador, candidato in candidatos}
    esperado = [
        {
            "id_fixture": ids_por_obra[id(resultado.obra)],
            "nota": resultado.similaridade,
            "diferencas": [
                {"campo": diferenca.campo, "diferenca_pct": diferenca.diferenca_pct}
                for diferenca in resultado.comparados
            ],
            "ausentes": resultado.ausentes,
        }
        for resultado in resultados
    ]
    conteudo = {
        "versao_fixture": FIXTURE_VERSION,
        "algoritmo": ALGORITMO,
        "descricao": descricao,
        "pedido": serializar_chaves(chaves),
        "candidatos": [serializar_obra(candidato, identificador) for identificador, candidato in candidatos],
        "esperado": {
            "ordem": [resultado["id_fixture"] for resultado in esperado],
            "resultados": esperado,
        },
    }
    (DESTINO / f"{nome}.json").write_text(
        json.dumps(conteudo, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def main() -> None:
    congelar(
        "ranking-12-candidatas-limite-8",
        "Caso de referência da etapa 0.2: 12 candidatas e somente oito resultados.",
        Chaves(tipologia="Galpão", area=1000),
        [
            (
                f"A{i:02d}",
                obra(f"A{i:02d}", f"Galpão A{i:02d}", tipologia="Galpão", area=1000 + i * 8),
            )
            for i in range(12)
        ],
    )
    congelar(
        "ranking-dados-ausentes",
        "Campos não identificados permanecem ausentes e reduzem a cobertura.",
        Chaves(tipologia="Galpão industrial", area=1000, capacidade=50, fundacao="Sapata corrida"),
        [
            ("M00", obra("M00", "Galpão completo", tipologia="Galpão industrial", area=1000, capacidade=50, fundacao="Sapata corrida")),
            ("M01", obra("M01", "Galpão sem capacidade", tipologia="Galpão industrial", area=1000, fundacao="Sapata corrida")),
            ("M02", obra("M02", "Galpão sem área", tipologia="Galpão industrial", capacidade=50, fundacao="Sapata corrida")),
            ("M03", obra("M03", "Galpão sem dados", tipologia="Galpão industrial")),
        ],
    )
    congelar(
        "ranking-valores-zero",
        "Zero é um valor informado e não uma lacuna.",
        Chaves(tipologia="Reservatório", area=0, capacidade=0),
        [
            ("Z00", obra("Z00", "Reservatório zero", tipologia="Reservatório", area=0, capacidade=0)),
            ("Z01", obra("Z01", "Reservatório com área", tipologia="Reservatório", area=100, capacidade=0)),
            ("Z02", obra("Z02", "Reservatório sem capacidade", tipologia="Reservatório", area=0)),
        ],
    )
    congelar(
        "ranking-campo-constante",
        "A escala relativa do legado é usada quando todas as áreas candidatas são constantes.",
        Chaves(tipologia="Centro logístico", area=5000),
        [
            ("C00", obra("C00", "Centro constante um", tipologia="Centro logístico", area=4800)),
            ("C01", obra("C01", "Centro constante dois", tipologia="Centro logístico", area=4800)),
            ("C02", obra("C02", "Centro constante três", tipologia="Centro logístico", area=4800)),
        ],
    )
    congelar(
        "ranking-tipologia-e-fundacao",
        "Tipologia e fundação diferentes entram na distância categórica do algoritmo legado.",
        Chaves(tipologia="Galpão industrial", area=1200, fundacao="Estaca hélice contínua"),
        [
            ("F00", obra("F00", "Galpão hélice", tipologia="Galpão industrial", area=1200, fundacao="Hélice contínua")),
            ("F01", obra("F01", "Galpão sapata", tipologia="Galpão industrial", area=1200, fundacao="Sapata corrida")),
            ("F02", obra("F02", "Silo hélice", tipologia="Silo metálico", area=1200, fundacao="Estaca hélice contínua")),
        ],
    )
    congelar(
        "ranking-empate",
        "Empates preservam a ordem de entrada porque o legado ordena somente pela nota.",
        Chaves(tipologia="Edifício administrativo", area=900, uf="SP"),
        [
            ("T00", obra("T00", "Edifício primeiro", tipologia="Edifício administrativo", area=900, uf="SP")),
            ("T01", obra("T01", "Edifício segundo", tipologia="Edifício administrativo", area=900, uf="SP")),
            ("T02", obra("T02", "Edifício distante", tipologia="Edifício administrativo", area=1200, uf="SP")),
        ],
    )
    congelar(
        "ranking-sem-candidatos",
        "Sem candidatas, o legado devolve uma lista vazia.",
        Chaves(tipologia="Ponte", comprimento=40),
        [],
    )
    congelar(
        "ranking-conjunto-grande",
        "Conjunto com 32 candidatas para validar ordenação e corte após oito resultados.",
        Chaves(tipologia="Armazém graneleiro", area=3000, capacidade=15000, fundacao="Radier", uf="GO"),
        [
            (
                f"G{i:02d}",
                obra(
                    f"G{i:02d}",
                    f"Armazém sintético {i:02d}",
                    tipologia="Armazém graneleiro" if i % 5 else "Galpão logístico",
                    area=3000 + i * 55,
                    capacidade=15000 + i * 350,
                    fundacao="Radier" if i % 4 else "Sapata corrida",
                    uf="GO" if i % 6 else "MT",
                ),
            )
            for i in range(32)
        ],
    )


if __name__ == "__main__":
    main()
