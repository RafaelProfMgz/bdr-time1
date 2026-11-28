"""Quem é o usuário, a que empresas pertence e o que pode fazer (docs/migrations, fluxo de login).

A autenticação é do Firebase; aqui fica só a autorização, guardada no banco.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import insert, select
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.orm import Session, selectinload

from app.models import (
    METODOS_LOGIN,
    Empresa,
    EventoAcesso,
    Grupo,
    LogAcesso,
    LogAuditoria,
    Membro,
    Usuario,
)


class ContaSemEmail(Exception):
    """Conta do Firebase sem e-mail (ex.: login por telefone): o Traço exige e-mail."""


@dataclass(frozen=True)
class Origem:
    """Dados da requisição gravados nos logs."""

    ip: str | None = None
    user_agent: str | None = None


@dataclass(frozen=True)
class Vinculo:
    """Acesso ativo do usuário a uma empresa ativa."""

    membro: Membro
    empresa: Empresa
    grupo: Grupo
    permissoes: frozenset[str]


def _insert(db: Session, tabela: Any):
    """INSERT com ON CONFLICT do dialeto em uso (Postgres em produção, SQLite nos testes)."""
    dialeto = postgresql if db.get_bind().dialect.name == "postgresql" else sqlite
    return dialeto.insert(tabela)


def registrar_acesso(db: Session, claims: dict[str, Any], origem: Origem) -> Usuario:
    """Passos 5 e 6 do fluxo: upsert do usuário e uma linha de 'login' por sessão."""
    email = claims.get("email")
    if not email:
        raise ContaSemEmail()
    uid = claims["uid"]
    email = str(email).strip().lower()
    nome = claims.get("name")

    stmt = _insert(db, Usuario).values(id=uuid.uuid4(), firebase_uid=uid, email=email, nome=nome)
    db.execute(
        stmt.on_conflict_do_update(
            index_elements=[Usuario.firebase_uid],
            set_={"email": email, "nome": nome, "atualizado_em": datetime.now(UTC)},
        )
    )
    usuario = db.scalars(
        select(Usuario).where(Usuario.firebase_uid == uid).execution_options(populate_existing=True)
    ).one()

    auth_time = claims.get("auth_time")
    if auth_time is not None:
        metodo = (claims.get("firebase") or {}).get("sign_in_provider")
        db.execute(
            _insert(db, LogAcesso)
            .values(
                usuario_id=usuario.id,
                firebase_uid=uid,
                evento=EventoAcesso.LOGIN,
                metodo=metodo if metodo in METODOS_LOGIN else None,
                auth_time=datetime.fromtimestamp(int(auth_time), UTC),
                ip=origem.ip,
                user_agent=(origem.user_agent or "")[:512] or None,
            )
            .on_conflict_do_nothing()
        )
    db.commit()
    return usuario


def vinculos(db: Session, usuario_id: uuid.UUID) -> list[Vinculo]:
    """Passo 7: membros ativos de empresas ativas, com grupo e permissões."""
    membros = db.scalars(
        select(Membro)
        .join(Membro.empresa)
        .where(Membro.usuario_id == usuario_id, Membro.ativo, Empresa.ativa)
        .options(
            selectinload(Membro.empresa),
            selectinload(Membro.grupo).selectinload(Grupo.permissoes),
        )
        .order_by(Empresa.nome)
    ).all()
    return [
        Vinculo(
            membro=m,
            empresa=m.empresa,
            grupo=m.grupo,
            permissoes=frozenset(p.codigo for p in m.grupo.permissoes),
        )
        for m in membros
    ]


def registrar_negado(
    db: Session,
    usuario: Usuario,
    empresa_id: uuid.UUID | None,
    motivo: str,
    origem: Origem,
) -> None:
    db.execute(
        insert(LogAcesso).values(
            usuario_id=usuario.id,
            empresa_id=empresa_id,
            firebase_uid=usuario.firebase_uid,
            evento=EventoAcesso.ACESSO_NEGADO,
            motivo=motivo[:255],
            ip=origem.ip,
            user_agent=(origem.user_agent or "")[:512] or None,
        )
    )
    db.commit()


def auditar(
    db: Session,
    *,
    acao: str,
    entidade: str,
    entidade_id: uuid.UUID | int,
    usuario_id: uuid.UUID | None,
    empresa_id: uuid.UUID | None,
    antes: dict[str, Any] | None = None,
    depois: dict[str, Any] | None = None,
    origem: Origem | None = None,
) -> None:
    """Adiciona o registro à sessão; quem chama faz o commit junto com a alteração."""
    db.add(
        LogAuditoria(
            acao=acao,
            entidade=entidade,
            entidade_id=str(entidade_id),
            usuario_id=usuario_id,
            empresa_id=empresa_id,
            dados_antes=antes,
            dados_depois=depois,
            ip=origem.ip if origem else None,
        )
    )
