from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.deps import Db, EmpresaAtiva, UsuarioLogado, exigir_permissao
from app.models.acesso import Grupo, Membro, Usuario
from app.schemas.acesso import EmpresaDetalhe, EmpresaIn, EmpresaOut, MembroIn, MembroOut, PlanoOut
from app.services import empresa_service
from app.services.acesso_service import Contexto

router = APIRouter(tags=["empresas"])

PodeGerenciarMembros = Annotated[Contexto, Depends(exigir_permissao("membro:gerenciar"))]


def _membro_out(membro: Membro, usuario: Usuario, grupo: Grupo) -> MembroOut:
    return MembroOut(
        id=membro.id,
        usuario_id=usuario.id,
        email=usuario.email,
        nome=usuario.nome,
        grupo=grupo.codigo,
        ativo=membro.ativo,
    )


@router.get("/planos")
def listar_planos(db: Db) -> list[PlanoOut]:
    """Planos disponíveis para cadastro."""
    return [PlanoOut.model_validate(plano) for plano in empresa_service.listar_planos(db)]


@router.post("/empresas", status_code=201)
def criar_empresa(dados: EmpresaIn, db: Db, ctx: UsuarioLogado) -> EmpresaOut:
    """Cria a empresa no plano escolhido e torna quem criou administrador dela."""
    empresa = empresa_service.criar_empresa(
        db,
        ctx.usuario,
        ctx.firebase_uid,
        dados.nome,
        dados.cnpj,
        dados.endereco.model_dump() if dados.endereco else None,
        dados.termos_versao,
        plano=dados.plano,
    )
    return EmpresaOut(id=empresa.id, nome=empresa.nome, cnpj=empresa.cnpj)


@router.get("/empresas/ativa")
def empresa_ativa(db: Db, ctx: EmpresaAtiva) -> EmpresaDetalhe:
    """Dados cadastrais da empresa ativa (nome, CNPJ, endereço) para qualquer membro dela."""
    assert ctx.empresa is not None
    return empresa_service.detalhar_empresa(
        db, ctx.empresa.id, ctx.empresa.grupo, "membro:gerenciar" in ctx.permissoes
    )


@router.get("/membros")
def listar_membros(db: Db, ctx: PodeGerenciarMembros) -> list[MembroOut]:
    """Membros da empresa ativa."""
    assert ctx.empresa is not None
    return [_membro_out(*linha) for linha in empresa_service.listar_membros(db, ctx.empresa.id)]


@router.post("/membros", status_code=201)
def adicionar_membro(dados: MembroIn, db: Db, ctx: PodeGerenciarMembros) -> MembroOut:
    """Adiciona um usuário à empresa ativa, respeitando as vagas do plano contratado."""
    assert ctx.empresa is not None
    return _membro_out(
        *empresa_service.adicionar_membro(db, ctx.empresa.id, ctx.usuario, ctx.firebase_uid, dados)
    )
