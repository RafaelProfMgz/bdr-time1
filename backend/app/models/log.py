"""Logs só de INSERT. Sem FK de propósito: precisam sobreviver à exclusão de usuário e empresa."""

import enum
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, CheckConstraint, DateTime, Identity, Index, String, func, text
from sqlalchemy.dialects.postgresql import INET, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, check_in


class EventoAcesso(enum.StrEnum):
    LOGIN = "login"
    TROCA_EMPRESA = "troca_empresa"
    ACESSO_NEGADO = "acesso_negado"


class MetodoLogin(enum.StrEnum):
    SENHA = "password"
    GOOGLE = "google.com"
    MICROSOFT = "microsoft.com"


class AcaoAuditoria(enum.StrEnum):
    CRIAR = "criar"
    ALTERAR = "alterar"
    EXCLUIR = "excluir"


class LogAcesso(Base):
    __tablename__ = "log_acesso"
    __table_args__ = (
        CheckConstraint(check_in("evento", EventoAcesso), name="evento_valido"),
        CheckConstraint(
            f"metodo IS NULL OR {check_in('metodo', MetodoLogin)}", name="metodo_valido"
        ),
        CheckConstraint("evento <> 'login' OR auth_time IS NOT NULL", name="login_tem_auth_time"),
        # Uma linha de 'login' por sessão do Firebase, mesmo com requisições em paralelo.
        Index(
            "uq_log_acesso_sessao",
            "firebase_uid",
            "auth_time",
            unique=True,
            postgresql_where=text("evento = 'login'"),
        ),
        Index("ix_log_acesso_usuario_id", "usuario_id", text("criado_em DESC")),
        Index("ix_log_acesso_empresa_id", "empresa_id", text("criado_em DESC")),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    usuario_id: Mapped[uuid.UUID | None]
    empresa_id: Mapped[uuid.UUID | None]
    firebase_uid: Mapped[str] = mapped_column(String(128))
    evento: Mapped[str] = mapped_column(String(30))
    metodo: Mapped[str | None] = mapped_column(String(30))
    auth_time: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    motivo: Mapped[str | None] = mapped_column(String(255))
    ip: Mapped[str | None] = mapped_column(INET)
    user_agent: Mapped[str | None] = mapped_column(String(512))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class LogAuditoria(Base):
    """Quem criou, alterou ou excluiu o quê, com o valor antes e depois. Sem senha nem token."""

    __tablename__ = "log_auditoria"
    __table_args__ = (
        CheckConstraint(check_in("acao", AcaoAuditoria), name="acao_valida"),
        Index("ix_log_auditoria_empresa_id", "empresa_id", text("criado_em DESC")),
        Index("ix_log_auditoria_entidade", "entidade", "entidade_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    empresa_id: Mapped[uuid.UUID | None]  # nulo em ações globais (ex.: plano)
    usuario_id: Mapped[uuid.UUID | None]
    acao: Mapped[str] = mapped_column(String(30))
    entidade: Mapped[str] = mapped_column(String(60))  # nome da tabela
    entidade_id: Mapped[str] = mapped_column(String(64))  # texto: aceita uuid e int
    dados_antes: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    dados_depois: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    ip: Mapped[str | None] = mapped_column(INET)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
