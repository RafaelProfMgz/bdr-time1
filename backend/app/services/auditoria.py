"""Registro de auditoria (log_auditoria): quem fez, o quê, antes e depois. Sem senha nem token."""

import uuid
from decimal import Decimal
from typing import Any

from sqlalchemy.orm import Session

from app.models.log import LogAuditoria
from app.services.acesso_service import Contexto


def _valor(v: Any) -> Any:
    """Converte para JSON, inclusive dentro de listas e dicionários (ex.: itens excluídos)."""
    if isinstance(v, dict):
        return {k: _valor(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [_valor(x) for x in v]
    if isinstance(v, (Decimal, uuid.UUID)):
        return str(v)
    if hasattr(v, "isoformat"):
        return v.isoformat()
    return v


def _json(d: dict[str, Any] | None) -> dict[str, Any] | None:
    return None if d is None else _valor(d)


def auditar(
    db: Session,
    ctx: Contexto,
    acao: str,
    entidade: str,
    entidade_id: Any,
    *,
    antes: dict[str, Any] | None = None,
    depois: dict[str, Any] | None = None,
) -> None:
    """Adiciona à sessão; quem chama faz o commit junto com a alteração."""
    db.add(
        LogAuditoria(
            empresa_id=ctx.empresa.id if ctx.empresa else None,
            usuario_id=ctx.usuario.id,
            acao=acao,
            entidade=entidade,
            entidade_id=str(entidade_id),
            dados_antes=_json(antes),
            dados_depois=_json(depois),
        )
    )
