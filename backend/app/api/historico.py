"""Histórico técnico (armazéns, indicadores, custos, quantitativos), fornecedores, preços e
arquivos vinculados. Tudo da empresa ativa; preço só com `preco:ver`."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Path, Query

from app.api.deps import Db, exigir_permissao
from app.schemas.historico import (
    ArmazemDetalhe,
    ArmazemResumo,
    Arquivo,
    ArquivoCriado,
    Entidade,
    FonteOrcamento,
    FornecedorDetalhe,
    FornecedorResumo,
    HistoricoObra,
    NovoArquivo,
    NovoFornecedor,
    PaginaOrcamento,
    PaginaPrecos,
    PaginaQuantitativos,
    PrecoDetalhe,
    PropostaDaObra,
    RevisaoPreco,
    UrlArquivo,
)
from app.services import arquivos, historico
from app.services.acesso_service import Contexto

router = APIRouter(tags=["Histórico"])
PodeVerObras = Annotated[Contexto, Depends(exigir_permissao("obra:ver"))]
PodeVerFornecedores = Annotated[Contexto, Depends(exigir_permissao("fornecedor:ver"))]
PodeVerPrecos = Annotated[Contexto, Depends(exigir_permissao("preco:ver"))]
PodeVerProjetos = Annotated[Contexto, Depends(exigir_permissao("projeto:ver"))]
PodeImportar = Annotated[Contexto, Depends(exigir_permissao("projeto:importar"))]
PodeGerenciarInsumos = Annotated[Contexto, Depends(exigir_permissao("insumo:gerenciar"))]
PodeGerenciarFornecedores = Annotated[Contexto, Depends(exigir_permissao("fornecedor:gerenciar"))]
IdInteiro = Annotated[int, Path(gt=0, le=2**63 - 1)]
ObraId = Annotated[int, Path(gt=0, le=2**31 - 1)]


def _empresa(ctx: Contexto) -> UUID:
    assert ctx.empresa is not None
    return ctx.empresa.id


# --------------------------------------------------------------------------- armazéns


@router.get("/armazens")
def listar_armazens(db: Db, ctx: PodeVerObras) -> list[ArmazemResumo]:
    """Armazéns graneleiros do histórico técnico, com origem e status de revisão."""
    return historico.listar_armazens(db, _empresa(ctx))


@router.get("/armazens/{armazem_id}")
def detalhar_armazem(db: Db, ctx: PodeVerObras, armazem_id: IdInteiro) -> ArmazemDetalhe:
    """Armazém com todos os parâmetros da planilha (estacas, blocos, pilares, placas...)."""
    armazem = historico.detalhar_armazem(db, _empresa(ctx), armazem_id)
    if armazem is None:
        raise HTTPException(404, "Armazém não encontrado.")
    return armazem


# --------------------------------------------------------------------------- obra


@router.get("/obras/{obra_id}/historico")
def historico_da_obra(db: Db, ctx: PodeVerObras, obra_id: ObraId) -> HistoricoObra:
    """Indicadores históricos da obra e, com `preco:ver`, custos por centro de custo."""
    if not historico.obra_existe(db, _empresa(ctx), obra_id):
        raise HTTPException(404, "Obra não encontrada.")
    return historico.historico_da_obra(
        db, _empresa(ctx), obra_id, pode_ver_precos="preco:ver" in ctx.permissoes
    )


@router.get("/obras/{obra_id}/quantitativos")
def quantitativos_da_obra(
    db: Db,
    ctx: PodeVerObras,
    obra_id: ObraId,
    busca: Annotated[str | None, Query(max_length=120)] = None,
    limite: Annotated[int, Query(ge=1, le=500)] = 100,
    deslocamento: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> PaginaQuantitativos:
    """Quantitativos orçado x projeto da obra (paginado). Valores em R$ só com `preco:ver`."""
    if not historico.obra_existe(db, _empresa(ctx), obra_id):
        raise HTTPException(404, "Obra não encontrada.")
    return historico.quantitativos_da_obra(
        db,
        _empresa(ctx),
        obra_id,
        pode_ver_precos="preco:ver" in ctx.permissoes,
        busca=busca,
        limite=limite,
        deslocamento=deslocamento,
    )


@router.get("/obras/{obra_id}/propostas")
def propostas_da_obra(db: Db, ctx: PodeVerObras, obra_id: ObraId) -> list[PropostaDaObra]:
    """Propostas do Controle de Orçamentos vinculadas à obra (Nº Sienge). Valores com preco:ver."""
    if not historico.obra_existe(db, _empresa(ctx), obra_id):
        raise HTTPException(404, "Obra não encontrada.")
    return historico.propostas_da_obra(
        db, _empresa(ctx), obra_id, pode_ver_precos="preco:ver" in ctx.permissoes
    )


@router.get("/obras/{obra_id}/orcamento")
def orcamento_da_obra(
    db: Db,
    ctx: PodeVerObras,
    obra_id: ObraId,
    fonte: FonteOrcamento = "orcamento",
    busca: Annotated[str | None, Query(max_length=120)] = None,
    limite: Annotated[int, Query(ge=1, le=500)] = 100,
    deslocamento: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> PaginaOrcamento:
    """Planilha orçamentária da obra, na ordem da planilha: Orçamento (com memorial de cálculo e
    composição do preço), MC TOTAL ou Custo Sienge. Custos e venda só com `preco:ver`."""
    if not historico.obra_existe(db, _empresa(ctx), obra_id):
        raise HTTPException(404, "Obra não encontrada.")
    return historico.orcamento_da_obra(
        db,
        _empresa(ctx),
        obra_id,
        fonte,
        pode_ver_precos="preco:ver" in ctx.permissoes,
        busca=busca,
        limite=limite,
        deslocamento=deslocamento,
    )


# --------------------------------------------------------------------------- fornecedores


@router.get("/fornecedores")
def listar_fornecedores(db: Db, ctx: PodeVerFornecedores) -> list[FornecedorResumo]:
    return historico.listar_fornecedores(db, _empresa(ctx))


@router.post("/fornecedores", status_code=201)
def criar_fornecedor(
    db: Db, ctx: PodeGerenciarFornecedores, novo: NovoFornecedor
) -> FornecedorResumo:
    """Cadastra um fornecedor. CNPJ (opcional) com dígitos verificadores; único na empresa."""
    try:
        return historico.criar_fornecedor(db, _empresa(ctx), ctx.usuario.id, novo)
    except historico.CnpjInvalido as exc:
        raise HTTPException(422, "CNPJ inválido: confira os dígitos.") from exc
    except historico.FornecedorDuplicado as exc:
        raise HTTPException(409, "Já existe um fornecedor com este CNPJ.") from exc


@router.get("/fornecedores/{fornecedor_id}")
def detalhar_fornecedor(db: Db, ctx: PodeVerFornecedores, fornecedor_id: UUID) -> FornecedorDetalhe:
    """Fornecedor com os insumos que fornece; preço só com `preco:ver`."""
    f = historico.detalhar_fornecedor(
        db, _empresa(ctx), fornecedor_id, pode_ver_precos="preco:ver" in ctx.permissoes
    )
    if f is None:
        raise HTTPException(404, "Fornecedor não encontrado.")
    return f


# --------------------------------------------------------------------------- preços


@router.get("/precos")
def listar_precos(
    db: Db,
    ctx: PodeVerPrecos,
    busca: Annotated[str | None, Query(max_length=120)] = None,
    categoria: Annotated[str | None, Query(max_length=40)] = None,
    limite: Annotated[int, Query(ge=1, le=500)] = 100,
    deslocamento: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> PaginaPrecos:
    """Tabela de preços: referências das planilhas (com origem) e preços por fornecedor."""
    return historico.listar_precos(db, _empresa(ctx), busca, categoria, limite, deslocamento)


@router.get("/precos/{preco_id}")
def detalhar_preco(db: Db, ctx: PodeVerPrecos, preco_id: IdInteiro) -> PrecoDetalhe:
    """Preço da planilha com a linha de origem (cabeçalho e valor de cada coluna), a revisão
    atual e o histórico de revisões."""
    try:
        return historico.detalhar_preco(db, _empresa(ctx), preco_id)
    except historico.PrecoInexistente as exc:
        raise HTTPException(404, "Preço não encontrado.") from exc


@router.post("/precos/{preco_id}/revisao")
def revisar_preco(
    db: Db, ctx: PodeGerenciarInsumos, preco_id: IdInteiro, revisao: RevisaoPreco
) -> PrecoDetalhe:
    """Revisão humana do preço: aprovar, corrigir (com os valores novos) ou rejeitar. Corrigir e
    rejeitar exigem justificativa. Antes e depois ficam na auditoria."""
    try:
        return historico.revisar_preco(db, _empresa(ctx), ctx.usuario.id, preco_id, revisao)
    except historico.PrecoInexistente as exc:
        raise HTTPException(404, "Preço não encontrado.") from exc
    except historico.RevisaoInvalida as exc:
        raise HTTPException(422, str(exc)) from exc


# --------------------------------------------------------------------------- arquivos


@router.post("/arquivos", status_code=201)
def registrar_arquivo(db: Db, ctx: PodeImportar, novo: NovoArquivo) -> ArquivoCriado:
    """Registra um arquivo para uma entidade e devolve a URL assinada de envio ao S3."""
    try:
        return arquivos.registrar(db, _empresa(ctx), ctx.usuario.id, novo)
    except arquivos.EntidadeInexistente as exc:
        raise HTTPException(404, "Registro não encontrado para vincular o arquivo.") from exc


@router.post("/arquivos/{documento_id}/confirmar")
def confirmar_arquivo(db: Db, ctx: PodeImportar, documento_id: IdInteiro) -> Arquivo:
    """Confere no S3 que o envio terminou e libera o arquivo para leitura."""
    try:
        return arquivos.confirmar(db, _empresa(ctx), documento_id)
    except arquivos.ArquivoInexistente as exc:
        raise HTTPException(404, "Arquivo não encontrado.") from exc
    except arquivos.EnvioIncompleto as exc:
        raise HTTPException(409, "O envio do arquivo ainda não terminou.") from exc


@router.get("/arquivos")
def listar_arquivos(
    db: Db,
    ctx: PodeVerProjetos,
    entidade: Entidade,
    entidade_id: Annotated[str, Query(min_length=1, max_length=40)],
) -> list[Arquivo]:
    """Arquivos vinculados a uma obra, fornecedor, orçamento, proposta ou armazém."""
    try:
        return arquivos.listar(db, _empresa(ctx), entidade, entidade_id)
    except arquivos.EntidadeInexistente as exc:
        raise HTTPException(404, "Registro não encontrado.") from exc


@router.get("/arquivos/{documento_id}/url")
def url_do_arquivo(db: Db, ctx: PodeVerProjetos, documento_id: IdInteiro) -> UrlArquivo:
    """URL assinada e temporária para abrir o arquivo (o bucket é privado)."""
    try:
        return arquivos.url_de_leitura(db, _empresa(ctx), documento_id)
    except arquivos.ArquivoInexistente as exc:
        raise HTTPException(404, "Arquivo não encontrado.") from exc
    except arquivos.EnvioIncompleto as exc:
        raise HTTPException(409, "Arquivo sem cópia disponível para abrir.") from exc
