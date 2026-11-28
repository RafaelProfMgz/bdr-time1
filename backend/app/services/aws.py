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
def sqs_client():
    s = get_settings()
    return boto3.client("sqs", region_name=s.aws_region, endpoint_url=s.sqs_endpoint_url)


def presigned_get_url(key: str, expires_in: int = 300) -> str:
    """URL temporária para o front abrir um documento sem expor o bucket."""
    return s3_client().generate_presigned_url(
        "get_object",
        Params={"Bucket": get_settings().s3_bucket, "Key": key},
        ExpiresIn=expires_in,
    )
