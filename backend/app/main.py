from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import auth, empresas, health, materiais, orcamentos
from app.core import openapi
from app.core.config import get_settings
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
    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(empresas.router)
    app.include_router(materiais.router)
    app.include_router(orcamentos.router)
    openapi.configurar(app)
    return app


app = create_app()
