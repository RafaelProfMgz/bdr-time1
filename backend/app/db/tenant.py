"""Contexto de empresa por transação, lido pelas políticas de RLS (ver `app/db/rls.py`)."""

import uuid

from sqlalchemy import Connection, event, text
from sqlalchemy.orm import Session, SessionTransaction


def fixar_contexto(
    db: Session,
    *,
    empresa_id: uuid.UUID | None = None,
    usuario_id: uuid.UUID | None = None,
    firebase_uid: str | None = None,
) -> None:
    """Define quem está agindo. Vale para esta e para as próximas transações da sessão.

    O `empresa_id` vem do vínculo (`membro`) conferido no backend, nunca do corpo da requisição.
    """
    db.info["contexto"] = {
        "app.empresa_id": str(empresa_id) if empresa_id else "",
        "app.usuario_id": str(usuario_id) if usuario_id else "",
        "app.firebase_uid": firebase_uid or "",
    }
    _aplicar(db)


_SET = text("SELECT set_config(:chave, :valor, true)")


def _aplicar(db: Session) -> None:
    for chave, valor in db.info.get("contexto", {}).items():
        # is_local = true: vale só até o fim da transação, e é reaplicado a cada nova.
        db.execute(_SET, {"chave": chave, "valor": valor})


@event.listens_for(Session, "after_begin")
def _reaplicar_ao_iniciar(db: Session, _transacao: SessionTransaction, conexao: Connection) -> None:
    # commit() encerra a transação e descarta o contexto: sem isto a próxima ficaria sem empresa.
    for chave, valor in db.info.get("contexto", {}).items():
        conexao.execute(_SET, {"chave": chave, "valor": valor})
