from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.deps import Db, EmpresaAtiva, UsuarioLogado, exigir_permissao
from app.schemas.acesso import EmpresaDetalhe, EmpresaIn, EmpresaOut, MembroOut
from app.services import empresa_service
from app.services.acesso_service import Contexto

router = APIRouter(tags=["empresas"])


@router.post("/empresas", status_code=201)
def criar_empresa(dados: EmpresaIn, db: Db, ctx: UsuarioLogado) -> EmpresaOut:
    """Cria a empresa no plano free e torna quem criou administrador dela."""
    empresa = empresa_service.criar_empresa(
        db,
        ctx.usuario,
        ctx.firebase_uid,
        dados.nome,
        dados.cnpj,
        dados.endereco.model_dump() if dados.endereco else None,
        dados.termos_versao,
    )
    return EmpresaOut(id=empresa.id, nome=empresa.nome, cnpj=empresa.cnpj)


@router.get("/empresas/ativa")
def empresa_ativa(db: Db, ctx: EmpresaAtiva) -> EmpresaDetalhe:
    """Dados cadastrais da empresa ativa (nome, CNPJ, endereço) para qualquer membro dela."""
    assert ctx.empresa is not None
    return empresa_service.detalhar_empresa(db, ctx.empresa.id, ctx.empresa.grupo)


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
