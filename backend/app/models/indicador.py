from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Column, ForeignKey, Numeric, String, Table, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.mixins import EmpresaMixin

if TYPE_CHECKING:
    from app.models.campo_extraido import CampoExtraido
    from app.models.obra import Obra

# Campos aprovados usados no cálculo de cada indicador (origem visível, etapa 3.6).
indicador_origem = Table(
    "indicador_origem",
    Base.metadata,
    Column("indicador_id", ForeignKey("indicador.id", ondelete="CASCADE"), primary_key=True),
    Column("campo_extraido_id", ForeignKey("campo_extraido.id"), primary_key=True),
)


class Indicador(EmpresaMixin, TimestampMixin, Base):
    """Indicador derivado só de campos aprovados, ex.: kg de aço por m³ de concreto."""

    __tablename__ = "indicador"
    __table_args__ = (UniqueConstraint("obra_id", "nome", name="uq_indicador_obra_nome"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    obra_id: Mapped[int] = mapped_column(ForeignKey("obra.id"), index=True)
    nome: Mapped[str] = mapped_column(String(80))
    valor: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    unidade: Mapped[str] = mapped_column(String(40))
    formula: Mapped[str] = mapped_column(Text)

    obra: Mapped["Obra"] = relationship(back_populates="indicadores")
    origens: Mapped[list["CampoExtraido"]] = relationship(secondary=indicador_origem)
