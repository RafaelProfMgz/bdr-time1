import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status

from app.api.deps import Db, exigir_permissao
from app.core.openapi import conflito
from app.models.estoque import CategoriaInsumo, Insumo
from app.schemas.catalogo import InsumoIn, InsumoOut, InsumoPatch
from app.services import insumo_service as servico
from app.services.acesso_service import Contexto

router = APIRouter(prefix="/insumos", tags=["insumos"])

Leitor = Annotated[Contexto, Depends(exigir_permissao("insumo:ver"))]
Gestor = Annotated[Contexto, Depends(exigir_permissao("insumo:gerenciar"))]


def _out(i: Insumo, ctx: Contexto) -> InsumoOut:
    custo = i.custo_referencia if servico.PRECO in ctx.permissoes else None
    return InsumoOut(
        id=i.id,
        codigo=i.codigo,
        descricao=i.descricao,
        unidade=i.unidade,
        categoria=i.categoria,
        custo_referencia=custo,
        ativo=i.ativo,
    )


@router.get("")
def listar(
    ctx: Leitor,
    db: Db,
    q: Annotated[
        str | None, Query(max_length=100, description="Busca na descrição ou código")
    ] = None,
    categoria: CategoriaInsumo | None = None,
    incluir_inativos: bool = False,
    limite: Annotated[int, Query(ge=1, le=200)] = 50,
    deslocamento: Annotated[int, Query(ge=0)] = 0,
) -> list[InsumoOut]:
    """Catálogo de insumos (materiais, equipamentos e serviços) da empresa ativa."""
    cat = categoria.value if categoria else None
    lista = servico.listar(db, ctx, q, cat, incluir_inativos, limite, deslocamento)
    return [_out(i, ctx) for i in lista]


@router.post(
    "", status_code=status.HTTP_201_CREATED, responses=conflito("já existe insumo com esse código")
)
def criar(dados: InsumoIn, ctx: Gestor, db: Db) -> InsumoOut:
    """Cadastra um insumo. Gravar `custo_referencia` exige também `preco:ver`."""
    return _out(servico.criar(db, ctx, dados), ctx)


@router.get("/{insumo_id}")
def obter(insumo_id: uuid.UUID, ctx: Leitor, db: Db) -> InsumoOut:
    return _out(servico.obter(db, ctx, insumo_id), ctx)


@router.patch("/{insumo_id}", responses=conflito("já existe insumo com esse código"))
def atualizar(insumo_id: uuid.UUID, dados: InsumoPatch, ctx: Gestor, db: Db) -> InsumoOut:
    return _out(servico.atualizar(db, ctx, insumo_id, dados), ctx)


@router.delete("/{insumo_id}", status_code=status.HTTP_204_NO_CONTENT)
def desativar(insumo_id: uuid.UUID, ctx: Gestor, db: Db) -> Response:
    """Desativa (não apaga): orçamentos, estoque e planilhas podem apontar para o insumo."""
    servico.desativar(db, ctx, insumo_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
