"""Inicializa as chaves de busca no ambiente local do Docker Compose."""

from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import create_engine

from app.core.config import get_settings
from app.indexador_busca import preparar_indice
from app.services.meili import Meili, MeiliErro

ACOES_INDEXACAO = [
    "indexes.get",
    "indexes.create",
    "settings.get",
    "settings.update",
    "tasks.get",
    "documents.add",
    "documents.delete",
]


def garantir_chave(meili: Meili, nome: str, acoes: list[str]) -> str:
    uid = str(uuid5(NAMESPACE_URL, f"traco/{meili.indice}/{nome}"))
    try:
        chave = meili.requisicao("GET", f"/keys/{uid}")
    except MeiliErro as exc:
        if not exc.nao_encontrado:
            raise
        chave = meili.requisicao(
            "POST",
            "/keys",
            {"uid": uid, "actions": acoes, "indexes": [meili.indice], "expiresAt": None},
        )
    return chave["key"]


def main() -> None:
    settings = get_settings()
    mestra = Path("/run/meili-master/master").read_text().strip()
    meili = Meili(settings.meili_url, mestra, settings.meili_index)
    busca = garantir_chave(meili, "busca", ["search"])
    indexacao = garantir_chave(meili, "indexacao", ACOES_INDEXACAO)
    preparar_indice(
        create_engine(settings.migration_url),
        Meili(settings.meili_url, indexacao, settings.meili_index),
    )
    Path("/run/meili-busca/meili_search_key").write_text(busca)
    Path("/run/meili-indexacao/meili_index_key").write_text(indexacao)


if __name__ == "__main__":
    main()
