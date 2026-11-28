import uuid
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.mixins import EmpresaMixin
from app.models.revisao import StatusRevisao, status_revisao_enum

if TYPE_CHECKING:
    from app.models.documento import Documento


class ItemPlanilha(EmpresaMixin, TimestampMixin, Base):
    """Linha de planilha de obra normalizada, com aba e linha de origem (etapa 2.5).

    A obra vem do documento (`documento.obra_id`), sem cópia para não divergir.
    """

    __tablename__ = "item_planilha"
    __table_args__ = (
        UniqueConstraint("documento_id", "aba", "linha", name="uq_item_planilha_origem"),
        CheckConstraint("linha >= 1", name="linha"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    documento_id: Mapped[int] = mapped_column(ForeignKey("documento.id"), index=True)
    aba: Mapped[str] = mapped_column(String(120))
    linha: Mapped[int]

    descricao: Mapped[str | None] = mapped_column(Text)
    unidade_original: Mapped[str | None] = mapped_column(String(40))
    unidade: Mapped[str | None] = mapped_column(String(40))
    quantidade: Mapped[Decimal | None] = mapped_column(Numeric(18, 6))
    coeficiente: Mapped[Decimal | None] = mapped_column(Numeric(18, 6))
    # Restrito (etapa 1.7): só quem tem a permissão `preco:ver`.
    custo_unitario: Mapped[Decimal | None] = mapped_column(Numeric(18, 4))

    status: Mapped[StatusRevisao] = mapped_column(
        status_revisao_enum(), default=StatusRevisao.PENDENTE, index=True
    )
    revisado_por_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuario.id"))
    revisado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    justificativa: Mapped[str | None] = mapped_column(Text)

    documento: Mapped["Documento"] = relationship(back_populates="itens")
