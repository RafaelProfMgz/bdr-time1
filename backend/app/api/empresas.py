import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.api.auth import empresa_out
from app.core.auth import Contexto, UsuarioAtual, exigir_permissao, origem_da_requisicao
from app.core.openapi import conflito
from app.db.session import get_db
from app.models import Membro
from app.schemas.auth import (
    EmpresaCriar,
    EmpresaDoUsuarioOut,
    MembroCriadoOut,
    MembroCriar,
    MembroOut,
    UsuarioResumoOut,
)
from app.services import empresas, firebase

router = APIRouter(prefix="/empresas", tags=["empresas"])

Db = Annotated[Session, Depends(get_db)]
Gerente = Annotated[Contexto, Depends(exigir_permissao("membro:gerenciar"))]


def _membro_out(m: Membro) -> MembroOut:
    return MembroOut(
        id=m.id,
        usuario=UsuarioResumoOut.model_validate(m.usuario),
        grupo=m.grupo.codigo,
        ativo=m.ativo,
    )


@router.post(
    "",
    response_model=EmpresaDoUsuarioOut,
    status_code=status.HTTP_201_CREATED,
    responses=conflito("CNPJ já cadastrado"),
)
def criar_empresa(
    dados: EmpresaCriar, usuario: UsuarioAtual, request: Request, db: Db
) -> EmpresaDoUsuarioOut:
    """Onboarding: cria a empresa no plano free e torna quem criou admin dela."""
    try:
        v = empresas.criar_empresa(
            db, usuario, dados.nome, dados.cnpj, origem_da_requisicao(request)
        )
    except empresas.Conflito as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return empresa_out(v)


@router.get("/{empresa_id}/membros", response_model=list[MembroOut])
def listar_membros(empresa_id: uuid.UUID, ctx: Gerente, db: Db) -> list[MembroOut]:
    return [_membro_out(m) for m in empresas.listar_membros(db, ctx.empresa.id)]


@router.post(
    "/{empresa_id}/membros",
    response_model=MembroCriadoOut,
    status_code=status.HTTP_201_CREATED,
    responses=conflito("pessoa já é membro ou o plano atingiu o limite de usuários"),
)
def adicionar_membro(
    empresa_id: uuid.UUID, dados: MembroCriar, ctx: Gerente, db: Db
) -> MembroCriadoOut:
    """Adiciona pessoa por e-mail com um grupo. Cria a conta no Firebase se não existir."""
    try:
        membro, criada = empresas.adicionar_membro(
            db, ctx.usuario, ctx.empresa, dados.email, dados.grupo, ctx.origem
        )
    except empresas.GrupoInexistente as exc:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail=f"grupo inexistente: {exc}"
        ) from exc
    except empresas.Conflito as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except firebase.ContaServicoAusente as exc:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="conta de serviço do Firebase ausente"
        ) from exc
    return MembroCriadoOut(**_membro_out(membro).model_dump(), conta_criada=criada)


@router.delete(
    "/{empresa_id}/membros/{membro_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=conflito("remover a si mesmo ou o último admin ativo"),
)
def remover_membro(empresa_id: uuid.UUID, membro_id: uuid.UUID, ctx: Gerente, db: Db) -> Response:
    """Desativa o membro (`ativo = false`); a conta no Firebase continua existindo."""
    try:
        empresas.remover_membro(db, ctx.usuario, ctx.empresa.id, membro_id, ctx.origem)
    except empresas.NaoEncontrado as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="membro não encontrado") from exc
    except empresas.Conflito as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
