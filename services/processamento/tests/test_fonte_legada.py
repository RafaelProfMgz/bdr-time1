from pathlib import Path

import pytest

from tests.legado import pedido_legado

ORIGINAL = Path(__file__).resolve().parents[3] / "backend/app/services/pedido.py"


@pytest.mark.skipif(not ORIGINAL.exists(), reason="backend legado já removido")
def test_copia_congelada_igual_ao_legado():
    trocas = {
        "from app.core.config import get_settings": "<config>",
        "from processamento.config import configuracao as get_settings": "<config>",
        "from app.core.erros import ErroDeNegocio": "<erros>",
        "from tests.legado.erros import ErroDeNegocio": "<erros>",
    }

    def normalizar(texto: str) -> str:
        for original, marcador in trocas.items():
            texto = texto.replace(original, marcador)
        return texto

    copia = Path(pedido_legado.__file__).read_text(encoding="utf-8")
    assert normalizar(copia) == normalizar(ORIGINAL.read_text(encoding="utf-8"))
