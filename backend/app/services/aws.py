"""Clientes AWS. Localmente apontam para MinIO (S3) e ElasticMQ (SQS) via *_endpoint_url."""

from functools import lru_cache

import boto3
from botocore.config import Config

from app.core.config import get_settings


@lru_cache
def s3_client():
    s = get_settings()
    return boto3.client(
        "s3",
        region_name=s.aws_region,
        endpoint_url=s.s3_endpoint_url,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


@lru_cache
def s3_client_publico():
    """Cliente só para assinar URLs abertas pelo navegador (endpoint público, se houver)."""
    s = get_settings()
    return boto3.client(
        "s3",
        region_name=s.aws_region,
        endpoint_url=s.s3_endpoint_publico or s.s3_endpoint_url,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


@lru_cache
def sqs_client():
    s = get_settings()
    return boto3.client("sqs", region_name=s.aws_region, endpoint_url=s.sqs_endpoint_url)


def presigned_get_url(key: str, expires_in: int = 300) -> str:
    """URL temporária para o front abrir um documento sem expor o bucket."""
    return s3_client_publico().generate_presigned_url(
        "get_object",
        Params={"Bucket": get_settings().s3_bucket, "Key": key},
        ExpiresIn=expires_in,
    )


def presigned_put_url(key: str, content_type: str | None, expires_in: int = 900) -> str:
    """URL temporária para o navegador enviar o arquivo direto ao S3 (não passa pela API)."""
    params = {"Bucket": get_settings().s3_bucket, "Key": key}
    if content_type:
        params["ContentType"] = content_type
    return s3_client_publico().generate_presigned_url(
        "put_object", Params=params, ExpiresIn=expires_in
    )


def tamanho_no_s3(key: str) -> int | None:
    """Tamanho do objeto no bucket; None se ainda não foi enviado."""
    from botocore.exceptions import ClientError

    try:
        r = s3_client().head_object(Bucket=get_settings().s3_bucket, Key=key)
    except ClientError:
        return None
    return int(r["ContentLength"])
