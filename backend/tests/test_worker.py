import json

import pytest

from app import worker


def test_handle_despacha_para_handler(monkeypatch):
    recebido = {}
    monkeypatch.setitem(worker.HANDLERS, "processar_documento", recebido.update)
    worker.handle(json.dumps({"tipo": "processar_documento", "payload": {"documento_id": 7}}))
    assert recebido == {"documento_id": 7}


def test_handle_rejeita_tipo_desconhecido():
    with pytest.raises(ValueError):
        worker.handle(json.dumps({"tipo": "xpto"}))
