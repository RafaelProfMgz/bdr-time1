"""Grupos, permissões e vínculo usuário × empresa (autorização fica no banco, não no token)."""

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    String,
    Table,
    UniqueConstraint,
    func,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.mixins import uuid_pk

if TYPE_CHECKING:
    from app.models.empresa import Empresa
    from app.models.usuario import Usuario

GRUPO_ADMIN = "admin"

grupo_permissao = Table(
    "grupo_permissao",
    Base.metadata,
    Column("grupo_id", ForeignKey("grupo.id", ondelete="CASCADE"), primary_key=True),
    Column("permissao_id", ForeignKey("permissao.id", ondelete="CASCADE"), primary_key=True),
    Index("ix_grupo_permissao_permissao_id", "permissao_id"),
)


class Permissao(Base):
    """Ação no formato `recurso:acao`. O código checa a permissão, nunca o nome do grupo."""

    __tablename__ = "permissao"
    __table_args__ = (
        CheckConstraint("codigo ~ '^[a-z_]+:[a-z_]+$'", name="formato").ddl_if(
            dialect="postgresql"
        ),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    codigo: Mapped[str] = mapped_column(String(80), unique=True)
    descricao: Mapped[str | None] = mapped_column(String(255))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Grupo(TimestampMixin, Base):
    """Grupo de permissões. `empresa_id` nulo = grupo padrão do sistema."""

    __tablename__ = "grupo"
    __table_args__ = (
        # NULLS NOT DISTINCT (Postgres 15+): impede dois grupos de sistema com o mesmo código.
        UniqueConstraint("empresa_id", "codigo", postgresql_nulls_not_distinct=True),
    )

    id: Mapped[uuid.UUID] = uuid_pk()
    empresa_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("empresa.id", ondelete="CASCADE")
    )
    codigo: Mapped[str] = mapped_column(String(40))
    nome: Mapped[str] = mapped_column(String(80))
    descricao: Mapped[str | None] = mapped_column(String(255))

    permissoes: Mapped[list[Permissao]] = relationship(secondary=grupo_permissao)


class Membro(TimestampMixin, Base):
    """Acesso de um usuário a uma empresa, com um grupo. Desativar corta só aquela empresa."""

    __tablename__ = "membro"
    __table_args__ = (UniqueConstraint("empresa_id", "usuario_id"),)

    id: Mapped[uuid.UUID] = uuid_pk()
    empresa_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("empresa.id", ondelete="CASCADE"))
    usuario_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("usuario.id", ondelete="CASCADE"), index=True
    )
    grupo_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("grupo.id"), index=True)
    ativo: Mapped[bool] = mapped_column(Boolean, server_default=true())

    empresa: Mapped["Empresa"] = relationship()
    usuario: Mapped["Usuario"] = relationship()
    grupo: Mapped[Grupo] = relationship()
