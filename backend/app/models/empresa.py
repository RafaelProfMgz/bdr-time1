from sqlalchemy import Boolean, String, true
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin


class Empresa(TimestampMixin, Base):
    """Cliente do SaaS (M2 do MoSCoW). Todo dado de domínio pertence a uma empresa.

    O id é o valor da custom claim `empresa_id` no token do Firebase.
    """

    __tablename__ = "empresa"

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(String(200))
    slug: Mapped[str] = mapped_column(String(60), unique=True)
    ativa: Mapped[bool] = mapped_column(Boolean, server_default=true())
