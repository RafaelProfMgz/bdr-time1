import pytest
from pydantic import ValidationError

from app.core.config import Settings


@pytest.mark.parametrize("ambiente", ["aws", "hml"])
def test_emulador_firebase_recusado_fora_do_ambiente_local(monkeypatch, ambiente):
    monkeypatch.setenv("APP_ENV", ambiente)
    monkeypatch.setenv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099")

    with pytest.raises(ValidationError, match="FIREBASE_AUTH_EMULATOR_HOST"):
        Settings(_env_file=None)
