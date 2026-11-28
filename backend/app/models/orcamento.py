import enum
import uuid
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, ForeignKey, Integer, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.mixins import EmpresaMixin, uuid_pk

if TYPE_CHECKING:
    from app.models.material import Material
    from app.models.usuario import Usuario


class StatusOrcamento(enum.StrEnum):
    RASCUNHO = "rascunho"
    FINALIZADO = "finalizado"


class Orcamento(EmpresaMixin, TimestampMixin, Base):
    """Orçamento montado e alimentado pelo usuário (M13/M14 do MoSCoW, validação humana)."""

    __tablename__ = "orcamento"
    __table_args__ = (CheckConstraint("status IN ('rascunho', 'finalizado')", name="status"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    titulo: Mapped[str] = mapped_column(String(200))
    descricao: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(
        String(20), default=StatusOrcamento.RASCUNHO, server_default=StatusOrcamento.RASCUNHO.value
    )
    autor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("usuario.id"), index=True)

    autor: Mapped["Usuario"] = relationship()
    itens: Mapped[list["OrcamentoItem"]] = relationship(
        back_populates="orcamento",
        cascade="all, delete-orphan",
        order_by="OrcamentoItem.ordem",
    )


class OrcamentoItem(EmpresaMixin, TimestampMixin, Base):
    """Linha do orçamento. O custo é restrito: só quem tem `preco:ver` lê ou grava."""

    __tablename__ = "orcamento_item"
    __table_args__ = (
        CheckConstraint("quantidade >= 0", name="quantidade"),
        CheckConstraint("custo_unitario IS NULL OR custo_unitario >= 0", name="custo_unitario"),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    orcamento_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orcamento.id", ondelete="CASCADE"), index=True
    )
    # Opcional: o item pode vir do catálogo ou ser digitado livremente.
    material_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("material.id"), index=True)
    descricao: Mapped[str] = mapped_column(String(300))
    unidade: Mapped[str] = mapped_column(String(20))
    quantidade: Mapped[Decimal] = mapped_column(Numeric(18, 4))
    custo_unitario: Mapped[Decimal | None] = mapped_column(Numeric(18, 4))
    observacao: Mapped[str | None] = mapped_column(Text)
    ordem: Mapped[int] = mapped_column(Integer, default=0, server_default="0")

    orcamento: Mapped[Orcamento] = relationship(back_populates="itens")
    material: Mapped["Material | None"] = relationship()
