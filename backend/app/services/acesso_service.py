"""Quem é o usuário, em quais empresas ele está e o que pode fazer em cada uma."""

import ipaddress
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.erros import NaoAutenticado
from app.db.tenant import fixar_contexto
from app.models.acesso import Empresa, Grupo, Membro, Permissao, Usuario
from app.models.log import EventoAcesso, LogAcesso, MetodoLogin

METODOS = {m.value for m in MetodoLogin}


@dataclass(frozen=True)
class EmpresaDoUsuario:
    id: uuid.UUID
    nome: str
    grupo: str
    permissoes: frozenset[str]


@dataclass
class Contexto:
    """Resultado da autenticação. `empresa` só existe quando há empresa ativa."""

    usuario: Usuario
    firebase_uid: str
    empresas: list[EmpresaDoUsuario] = field(default_factory=list)
    empresa: EmpresaDoUsuario | None = None

    @property
    def permissoes(self) -> frozenset[str]:
        return self.empresa.permissoes if self.empresa else frozenset()


def ip_valido(valor: str | None) -> str | None:
    """A coluna é INET: descarta o que não for IP (ex.: 'testclient')."""
    try:
        return str(ipaddress.ip_address(valor)) if valor else None
    except ValueError:
        return None


def sincronizar_usuario(db: Session, claims: dict[str, Any]) -> Usuario:
    """Cria o usuário no primeiro acesso; nos seguintes só atualiza a cópia de e-mail e nome."""
    uid = claims["uid"]
    email = (claims.get("email") or "").strip().lower()
    if not email:
        raise NaoAutenticado("A conta precisa ter um e-mail")
    fixar_contexto(db, firebase_uid=uid)
    valores = {"firebase_uid": uid, "email": email, "nome": claims.get("name")}
    usuario_id = db.execute(
        insert(Usuario)
        .values(**valores)
        .on_conflict_do_update(
            index_elements=["firebase_uid"],
            set_={"email": email, "nome": claims.get("name"), "atualizado_em": text("now()")},
        )
        .returning(Usuario.id)
    ).scalar_one()
    fixar_contexto(db, usuario_id=usuario_id, firebase_uid=uid)
    return db.get_one(Usuario, usuario_id)


def registrar_login(
    db: Session, usuario: Usuario, claims: dict[str, Any], ip: str | None, user_agent: str | None
) -> None:
    """Uma linha por sessão do Firebase (auth_time), mesmo com várias requisições em paralelo."""
    auth_time = claims.get("auth_time")
    if auth_time is None:
        return
    metodo = (claims.get("firebase") or {}).get("sign_in_provider")
    db.execute(
        insert(LogAcesso)
        .values(
            usuario_id=usuario.id,
            firebase_uid=usuario.firebase_uid,
            evento=EventoAcesso.LOGIN.value,
            metodo=metodo if metodo in METODOS else None,
            auth_time=datetime.fromtimestamp(int(auth_time), UTC),
            ip=ip_valido(ip),
            user_agent=(user_agent or "")[:512] or None,
        )
        .on_conflict_do_nothing(
            index_elements=["firebase_uid", "auth_time"],
            index_where=text("evento = 'login'"),
        )
    )


def registrar_acesso_negado(
    db: Session, ctx: Contexto, motivo: str, empresa_id: uuid.UUID | None, ip: str | None
) -> None:
    db.add(
        LogAcesso(
            usuario_id=ctx.usuario.id,
            empresa_id=empresa_id,
            firebase_uid=ctx.firebase_uid,
            evento=EventoAcesso.ACESSO_NEGADO.value,
            motivo=motivo[:255],
            ip=ip_valido(ip),
        )
    )
    db.commit()


def empresas_do_usuario(db: Session, usuario_id: uuid.UUID) -> list[EmpresaDoUsuario]:
    """Vínculos ativos em empresas ativas, com grupo e permissões, numa consulta só."""
    linhas = db.execute(
        select(Empresa.id, Empresa.nome, Grupo.codigo, Permissao.codigo)
        .join(Membro, Membro.empresa_id == Empresa.id)
        .join(Grupo, Grupo.id == Membro.grupo_id)
        .outerjoin(Grupo.permissoes)
        .where(Membro.usuario_id == usuario_id, Membro.ativo, Empresa.ativa)
        .order_by(Empresa.nome)
    ).all()
    por_empresa: dict[uuid.UUID, tuple[str, str, set[str]]] = {}
    for empresa_id, nome, grupo, permissao in linhas:
        _, _, perms = por_empresa.setdefault(empresa_id, (nome, grupo, set()))
        if permissao:
            perms.add(permissao)
    return [
        EmpresaDoUsuario(id=i, nome=n, grupo=g, permissoes=frozenset(p))
        for i, (n, g, p) in por_empresa.items()
    ]
