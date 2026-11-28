import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, MetaData, func, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

# Nomes previsíveis para constraints, necessários para migrações Alembic estáveis.
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class TimestampMixin:
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    atualizado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class UUIDMixin:
    """Chave uuid gerada pelo Postgres (gen_random_uuid) ou pela aplicação."""

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )


class EmpresaMixin:
    """Dono do registro. Toda tabela de negócio tem; o Postgres isola por ele (RLS).

    Ao criar uma tabela nova com este mixin, registre-a em `app/db/rls.py`.
    """

    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresa.id", ondelete="CASCADE"))


def check_in(coluna: str, valores: type[enum.StrEnum]) -> str:
    """Texto de CHECK que restringe a coluna aos valores do enum."""
    lista = ", ".join(f"'{v.value}'" for v in valores)
    return f"{coluna} IN ({lista})"
