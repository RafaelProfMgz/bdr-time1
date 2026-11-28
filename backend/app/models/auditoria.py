import enum
from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, Enum, ForeignKey, Index, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

# JSONB no Postgres; JSON genérico nos testes com SQLite.
JSON_DADOS = JSON().with_variant(JSONB, "postgresql")


class AcaoAuditoria(enum.StrEnum):
    CRIAR = "criar"
    ALTERAR = "alterar"
    APROVAR = "aprovar"
    REJEITAR = "rejeitar"
    EXCLUIR = "excluir"


class Auditoria(Base):
    """Registro imutável de quem criou, alterou ou aprovou o quê e quando (etapa 1.8).

    Sem `atualizado_em`: linhas de auditoria não são alteradas.
    `usuario_id` nulo indica ação do sistema (ex.: worker de extração).
    """

    __tablename__ = "auditoria"
    __table_args__ = (Index("ix_auditoria_entidade", "entidade", "entidade_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    empresa_id: Mapped[int | None] = mapped_column(ForeignKey("empresa.id"), index=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"), index=True)
    acao: Mapped[AcaoAuditoria] = mapped_column(
        Enum(AcaoAuditoria, name="acao_auditoria", values_callable=lambda e: [m.value for m in e])
    )
    entidade: Mapped[str] = mapped_column(String(60))
    entidade_id: Mapped[int]
    dados_antes: Mapped[dict[str, Any] | None] = mapped_column(JSON_DADOS)
    dados_depois: Mapped[dict[str, Any] | None] = mapped_column(JSON_DADOS)
    justificativa: Mapped[str | None] = mapped_column(Text)
    criado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
