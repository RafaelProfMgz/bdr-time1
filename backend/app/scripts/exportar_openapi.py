"""Exporta o OpenAPI da API para docs/api/openapi.json (contrato usado pelo front).

Uso (em backend/):  uv run python -m app.scripts.exportar_openapi
O teste tests/test_openapi.py falha se o arquivo versionado estiver desatualizado.
"""

import json
from pathlib import Path

DESTINO = Path(__file__).resolve().parents[3] / "docs" / "api" / "openapi.json"


def gerar_json() -> str:
    from app.main import create_app

    esquema = create_app().openapi()
    return json.dumps(esquema, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def main() -> None:
    DESTINO.parent.mkdir(parents=True, exist_ok=True)
    DESTINO.write_text(gerar_json(), encoding="utf-8")
    print(f"OpenAPI exportado em {DESTINO}")


if __name__ == "__main__":
    main()
