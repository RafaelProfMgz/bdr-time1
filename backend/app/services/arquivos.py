"""Arquivos de qualquer tipo (PDF, planilha, DWG, imagem...) vinculados a obra, fornecedor,
orçamento, proposta do controle ou armazém.

Fluxo de envio (o arquivo nunca passa pela API):
1. `registrar`: o front manda nome, tamanho e SHA-256. Se a empresa já tem esse conteúdo, só
   cria o vínculo. Senão cria o `documento` (status `na_fila`) e devolve uma URL assinada de PUT.
2. O navegador envia o arquivo direto ao S3 por essa URL.
3. `confirmar`: a API confere no S3 que o objeto existe com o tamanho declarado e marca
   `concluido`. Só arquivo concluído gera URL de leitura.
"""

from pathlib import PurePath
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import (
    ArmazemGraneleiro,
    ControleProposta,
    Documento,
    DocumentoVinculo,
    Fornecedor,
    Obra,
    Orcamento,
)
from app.models.documento import StatusDocumento
from app.schemas.historico import Arquivo, ArquivoCriado, Entidade, NovoArquivo, UrlArquivo
from app.services import aws

# entidade -> (modelo, coluna em documento_vinculo, conversor do id)
ENTIDADES = {
    "obra": (Obra, "obra_id", int),
    "fornecedor": (Fornecedor, "fornecedor_id", UUID),
    "orcamento": (Orcamento, "orcamento_id", UUID),
    "controle_proposta": (ControleProposta, "controle_proposta_id", int),
    "armazem_graneleiro": (ArmazemGraneleiro, "armazem_graneleiro_id", int),
}
EXPIRA_LEITURA = 300


class EntidadeInexistente(Exception):
    pass


class ArquivoInexistente(Exception):
    pass


class EnvioIncompleto(Exception):
    pass


def _id_da_entidade(entidade: Entidade, bruto: str) -> int | UUID:
    try:
        valor = ENTIDADES[entidade][2](bruto)
    except (ValueError, TypeError) as exc:
        raise EntidadeInexistente from exc
    if isinstance(valor, int) and not 0 < valor < 2**63:
        raise EntidadeInexistente
    return valor


def _conferir_entidade(db: Session, empresa_id: UUID, entidade: Entidade, bruto: str):
    modelo, coluna, _ = ENTIDADES[entidade]
    entidade_id = _id_da_entidade(entidade, bruto)
    existe = db.scalar(
        select(modelo.id).where(modelo.empresa_id == empresa_id, modelo.id == entidade_id)
    )
    if existe is None:
        raise EntidadeInexistente
    return coluna, entidade_id


def _arquivo(d: Documento) -> Arquivo:
    return Arquivo(
        id=d.id,
        nome_arquivo=d.nome_arquivo,
        extensao=d.extensao,
        tamanho_bytes=d.tamanho_bytes,
        disciplina=d.disciplina,
        status=d.status.value if isinstance(d.status, StatusDocumento) else str(d.status),
        criado_em=d.criado_em,
    )


def registrar(db: Session, empresa_id: UUID, usuario_id: UUID, novo: NovoArquivo) -> ArquivoCriado:
    coluna, entidade_id = _conferir_entidade(db, empresa_id, novo.entidade, novo.entidade_id)
    doc = db.scalar(
        select(Documento).where(Documento.empresa_id == empresa_id, Documento.sha256 == novo.sha256)
    )
    ja_existia = doc is not None
    if doc is None:
        nome = PurePath(novo.nome_arquivo).name[:255] or "arquivo"
        ext = PurePath(nome).suffix.lower().lstrip(".")[:10] or None
        doc = Documento(
            empresa_id=empresa_id,
            obra_id=entidade_id if novo.entidade == "obra" else None,
            nome_arquivo=nome,
            extensao=ext,
            tamanho_bytes=novo.tamanho_bytes,
            disciplina=novo.disciplina or None,
            caminho_relativo=None,
            # Chave pelo conteúdo: o mesmo arquivo nunca ocupa o bucket duas vezes.
            s3_key=f"empresas/{empresa_id}/arquivos/{novo.sha256}" + (f".{ext}" if ext else ""),
            sha256=novo.sha256,
            metadados={"content_type": novo.content_type} if novo.content_type else None,
            status=StatusDocumento.NA_FILA,
        )
        db.add(doc)
        db.flush()

    vinculado = db.scalar(
        select(DocumentoVinculo.id).where(
            DocumentoVinculo.documento_id == doc.id,
            getattr(DocumentoVinculo, coluna) == entidade_id,
        )
    )
    if vinculado is None:
        db.add(
            DocumentoVinculo(
                empresa_id=empresa_id,
                documento_id=doc.id,
                criado_por=usuario_id,
                **{coluna: entidade_id},
            )
        )
    db.commit()
    db.refresh(doc)

    precisa_enviar = doc.status != StatusDocumento.CONCLUIDO
    content_type = (doc.metadados or {}).get("content_type")
    return ArquivoCriado(
        arquivo=_arquivo(doc),
        upload_url=aws.presigned_put_url(doc.s3_key, content_type) if precisa_enviar else None,
        ja_existia=ja_existia,
    )


def _documento(db: Session, empresa_id: UUID, documento_id: int) -> Documento:
    doc = db.scalar(
        select(Documento).where(Documento.empresa_id == empresa_id, Documento.id == documento_id)
    )
    if doc is None:
        raise ArquivoInexistente
    return doc


def confirmar(db: Session, empresa_id: UUID, documento_id: int) -> Arquivo:
    doc = _documento(db, empresa_id, documento_id)
    if doc.status != StatusDocumento.CONCLUIDO:
        tamanho = aws.tamanho_no_s3(doc.s3_key)
        if tamanho is None or (doc.tamanho_bytes and tamanho != doc.tamanho_bytes):
            raise EnvioIncompleto
        doc.status = StatusDocumento.CONCLUIDO
        db.commit()
        db.refresh(doc)
    return _arquivo(doc)


def listar(db: Session, empresa_id: UUID, entidade: Entidade, bruto: str) -> list[Arquivo]:
    coluna, entidade_id = _conferir_entidade(db, empresa_id, entidade, bruto)
    vinculados = select(DocumentoVinculo.documento_id).where(
        DocumentoVinculo.empresa_id == empresa_id,
        getattr(DocumentoVinculo, coluna) == entidade_id,
    )
    condicao = Documento.id.in_(vinculados)
    if entidade == "obra":  # documentos importados da pasta da obra também contam
        condicao = or_(condicao, Documento.obra_id == entidade_id)
    docs = db.scalars(
        select(Documento)
        .where(Documento.empresa_id == empresa_id, condicao)
        .order_by(Documento.criado_em.desc(), Documento.id.desc())
    ).all()
    return [_arquivo(d) for d in docs]


def url_de_leitura(db: Session, empresa_id: UUID, documento_id: int) -> UrlArquivo:
    doc = _documento(db, empresa_id, documento_id)
    if doc.status != StatusDocumento.CONCLUIDO or doc.s3_key.startswith("local/"):
        # `local/`: catalogado pelo importador a partir de uma pasta, sem cópia no S3.
        raise EnvioIncompleto
    url = aws.presigned_get_url(doc.s3_key, EXPIRA_LEITURA)
    return UrlArquivo(url=url, expira_em_segundos=EXPIRA_LEITURA)
