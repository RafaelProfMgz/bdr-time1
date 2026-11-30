import threading
from collections.abc import Awaitable, Callable
from typing import Annotated, Any

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from processamento import documento, leitura
from processamento.config import configuracao

Receive = Callable[[], Awaitable[dict[str, Any]]]
Send = Callable[[dict[str, Any]], Awaitable[None]]


class TextoDoPedido(BaseModel):
    texto: str


class RespostaSaude(BaseModel):
    status: str


class LimiteDeCorpo:
    """Recusa com 413 o corpo acima do limite, pelo Content-Length ou pelos bytes recebidos."""

    def __init__(self, app: Any) -> None:
        self.app = app

    async def __call__(self, scope: dict[str, Any], receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        limite = configuracao().max_corpo_bytes
        resposta = JSONResponse(
            {"detail": f"Corpo acima do limite de {limite} bytes."}, status_code=413
        )
        declarado = dict(scope["headers"]).get(b"content-length")
        if declarado is not None and declarado.isdigit() and int(declarado) > limite:
            await resposta(scope, receive, send)
            return

        recebido = 0
        excedeu = False
        iniciou = False

        async def receive_limitado() -> dict[str, Any]:
            nonlocal recebido, excedeu
            mensagem = await receive()
            if mensagem["type"] == "http.request":
                recebido += len(mensagem.get("body", b""))
                if recebido > limite:
                    excedeu = True
                    return {"type": "http.request", "body": b"", "more_body": False}
            return mensagem

        async def send_vigiado(mensagem: dict[str, Any]) -> None:
            nonlocal iniciou
            if excedeu and not iniciou:
                iniciou = True
                await resposta(scope, receive, send)
                return
            if excedeu:
                return
            iniciou = True
            await send(mensagem)

        await self.app(scope, receive_limitado, send_vigiado)


app = FastAPI(
    title="Traço: processamento de pedido (serviço privado temporário)",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)
app.add_middleware(LimiteDeCorpo)


@app.exception_handler(leitura.ArquivoInvalido)
async def arquivo_invalido(_: Request, erro: leitura.ArquivoInvalido) -> JSONResponse:
    return JSONResponse({"detail": erro.mensagem}, status_code=erro.status_code)


@app.exception_handler(RequestValidationError)
async def entrada_invalida(_: Request, erro: RequestValidationError) -> JSONResponse:
    detalhe = [
        {chave: valor for chave, valor in item.items() if chave != "input"}
        for item in erro.errors()
    ]
    return JSONResponse({"detail": jsonable_encoder(detalhe)}, status_code=422)


_vagas = threading.BoundedSemaphore(configuracao().max_transcricoes)


@app.get("/health", response_model=RespostaSaude)
def health() -> RespostaSaude:
    return RespostaSaude(status="ok")


@app.post("/v1/texto", response_model=TextoDoPedido)
def texto(arquivo: Annotated[UploadFile, File()]) -> TextoDoPedido:
    conteudo = arquivo.file.read(leitura.TAMANHO_MAXIMO + 1)
    return TextoDoPedido(texto=leitura.ler_arquivo(arquivo.filename or "", conteudo))


@app.post("/v1/documento", response_model=documento.Documento)
def documento_com_origem(arquivo: Annotated[UploadFile, File()]) -> documento.Documento:
    conteudo = arquivo.file.read(leitura.TAMANHO_MAXIMO + 1)
    return documento.ler_documento(arquivo.filename or "", conteudo)


@app.post("/v1/transcricao", response_model=TextoDoPedido)
def transcricao(audio: Annotated[UploadFile, File()]) -> TextoDoPedido:
    conteudo = audio.file.read(leitura.TAMANHO_MAXIMO_AUDIO + 1)
    if not _vagas.acquire(timeout=configuracao().espera_vaga_segundos):
        raise HTTPException(
            status_code=503,
            detail="Serviço de transcrição ocupado.",
            headers={"Retry-After": "5"},
        )
    try:
        return TextoDoPedido(texto=leitura.transcrever(conteudo))
    finally:
        _vagas.release()
