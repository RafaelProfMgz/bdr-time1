from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.deps import Db, UsuarioLogado, exigir_permissao
from app.schemas.acesso import EmpresaIn, EmpresaOut, MembroOut
from app.services import empresa_service
from app.services.acesso_service import Contexto

router = APIRouter(tags=["empresas"])


@router.post("/empresas", status_code=201)
def criar_empresa(dados: EmpresaIn, db: Db, ctx: UsuarioLogado) -> EmpresaOut:
    """Cria a empresa no plano free e torna quem criou administrador dela."""
    empresa = empresa_service.criar_empresa(
        db, ctx.usuario, ctx.firebase_uid, dados.nome, dados.cnpj
    )
    return EmpresaOut(id=empresa.id, nome=empresa.nome, cnpj=empresa.cnpj)


@router.get("/membros")
def listar_membros(
    db: Db, ctx: Annotated[Contexto, Depends(exigir_permissao("membro:gerenciar"))]
) -> list[MembroOut]:
    """Membros da empresa ativa."""
    assert ctx.empresa is not None
    return [
        MembroOut(
            id=m.id,
            usuario_id=u.id,
            email=u.email,
            nome=u.nome,
            grupo=g.codigo,
            ativo=m.ativo,
        )
        for m, u, g in empresa_service.listar_membros(db, ctx.empresa.id)
    ]
