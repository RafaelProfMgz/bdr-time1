from pathlib import Path

import pytest

from tests.legado import semelhanca_legado

ORIGINAL = Path(__file__).resolve().parents[3] / "backend/app/services/semelhanca.py"


@pytest.mark.skipif(not ORIGINAL.exists(), reason="backend legado já removido")
def test_copia_congelada_igual_ao_legado():
    def normalizar(texto: str) -> str:
        return texto.replace("from app.schemas.acervo import", "from <obra> import").replace(
            "from tests.legado.obra import", "from <obra> import"
        )

    copia = Path(semelhanca_legado.__file__).read_text(encoding="utf-8")
    assert normalizar(copia) == normalizar(ORIGINAL.read_text(encoding="utf-8"))
