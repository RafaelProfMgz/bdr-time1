import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    MetaData,
    UniqueConstraint,
    func,
    text,
)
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


def uq_empresa_id(tabela: str) -> UniqueConstraint:
    """Alvo das FKs compostas: permite referenciar (empresa_id, id) desta tabela."""
    return UniqueConstraint("empresa_id", "id", name=f"uq_{tabela}_empresa_id_id")


def fk_mesma_empresa(tabela: str, coluna: str, alvo: str) -> ForeignKeyConstraint:
    """Garante no banco que `coluna` aponta para um registro da mesma empresa.

    Convive com a FK simples da coluna (que define o ON DELETE). MATCH SIMPLE: coluna nula
    não é checada, então o SET NULL da FK simples continua funcionando.
    """
    return ForeignKeyConstraint(
        ["empresa_id", coluna],
        [f"{alvo}.empresa_id", f"{alvo}.id"],
        name=f"fk_{tabela}_{coluna}_mesma_empresa",
    )


def check_in(coluna: str, valores: type[enum.StrEnum]) -> str:
    """Texto de CHECK que restringe a coluna aos valores do enum."""
    lista = ", ".join(f"'{v.value}'" for v in valores)
    return f"{coluna} IN ({lista})"
