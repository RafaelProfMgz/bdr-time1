import uuid

from sqlalchemy import Boolean, CheckConstraint, String, true
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin
from app.models.mixins import uuid_pk

PLANO_PADRAO = "free"


class Plano(TimestampMixin, Base):
    """Plano do SaaS e seus limites. Limite nulo = ilimitado. Sem cobrança no MVP."""

    __tablename__ = "plano"
    __table_args__ = (
        CheckConstraint(
            "(max_usuarios IS NULL OR max_usuarios > 0) "
            "AND (max_buscas_mes IS NULL OR max_buscas_mes > 0)",
            name="limites_positivos",
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    codigo: Mapped[str] = mapped_column(String(40), unique=True)
    nome: Mapped[str] = mapped_column(String(80))
    max_usuarios: Mapped[int | None]
    max_buscas_mes: Mapped[int | None]
    ativo: Mapped[bool] = mapped_column(Boolean, server_default=true())
