"""Log de acesso e log de auditoria.

Só recebem INSERT. Sem FK para usuario/empresa de propósito: o log sobrevive à exclusão.
Chave bigint (identity): alto volume, inserção sequencial, índice menor.
"""

import enum
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    JSON,
    BigInteger,
    CheckConstraint,
    DateTime,
    Identity,
    Index,
    Integer,
    String,
    Text,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import INET, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

# Tipos do Postgres com equivalente genérico para os testes em SQLite.
ID_LOG = BigInteger().with_variant(Integer, "sqlite")
JSON_DADOS = JSON().with_variant(JSONB, "postgresql")
IP = String(45).with_variant(INET, "postgresql")


class EventoAcesso(enum.StrEnum):
    LOGIN = "login"  # primeira requisição de uma sessão (auth_time novo no token)
    TROCA_EMPRESA = "troca_empresa"
    ACESSO_NEGADO = "acesso_negado"  # token válido, mas sem vínculo ou sem permissão


# Valores da claim firebase.sign_in_provider aceitos em log_acesso.metodo.
METODOS_LOGIN = ("password", "google.com", "microsoft.com")


class AcaoAuditoria(enum.StrEnum):
    CRIAR = "criar"
    ALTERAR = "alterar"
    EXCLUIR = "excluir"
    # Além da spec: decisões da revisão humana (Fase 3), com justificativa.
    APROVAR = "aprovar"
    REJEITAR = "rejeitar"


class LogAcesso(Base):
    __tablename__ = "log_acesso"
    __table_args__ = (
        CheckConstraint("evento IN ('login', 'troca_empresa', 'acesso_negado')", name="evento"),
        CheckConstraint(
            "metodo IS NULL OR metodo IN ('password', 'google.com', 'microsoft.com')",
            name="metodo",
        ),
        CheckConstraint("evento <> 'login' OR auth_time IS NOT NULL", name="login_tem_auth_time"),
        # Uma linha de 'login' por sessão do Firebase, mesmo com requisições em paralelo.
        Index(
            "uq_log_acesso_sessao",
            "firebase_uid",
            "auth_time",
            unique=True,
            postgresql_where=text("evento = 'login'"),
            sqlite_where=text("evento = 'login'"),
        ),
        Index("ix_log_acesso_usuario_id", "usuario_id", text("criado_em DESC")),
        Index("ix_log_acesso_empresa_id", "empresa_id", text("criado_em DESC")),
    )

    id: Mapped[int] = mapped_column(ID_LOG, Identity(always=True), primary_key=True)
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    empresa_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    firebase_uid: Mapped[str] = mapped_column(String(128))
    evento: Mapped[str] = mapped_column(String(30))
    metodo: Mapped[str | None] = mapped_column(String(30))
    auth_time: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    motivo: Mapped[str | None] = mapped_column(String(255))
    ip: Mapped[str | None] = mapped_column(IP)
    user_agent: Mapped[str | None] = mapped_column(String(512))
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class LogAuditoria(Base):
    """Cada criação, alteração e exclusão: quem, o quê, valor antes e depois (etapa 1.8).

    Nunca guarda token, senha nem conteúdo de documento. `usuario_id` nulo = ação do sistema.
    """

    __tablename__ = "log_auditoria"
    __table_args__ = (
        CheckConstraint(
            "acao IN ('criar', 'alterar', 'excluir', 'aprovar', 'rejeitar')", name="acao"
        ),
        Index("ix_log_auditoria_empresa_id", "empresa_id", text("criado_em DESC")),
        Index("ix_log_auditoria_entidade", "entidade", "entidade_id"),
    )

    id: Mapped[int] = mapped_column(ID_LOG, Identity(always=True), primary_key=True)
    empresa_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    usuario_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    acao: Mapped[str] = mapped_column(String(30))
    entidade: Mapped[str] = mapped_column(String(60))
    # Texto: aceita uuid e inteiro.
    entidade_id: Mapped[str] = mapped_column(String(64))
    dados_antes: Mapped[dict[str, Any] | None] = mapped_column(JSON_DADOS)
    dados_depois: Mapped[dict[str, Any] | None] = mapped_column(JSON_DADOS)
    justificativa: Mapped[str | None] = mapped_column(Text)
    ip: Mapped[str | None] = mapped_column(IP)
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
