"""Respostas do histórico (armazéns, indicadores, custos, quantitativos), fornecedores, preços e
arquivos. Valor ausente é `None` (o front mostra "não identificado"); cada valor vem com a origem
e o status de revisão. Preço só sai para quem tem `preco:ver`; sem ela o campo vem `None` e
`pode_ver_precos` é falso.
"""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

StatusRevisao = Literal["pendente", "aprovado", "corrigido", "rejeitado"]
Entidade = Literal["obra", "fornecedor", "orcamento", "controle_proposta", "armazem_graneleiro"]
TAMANHO_MAXIMO_ARQUIVO = 500 * 1024 * 1024  # 500 MB: projetos em DWG/IFC passam de 100 MB


class Origem(BaseModel):
    documento_id: int
    nome_arquivo: str
    aba: str
    linha: int
    coluna: int | None = None


class ArmazemResumo(BaseModel):
    id: int
    obra_id: int | None
    obra_nome: str | None
    obra_referencia: str
    ano: int | None
    parede: str | None
    vao: Decimal | None
    comprimento: Decimal | None
    projeto: str | None
    tipo: str | None
    produto: str | None
    area: Decimal | None
    capacidade: Decimal | None
    tipo_estaca: str | None
    peso_aco_total: Decimal | None
    taxa_aco_m2: Decimal | None
    status: StatusRevisao
    origem: Origem


class Parametro(BaseModel):
    grupo: str | None
    indicador: str
    chave: str
    valor: Decimal | None
    valor_texto: str | None
    status: StatusRevisao
    coluna: int


class ArmazemDetalhe(ArmazemResumo):
    parametros: list[Parametro]


class Indicador(BaseModel):
    fonte: str
    grupo: str | None
    indicador: str
    chave: str
    valor: Decimal | None
    valor_texto: str | None
    status: StatusRevisao
    origem: Origem


class CustoCentro(BaseModel):
    ano: int | None
    familia_codigo: str | None
    familia: str | None
    centro_custo_codigo: str | None
    centro_custo_descricao: str | None
    orcado: Decimal | None
    realizado: Decimal | None
    comprometido: Decimal | None
    status: StatusRevisao
    origem: Origem


class ContagensObra(BaseModel):
    """Quanto de cada planilha está vinculado à obra (a ficha só mostra as abas com dado)."""

    propostas: int
    indicadores: int
    custos: int
    armazens: int
    quantitativos: int
    orcamento: int
    mc_total: int
    custo_sienge: int


class HistoricoObra(BaseModel):
    obra_id: int
    indicadores: list[Indicador]
    custos: list[CustoCentro]  # vazio sem preco:ver
    armazens: list[ArmazemResumo]
    contagens: ContagensObra
    pode_ver_precos: bool


class PropostaDaObra(BaseModel):
    """Linha do Controle de Orçamentos vinculada à obra. Valores só com preco:ver."""

    id: int
    ano: int | None
    numero: str | None
    codificacao: str | None
    cliente: str | None
    descricao: str | None
    municipio: str | None
    uf: str | None
    solicitacao: date | None
    entrega: date | None
    data_fechamento: date | None
    status_orcamento: str | None
    revisao: str | None
    categoria: str | None
    segmento: str | None
    tipo: str | None
    prazo_contratado: str | None
    orcamentista: str | None
    area_m2: Decimal | None
    aco_civil_kg: Decimal | None
    aco_ca_kg: Decimal | None
    concreto_m3: Decimal | None
    pre_moldado_m3: Decimal | None
    isopainel_m2: Decimal | None
    venda: Decimal | None
    custo_direto: Decimal | None
    observacao: str | None
    status: StatusRevisao
    origem: Origem


FonteOrcamento = Literal["orcamento", "mc_total", "custo_sienge"]


class LinhaOrcamento(BaseModel):
    """Linha da planilha orçamentária. Custos e venda só com preco:ver."""

    id: int
    nivel: str | None
    item: str | None
    codigo_gc: str | None
    descricao: str
    unidade: str | None
    quantidade: Decimal | None
    custo_unitario: Decimal | None
    custo_total: Decimal | None
    material: Decimal | None
    mao_de_obra: Decimal | None
    equipamento: Decimal | None
    verbas: Decimal | None
    eletromecanica: Decimal | None
    venda_unitaria: Decimal | None
    venda_total: Decimal | None
    memorial_parametro: str | None
    memorial_unidade: str | None
    memorial_valor: Decimal | None
    memorial_texto: str | None
    status: StatusRevisao
    origem: Origem


class PaginaOrcamento(BaseModel):
    fonte: FonteOrcamento
    total: int
    itens: list[LinhaOrcamento]
    pode_ver_precos: bool


class Quantitativo(BaseModel):
    id: int
    unidade_construtiva: str | None
    etapa: str | None
    subetapa: str | None
    nivel: str | None
    item: str | None
    descricao: str
    codigo_gc: str | None
    unidade: str | None
    quantidade_orcada: Decimal | None
    quantidade_projeto: Decimal | None
    preco_unitario_orcado: Decimal | None
    valor_orcado: Decimal | None
    valor_projeto: Decimal | None
    tipo_desvio: str | None
    status: StatusRevisao
    origem: Origem


class PaginaQuantitativos(BaseModel):
    total: int
    itens: list[Quantitativo]
    pode_ver_precos: bool


class FornecedorResumo(BaseModel):
    id: UUID
    razao_social: str
    nome_fantasia: str | None
    cnpj: str | None
    cidade: str | None
    uf: str | None
    ativo: bool
    n_insumos: int
    n_arquivos: int


class PrecoFornecedor(BaseModel):
    insumo_id: UUID
    codigo: str | None
    descricao: str
    unidade: str
    codigo_no_fornecedor: str | None
    preco: Decimal | None
    vigente_desde: date


class FornecedorDetalhe(FornecedorResumo):
    contato: str | None
    email: str | None
    telefone: str | None
    precos: list[PrecoFornecedor]
    pode_ver_precos: bool


class PrecoReferencia(BaseModel):
    fonte: Literal["planilha", "fornecedor"]
    categoria: str | None
    centro_custo_codigo: str | None
    descricao: str
    unidade: str | None
    preco_unitario: Decimal | None
    quantidade: Decimal | None
    fornecedor: str | None
    vigente_desde: date | None
    status: StatusRevisao | None  # preço de fornecedor é cadastro, sem revisão
    origem: Origem | None


class PaginaPrecos(BaseModel):
    total: int
    itens: list[PrecoReferencia]


class Arquivo(BaseModel):
    id: int
    nome_arquivo: str
    extensao: str | None
    tamanho_bytes: int | None
    disciplina: str | None
    status: str
    criado_em: datetime


NomeArquivo = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
Disciplina = Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)]


class NovoArquivo(BaseModel):
    nome_arquivo: NomeArquivo
    tamanho_bytes: int = Field(gt=0, le=TAMANHO_MAXIMO_ARQUIVO)
    sha256: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]
    content_type: Annotated[str, StringConstraints(max_length=120)] | None = None
    entidade: Entidade
    entidade_id: Annotated[str, StringConstraints(min_length=1, max_length=40)]
    disciplina: Disciplina | None = None


class ArquivoCriado(BaseModel):
    arquivo: Arquivo
    upload_url: str | None  # None: o mesmo conteúdo já estava no S3, só ganhou o vínculo
    ja_existia: bool


class UrlArquivo(BaseModel):
    url: str
    expira_em_segundos: int
