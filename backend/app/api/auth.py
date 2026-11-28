from fastapi import APIRouter

from app.api.deps import UsuarioLogado
from app.schemas.acesso import EmpresaResumo, MeOut, UsuarioOut

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/me")
def me(ctx: UsuarioLogado) -> MeOut:
    """Quem está logado e em quais empresas. O front chama logo após o login no Firebase.

    Sem empresas: mostrar a tela "Criar empresa". Login, logout e senha são só do Firebase.
    """
    return MeOut(
        usuario=UsuarioOut(id=ctx.usuario.id, email=ctx.usuario.email, nome=ctx.usuario.nome),
        empresas=[
            EmpresaResumo(id=e.id, nome=e.nome, grupo=e.grupo, permissoes=sorted(e.permissoes))
            for e in ctx.empresas
        ],
    )


@router.post("/login")
def login(ctx: UsuarioLogado) -> MeOut:
    """Início de sessão: o front faz o login no Firebase e envia o ID token no header.

    Não recebe senha nem e-mail no corpo. A validação do token, a criação do usuário no primeiro
    acesso e o registro de uma linha `login` por sessão acontecem na dependência; a resposta é a
    mesma do `GET /auth/me`.
    """
    return me(ctx)
