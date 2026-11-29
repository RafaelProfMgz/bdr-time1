import enum
import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import (
    Base,
    EmpresaMixin,
    TimestampMixin,
    UUIDMixin,
    check_in,
    fk_mesma_empresa,
    uq_empresa_id,
)

if TYPE_CHECKING:
    from app.models.documento import Documento


class StatusObra(enum.StrEnum):
    PLANEJADA = "planejada"
    EM_ANDAMENTO = "em_andamento"
    CONCLUIDA = "concluida"


class Obra(EmpresaMixin, TimestampMixin, Base):
    """Obra executada (referência histórica) ou em andamento. Pertence a uma empresa."""

    __tablename__ = "obra"
    __table_args__ = (
        uq_empresa_id("obra"),
        fk_mesma_empresa("obra", "cliente_id", "cliente"),
        CheckConstraint(check_in("status", StatusObra), name="status_valido"),
        CheckConstraint("area_m2 IS NULL OR area_m2 > 0", name="area_positiva"),
        CheckConstraint("fim IS NULL OR inicio IS NULL OR fim >= inicio", name="datas_coerentes"),
        Index("ix_obra_empresa_id_tipologia", "empresa_id", "tipologia"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    cliente_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("cliente.id", ondelete="SET NULL"), index=True
    )
    nome: Mapped[str] = mapped_column(String(200))
    codigo: Mapped[str | None] = mapped_column(String(30))  # número interno da obra, ex.: 723
    tipologia: Mapped[str] = mapped_column(String(80), index=True)
    cidade: Mapped[str | None] = mapped_column(String(120))
    uf: Mapped[str | None] = mapped_column(String(2))
    ano: Mapped[int | None]
    # Nulo = não identificado. Nunca preencher com valor presumido.
    area_m2: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    status: Mapped[str] = mapped_column(
        String(20), default=StatusObra.CONCLUIDA.value, server_default=StatusObra.CONCLUIDA.value
    )
    inicio: Mapped[date | None]
    fim: Mapped[date | None]
    # Última indexação no Meilisearch; nulo ou anterior a `atualizado_em` = pendente.
    indexado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    documentos: Mapped[list["Documento"]] = relationship(
        back_populates="obra", foreign_keys="Documento.obra_id"
    )


class ObraFuncionario(UUIDMixin, EmpresaMixin, TimestampMixin, Base):
    """Alocação de um funcionário (mão de obra) em uma obra."""

    __tablename__ = "obra_funcionario"
    __table_args__ = (
        fk_mesma_empresa("obra_funcionario", "obra_id", "obra"),
        fk_mesma_empresa("obra_funcionario", "funcionario_id", "funcionario"),
        Index("ix_obra_funcionario_empresa_id", "empresa_id"),
        CheckConstraint("fim IS NULL OR fim >= inicio", name="datas_coerentes"),
        CheckConstraint("horas_previstas IS NULL OR horas_previstas >= 0", name="horas_positivas"),
        Index("uq_obra_funcionario_periodo", "obra_id", "funcionario_id", "inicio", unique=True),
        Index("ix_obra_funcionario_funcionario_id", "funcionario_id"),
    )

    obra_id: Mapped[int] = mapped_column(ForeignKey("obra.id", ondelete="CASCADE"))
    funcionario_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("funcionario.id", ondelete="CASCADE")
    )
    inicio: Mapped[date]
    fim: Mapped[date | None]
    horas_previstas: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
