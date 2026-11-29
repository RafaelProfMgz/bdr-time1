"""Cliente do Amazon Bedrock (API Converse) para o assistente do Planejar.

Autentica com Bedrock API key (bearer token, `AWS_BEDROCK_KEY`). O token tem prioridade sobre
as chaves do S3/MinIO no mesmo processo. Nunca logar o conteúdo das mensagens.
"""

import logging
import os
from functools import lru_cache
from pathlib import Path
from time import perf_counter

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import get_settings

logger = logging.getLogger(__name__)
HABILIDADES = Path(__file__).resolve().parent.parent / "ia" / "habilidades"


class IaErro(Exception):
    """Assistente desligado ou Bedrock fora do ar / recusou a chamada."""


@lru_cache
def _cliente(chave: str, regiao: str):
    os.environ["AWS_BEARER_TOKEN_BEDROCK"] = chave
    return boto3.client(
        "bedrock-runtime",
        region_name=regiao,
        config=Config(connect_timeout=5, read_timeout=60, retries={"max_attempts": 2}),
    )


@lru_cache
def habilidades() -> str:
    """Conhecimento fixo do assistente: cada `.md` de `app/ia/habilidades` vira uma seção."""
    return "\n\n".join(p.read_text(encoding="utf-8") for p in sorted(HABILIDADES.glob("*.md")))


def conversar(
    sistema: str,
    mensagens: list[dict],
    ferramentas: list[dict] | None = None,
    *,
    forcar: str | None = None,
    max_tokens: int = 1500,
) -> dict:
    """Uma chamada ao Converse. Devolve `{"mensagem": ..., "parada": stopReason}`."""
    settings = get_settings()
    if not settings.aws_bedrock_key:
        raise IaErro("Assistente desligado: falta AWS_BEDROCK_KEY")
    pedido: dict = {
        "modelId": settings.bedrock_modelo,
        "system": [{"text": sistema}],
        "messages": mensagens,
        "inferenceConfig": {"maxTokens": max_tokens, "temperature": 0.2},
    }
    if ferramentas:
        pedido["toolConfig"] = {"tools": [{"toolSpec": f} for f in ferramentas]}
        if forcar:
            pedido["toolConfig"]["toolChoice"] = {"tool": {"name": forcar}}
    inicio = perf_counter()
    try:
        resposta = _cliente(settings.aws_bedrock_key, settings.bedrock_region).converse(**pedido)
    except (BotoCoreError, ClientError) as exc:
        logger.warning("Bedrock falhou: %s", type(exc).__name__)
        raise IaErro("Bedrock indisponível") from exc
    uso = resposta.get("usage", {})
    logger.info(
        "Bedrock ok",
        extra={
            "modelo": settings.bedrock_modelo,
            "tokens_entrada": uso.get("inputTokens"),
            "tokens_saida": uso.get("outputTokens"),
            "ms": round((perf_counter() - inicio) * 1000),
        },
    )
    return {"mensagem": resposta["output"]["message"], "parada": resposta.get("stopReason")}
