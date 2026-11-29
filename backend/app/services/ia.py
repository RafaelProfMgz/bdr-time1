"""Cliente do Amazon Bedrock (API Converse) para o assistente do Planejar.

Autentica com a credencial IAM própria do Bedrock (`BEDROCK_AWS_ACCESS_KEY_ID` /
`BEDROCK_AWS_SECRET_ACCESS_KEY`, SigV4, não expira) ou, na falta dela, com uma Bedrock API key
(bearer token, `AWS_BEDROCK_KEY`). As chaves do S3/MinIO nunca são usadas aqui. Nunca logar o
conteúdo das mensagens.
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


_CONFIG = Config(connect_timeout=5, read_timeout=60, retries={"max_attempts": 2})


@lru_cache
def _cliente(regiao: str, chave_id: str, segredo: str, token: str):
    if chave_id and segredo:
        # O bearer token, se estiver no ambiente, passaria na frente da assinatura SigV4.
        os.environ.pop("AWS_BEARER_TOKEN_BEDROCK", None)
        return boto3.client(
            "bedrock-runtime",
            region_name=regiao,
            aws_access_key_id=chave_id,
            aws_secret_access_key=segredo,
            config=_CONFIG,
        )
    os.environ["AWS_BEARER_TOKEN_BEDROCK"] = token
    return boto3.client("bedrock-runtime", region_name=regiao, config=_CONFIG)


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
    iam = bool(settings.bedrock_aws_access_key_id and settings.bedrock_aws_secret_access_key)
    if not (iam or settings.aws_bedrock_key):
        raise IaErro("Assistente desligado: falta credencial do Bedrock")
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
        cliente = _cliente(
            settings.bedrock_region,
            settings.bedrock_aws_access_key_id if iam else "",
            settings.bedrock_aws_secret_access_key if iam else "",
            "" if iam else settings.aws_bedrock_key,
        )
        resposta = cliente.converse(**pedido)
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
