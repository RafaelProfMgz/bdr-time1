"""Cadastro de usuários da empresa. Toda alteração gera registro de Auditoria (etapa 1.8)."""

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models import AcaoAuditoria, Auditoria, Perfil, Usuario
from app.schemas.auth import UsuarioAtualizar, UsuarioCriar
from app.services import firebase


class ErroDeNegocio(Exception):
    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _foto(u: Usuario) -> dict[str, Any]:
    return {"nome": u.nome, "email": u.email, "perfil": u.perfil.codigo, "ativo": u.ativo}


def _perfil(db: Session, codigo: str) -> Perfil:
    perfil = db.scalar(select(Perfil).where(Perfil.codigo == codigo))
    if perfil is None:
        raise ErroDeNegocio(422, f"perfil desconhecido: {codigo}")
    return perfil


def _claims(u: Usuario) -> dict[str, Any]:
    return {"empresa_id": u.empresa_id, "perfil": u.perfil.codigo}


def listar(db: Session, empresa_id: int) -> list[Usuario]:
    return list(
        db.scalars(
            select(Usuario)
            .options(joinedload(Usuario.perfil))
            .where(Usuario.empresa_id == empresa_id)
            .order_by(Usuario.nome)
        )
    )


def criar(db: Session, admin: Usuario, dados: UsuarioCriar) -> Usuario:
    email = dados.email.strip().lower()
    perfil = _perfil(db, dados.perfil)
    if db.scalar(select(Usuario.id).where(Usuario.email == email)) is not None:
        raise ErroDeNegocio(409, "e-mail já cadastrado no Traço")
    uid = firebase.buscar_uid_por_email(email)
    if uid is None:
        raise ErroDeNegocio(404, "e-mail não encontrado no Firebase: o usuário precisa existir lá")
    if db.scalar(select(Usuario.id).where(Usuario.firebase_uid == uid)) is not None:
        raise ErroDeNegocio(409, "conta do Firebase já vinculada a outro usuário")

    usuario = Usuario(
        nome=dados.nome.strip(),
        email=email,
        firebase_uid=uid,
        perfil=perfil,
        empresa_id=admin.empresa_id,
    )
    db.add(usuario)
    db.flush()
    db.add(
        Auditoria(
            empresa_id=admin.empresa_id,
            usuario_id=admin.id,
            acao=AcaoAuditoria.CRIAR,
            entidade="usuario",
            entidade_id=usuario.id,
            dados_depois=_foto(usuario),
        )
    )
    firebase.definir_claims(uid, _claims(usuario))
    db.commit()
    return usuario


def atualizar(db: Session, admin: Usuario, usuario_id: int, dados: UsuarioAtualizar) -> Usuario:
    usuario = db.scalar(
        select(Usuario)
        .options(joinedload(Usuario.perfil))
        .where(Usuario.id == usuario_id, Usuario.empresa_id == admin.empresa_id)
    )
    if usuario is None:  # de outra empresa também cai aqui: não revela que existe
        raise ErroDeNegocio(404, "usuário não encontrado")
    if usuario.id == admin.id and (dados.perfil is not None or dados.ativo is False):
        raise ErroDeNegocio(
            409, "o administrador não pode alterar o próprio perfil nem se desativar"
        )

    antes = _foto(usuario)
    if dados.nome is not None:
        usuario.nome = dados.nome.strip()
    if dados.perfil is not None:
        usuario.perfil = _perfil(db, dados.perfil)
    if dados.ativo is not None:
        usuario.ativo = dados.ativo
    depois = _foto(usuario)
    if depois == antes:
        return usuario

    db.add(
        Auditoria(
            empresa_id=admin.empresa_id,
            usuario_id=admin.id,
            acao=AcaoAuditoria.ALTERAR,
            entidade="usuario",
            entidade_id=usuario.id,
            dados_antes=antes,
            dados_depois=depois,
        )
    )
    if depois["perfil"] != antes["perfil"]:
        firebase.definir_claims(usuario.firebase_uid, _claims(usuario))
    db.commit()
    return usuario
