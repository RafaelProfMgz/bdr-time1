from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.auth import UsuarioAtual
from app.db.session import get_db
from app.schemas.auth import EmpresaDoUsuarioOut, UsuarioAtualOut
from app.services import acesso

router = APIRouter(prefix="/auth", tags=["auth"])


def empresa_out(v: acesso.Vinculo) -> EmpresaDoUsuarioOut:
    return EmpresaDoUsuarioOut(
        id=v.empresa.id, nome=v.empresa.nome, grupo=v.grupo.codigo, permissoes=sorted(v.permissoes)
    )


@router.get("/me", response_model=UsuarioAtualOut)
def eu(usuario: UsuarioAtual, db: Annotated[Session, Depends(get_db)]) -> UsuarioAtualOut:
    """Usuário, empresas e permissões. O front chama logo após o login no Firebase.

    Lista vazia em `empresas` = o front mostra a tela "Criar empresa".
    """
    return UsuarioAtualOut(
        id=usuario.id,
        email=usuario.email,
        nome=usuario.nome,
        empresas=[empresa_out(v) for v in acesso.vinculos(db, usuario.id)],
    )


@router.post("/login", response_model=UsuarioAtualOut)
def login(usuario: UsuarioAtual, db: Annotated[Session, Depends(get_db)]) -> UsuarioAtualOut:
    """Início de sessão: o front faz o login no Firebase e envia o ID token no header.

    Não recebe senha nem e-mail no corpo. A validação do token, a criação do usuário no
    primeiro acesso e o registro de uma linha `login` por sessão em `log_acesso` acontecem
    na dependência `get_usuario_atual`. Responde o mesmo que `GET /auth/me`.
    """
    return eu(usuario, db)
