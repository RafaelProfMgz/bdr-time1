import uuid
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    false,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.mixins import EmpresaMixin
from app.models.revisao import StatusRevisao, status_revisao_enum

if TYPE_CHECKING:
    from app.models.documento import Documento


class CampoExtraido(EmpresaMixin, TimestampMixin, Base):
    """Valor candidato extraído de um documento, sempre com a evidência (etapas 2.6 a 2.9).

    `valor_original` nulo significa "não identificado": nada é presumido.
    """

    __tablename__ = "campo_extraido"
    __table_args__ = (
        CheckConstraint(
            "confianca IS NULL OR (confianca >= 0 AND confianca <= 1)", name="confianca"
        ),
        CheckConstraint("pagina IS NULL OR pagina >= 1", name="pagina"),
        CheckConstraint("linha IS NULL OR linha >= 1", name="linha"),
        # Sem valor original não há valor normalizado: a normalização nunca cria dado.
        CheckConstraint(
            "valor_original IS NOT NULL OR valor_numerico IS NULL", name="normalizado_sem_original"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    documento_id: Mapped[int] = mapped_column(ForeignKey("documento.id"), index=True)
    # Nome do campo, ex.: "volume_concreto", "tipo_estaca" (seção 1.2 do plano).
    campo: Mapped[str] = mapped_column(String(80), index=True)

    # Valor como aparece na fonte e a forma normalizada pelo unidades.yaml (etapa 2.7).
    valor_original: Mapped[str | None] = mapped_column(Text)
    unidade_original: Mapped[str | None] = mapped_column(String(40))
    valor_numerico: Mapped[Decimal | None] = mapped_column(Numeric(18, 6))
    unidade: Mapped[str | None] = mapped_column(String(40))

    # Evidência (etapa 2.8): página do PDF ou aba/linha/célula da planilha e o trecho.
    pagina: Mapped[int | None] = mapped_column(Integer)
    aba: Mapped[str | None] = mapped_column(String(120))
    linha: Mapped[int | None] = mapped_column(Integer)
    celula: Mapped[str | None] = mapped_column(String(20))
    trecho: Mapped[str | None] = mapped_column(Text)
    confianca: Mapped[float | None]

    # Campos como cliente ficam visíveis só a grupos autorizados (etapa 1.7).
    restrito: Mapped[bool] = mapped_column(Boolean, server_default=false())

    status: Mapped[StatusRevisao] = mapped_column(
        status_revisao_enum(), default=StatusRevisao.PENDENTE, index=True
    )
    revisado_por_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("usuario.id"))
    revisado_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Obrigatória ao corrigir ou rejeitar (etapa 3.4); a regra fica no serviço de revisão.
    justificativa: Mapped[str | None] = mapped_column(Text)

    documento: Mapped["Documento"] = relationship(back_populates="campos")
