"""Empresas (tenants), planos, usuários, grupos e permissões. Ver docs/migrations/README.md."""

import uuid
from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, String, Table, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, EmpresaMixin, TimestampMixin, UUIDMixin


class Plano(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "plano"

    codigo: Mapped[str] = mapped_column(String(40), unique=True)  # free, pro, enterprise
    nome: Mapped[str] = mapped_column(String(80))
    max_usuarios: Mapped[int | None]  # None = ilimitado
    max_buscas_mes: Mapped[int | None]
    ativo: Mapped[bool] = mapped_column(default=True, server_default=text("true"))


class Empresa(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "empresa"

    nome: Mapped[str] = mapped_column(String(200))
    cnpj: Mapped[str | None] = mapped_column(String(14), unique=True)  # só dígitos
    plano_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("plano.id"), index=True)
    ativa: Mapped[bool] = mapped_column(default=True, server_default=text("true"))

    # Endereço da sede (opcional; campo ausente fica nulo, nunca presumido).
    cep: Mapped[str | None] = mapped_column(String(8))  # só dígitos
    logradouro: Mapped[str | None] = mapped_column(String(200))
    numero: Mapped[str | None] = mapped_column(String(20))
    complemento: Mapped[str | None] = mapped_column(String(100))
    bairro: Mapped[str | None] = mapped_column(String(120))
    cidade: Mapped[str | None] = mapped_column(String(120))
    uf: Mapped[str | None] = mapped_column(String(2))

    # Aceite dos termos de uso no cadastro: versão, quando e quem aceitou.
    termos_versao: Mapped[str | None] = mapped_column(String(20))
    termos_aceitos_em: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    termos_aceitos_por: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("usuario.id", ondelete="SET NULL")
    )

    plano: Mapped[Plano] = relationship()


class Usuario(UUIDMixin, TimestampMixin, Base):
    """Vínculo com a conta do Firebase. Senha, sessão e token ficam só no Firebase."""

    __tablename__ = "usuario"

    firebase_uid: Mapped[str] = mapped_column(String(128), unique=True)
    email: Mapped[str] = mapped_column(String(320), index=True)  # cópia, em minúsculas
    nome: Mapped[str | None] = mapped_column(String(200))  # cópia do Firebase


class Grupo(UUIDMixin, TimestampMixin, Base):
    """empresa_id nulo = grupo padrão do sistema (admin, comercial, engenheiro)."""

    __tablename__ = "grupo"
    __table_args__ = (UniqueConstraint("empresa_id", "codigo", postgresql_nulls_not_distinct=True),)

    empresa_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("empresa.id", ondelete="CASCADE")
    )
    codigo: Mapped[str] = mapped_column(String(40))
    nome: Mapped[str] = mapped_column(String(80))
    descricao: Mapped[str | None] = mapped_column(String(255))

    permissoes: Mapped[list["Permissao"]] = relationship(secondary="grupo_permissao")


class Permissao(UUIDMixin, Base):
    """Formato `recurso:acao`, ex.: `orcamento:criar`. O código checa a permissão, não o grupo."""

    __tablename__ = "permissao"

    codigo: Mapped[str] = mapped_column(String(80), unique=True)
    descricao: Mapped[str | None] = mapped_column(String(255))


grupo_permissao = Table(
    "grupo_permissao",
    Base.metadata,
    Column("grupo_id", ForeignKey("grupo.id", ondelete="CASCADE"), primary_key=True),
    Column(
        "permissao_id",
        ForeignKey("permissao.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    ),
)


class Membro(UUIDMixin, EmpresaMixin, TimestampMixin, Base):
    """Acesso de um usuário a uma empresa, com um grupo. Desativar corta só aquela empresa."""

    __tablename__ = "membro"
    __table_args__ = (UniqueConstraint("empresa_id", "usuario_id"),)

    usuario_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("usuario.id", ondelete="CASCADE"), index=True
    )
    grupo_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("grupo.id"), index=True)
    ativo: Mapped[bool] = mapped_column(default=True, server_default=text("true"))

    usuario: Mapped[Usuario] = relationship()
    grupo: Mapped[Grupo] = relationship()
