from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api import acervo, auth, busca, empresas, health, historico, pedidos, planejamento
from app.core import openapi
from app.core.config import get_settings
from app.core.erros import ErroDeNegocio
from app.core.logging import setup_logging


def create_app() -> FastAPI:
    settings = get_settings()
    setup_logging(settings.log_level)

    app = FastAPI(
        title="Traço API",
        description=openapi.DESCRICAO,
        version="0.1.0",
        swagger_ui_parameters=openapi.SWAGGER_UI,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "X-Empresa-Id"],
    )

    @app.exception_handler(ErroDeNegocio)
    def _erro_de_negocio(_: Request, exc: ErroDeNegocio) -> JSONResponse:
        headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None
        return JSONResponse({"detail": exc.mensagem}, status_code=exc.status_code, headers=headers)

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(empresas.router)
    app.include_router(busca.router)
    app.include_router(acervo.router)
    app.include_router(historico.router)
    app.include_router(pedidos.router)
    app.include_router(planejamento.router)
    openapi.configurar(app)
    return app


app = create_app()
