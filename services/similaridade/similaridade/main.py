import threading
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from similaridade.algoritmo import (
    VERSAO_ALGORITMO,
    Candidato,
    Chaves,
    SaidaNaoFinita,
    ranquear,
)
from similaridade.config import configuracao
from similaridade.schemas import (
    ComparadoSaida,
    PedidoRanqueamento,
    RespostaRanqueamento,
    RespostaSaude,
    SemelhanteSaida,
)

Receive = Callable[[], Awaitable[dict[str, Any]]]
Send = Callable[[dict[str, Any]], Awaitable[None]]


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
    title="Traço: similaridade (serviço privado)",
    version=VERSAO_ALGORITMO,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)
app.add_middleware(LimiteDeCorpo)


@app.exception_handler(RequestValidationError)
async def entrada_invalida(_: Request, erro: RequestValidationError) -> JSONResponse:
    detalhe = [
        {chave: valor for chave, valor in item.items() if chave != "input"}
        for item in erro.errors()
    ]
    return JSONResponse({"detail": jsonable_encoder(detalhe)}, status_code=422)


_vagas = threading.BoundedSemaphore(configuracao().max_concorrencia)


@app.get("/health", response_model=RespostaSaude)
def health() -> RespostaSaude:
    return RespostaSaude(status="ok", versao_algoritmo=VERSAO_ALGORITMO)


@app.post("/v1/ranquear", response_model=RespostaRanqueamento)
def ranquear_candidatos(pedido: PedidoRanqueamento) -> RespostaRanqueamento:
    config = configuracao()
    if len(pedido.candidatos) > config.max_candidatos:
        raise HTTPException(
            status_code=422,
            detail=[
                {
                    "type": "too_long",
                    "loc": ["body", "candidatos"],
                    "msg": f"List should have at most {config.max_candidatos} items",
                    "ctx": {"max_length": config.max_candidatos},
                }
            ],
        )
    ids = [c.id for c in pedido.candidatos]
    if len(set(ids)) != len(ids):
        raise HTTPException(
            status_code=422,
            detail=[
                {
                    "type": "value_error",
                    "loc": ["body", "candidatos"],
                    "msg": "Value error, ids de candidatos devem ser únicos",
                }
            ],
        )

    if not _vagas.acquire(timeout=config.espera_vaga_segundos):
        raise HTTPException(
            status_code=503,
            detail="Serviço de similaridade ocupado.",
            headers={"Retry-After": "1"},
        )
    try:
        semelhantes = ranquear(
            Chaves(**pedido.chaves.model_dump()),
            [Candidato(**c.model_dump()) for c in pedido.candidatos],
        )
    except SaidaNaoFinita as erro:
        raise HTTPException(
            status_code=422,
            detail=[
                {
                    "type": "value_error",
                    "loc": ["body"],
                    "msg": f"Value error, entrada sem saída numérica válida: {erro}",
                }
            ],
        ) from erro
    finally:
        _vagas.release()

    return RespostaRanqueamento(
        versao_algoritmo=VERSAO_ALGORITMO,
        resultados=[
            SemelhanteSaida(
                id=s.id,
                similaridade=s.similaridade,
                comparados=[
                    ComparadoSaida(campo=c.campo, diferenca_pct=c.diferenca_pct)
                    for c in s.comparados
                ],
                ausentes=s.ausentes,
            )
            for s in semelhantes
        ],
    )
