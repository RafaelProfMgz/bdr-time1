from typing import Annotated

from fastapi import APIRouter, Depends, File, UploadFile

from app.api.deps import exigir_permissao
from app.schemas.pedido import TextoDoPedido
from app.services import pedido
from app.services.acesso_service import Contexto

router = APIRouter(prefix="/pedidos", tags=["Pedido"])
PodeCriarOrcamento = Annotated[Contexto, Depends(exigir_permissao("orcamento:criar"))]


@router.post("/arquivo")
def ler_arquivo(
    _ctx: PodeCriarOrcamento,
    arquivo: Annotated[UploadFile, File(description="PDF, XLSX, CSV, TXT ou MD, até 10 MB")],
) -> TextoDoPedido:
    """Extrai o texto do arquivo do pedido. O arquivo não é guardado."""
    conteudo = arquivo.file.read(pedido.TAMANHO_MAXIMO + 1)
    return TextoDoPedido(texto=pedido.ler_arquivo(arquivo.filename or "", conteudo))


@router.post("/transcricao")
def transcrever(
    _ctx: PodeCriarOrcamento,
    audio: Annotated[UploadFile, File(description="Áudio gravado no navegador, até 25 MB")],
) -> TextoDoPedido:
    """Transcreve o áudio do pedido com Whisper rodando no backend. O áudio não é guardado."""
    conteudo = audio.file.read(pedido.TAMANHO_MAXIMO_AUDIO + 1)
    return TextoDoPedido(texto=pedido.transcrever(conteudo))
