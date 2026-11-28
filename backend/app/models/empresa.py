import uuid
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, ForeignKey, String, true
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.mixins import uuid_pk

if TYPE_CHECKING:
    from app.models.plano import Plano


class Empresa(TimestampMixin, Base):
    """O tenant (M2 do MoSCoW). Todo dado de negócio pertence a uma empresa."""

    __tablename__ = "empresa"
    __table_args__ = (
        # Regex só existe no Postgres; nos testes em SQLite o CHECK não é criado.
        CheckConstraint("cnpj IS NULL OR cnpj ~ '^[0-9]{14}$'", name="cnpj_digitos").ddl_if(
            dialect="postgresql"
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    nome: Mapped[str] = mapped_column(String(200))
    # Só dígitos; opcional no MVP.
    cnpj: Mapped[str | None] = mapped_column(String(14), unique=True)
    plano_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("plano.id"), index=True)
    ativa: Mapped[bool] = mapped_column(Boolean, server_default=true())

    plano: Mapped["Plano"] = relationship()
