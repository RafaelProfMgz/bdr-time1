"""Worker de extração: consome a fila SQS e processa documentos importados.

Execução: python -m app.worker
"""

import json
import logging
import signal
from collections.abc import Callable
from typing import Any

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.services.aws import sqs_client

logger = logging.getLogger("app.worker")

_running = True


def _stop(signum: int, _frame: Any) -> None:
    global _running
    logger.info("Sinal %s recebido, encerrando após a mensagem atual", signum)
    _running = False


def processar_documento(payload: dict[str, Any]) -> None:
    # Fase 2 do planejamento: baixar do S3, extrair PDF/planilha e gravar campos candidatos.
    logger.info("Documento recebido para extração: %s", payload.get("documento_id"))


HANDLERS: dict[str, Callable[[dict[str, Any]], None]] = {
    "processar_documento": processar_documento,
}


def handle(body: str) -> None:
    msg = json.loads(body)
    handler = HANDLERS.get(msg.get("tipo", ""))
    if handler is None:
        raise ValueError(f"Tipo de mensagem desconhecido: {msg.get('tipo')!r}")
    handler(msg.get("payload", {}))


def main() -> None:
    settings = get_settings()
    setup_logging(settings.log_level)
    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)

    sqs = sqs_client()
    logger.info("Worker iniciado, fila: %s", settings.sqs_queue_url)
    while _running:
        resp = sqs.receive_message(
            QueueUrl=settings.sqs_queue_url, MaxNumberOfMessages=1, WaitTimeSeconds=20
        )
        for m in resp.get("Messages", []):
            try:
                handle(m["Body"])
            except Exception:
                # Sem delete: a mensagem volta para a fila e, após N falhas, vai para a DLQ.
                logger.exception("Falha ao processar mensagem %s", m.get("MessageId"))
                continue
            sqs.delete_message(QueueUrl=settings.sqs_queue_url, ReceiptHandle=m["ReceiptHandle"])


if __name__ == "__main__":
    main()
