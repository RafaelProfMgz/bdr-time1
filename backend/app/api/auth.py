from fastapi import APIRouter

from app.core.auth import UsuarioAtual
from app.schemas.auth import UsuarioAtualOut

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/me", response_model=UsuarioAtualOut)
def eu(usuario: UsuarioAtual) -> UsuarioAtualOut:
    """Usuário logado, com perfil e empresa. O front chama após o login no Firebase."""
    return UsuarioAtualOut.model_validate(usuario)
