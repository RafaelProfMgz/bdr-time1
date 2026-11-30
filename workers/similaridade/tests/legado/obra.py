from dataclasses import dataclass
from decimal import Decimal


@dataclass(frozen=True)
class ObraReferencia:
    """Substituto mínimo do schema do backend legado, com os campos que o ranking lê."""

    id: int
    tipologia: str
    area_m2: Decimal | None = None
    capacidade: Decimal | None = None
    comprimento: Decimal | None = None
    largura: Decimal | None = None
    altura: Decimal | None = None
    fundacao: str | None = None
    uf: str | None = None
