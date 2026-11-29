"""Inicializa os índices e as chaves restritas do Meilisearch.

Local (Docker Compose): lê a chave mestra de /run/meili-master/master e grava as chaves
restritas em arquivos lidos pela API (busca) e pelo indexador (escrita).

AWS (tarefa única do ECS): a chave mestra vem de MEILI_MASTER_KEY e as chaves restritas são
gravadas nos segredos MEILI_SEARCH_KEY_SECRET_ARN e MEILI_INDEX_KEY_SECRET_ARN, injetados
depois na API e no indexador.
"""

import os
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import create_engine

from app.core.config import get_settings
from app.indexador_busca import (
    CONFIG_INDICE_OBRAS,
    CONFIG_INDICE_ORCAMENTOS,
    preparar_indice,
    preparar_indice_simples,
    preparar_indice_textos,
)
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
    """Chave restrita aos índices do Traço (`<índice>*`: itens e textos).

    O uid muda com o escopo (`-v2`): o Meilisearch não deixa alterar os índices de uma chave.
    """
    uid = str(uuid5(NAMESPACE_URL, f"traco/{meili.indice}/{nome}-v2"))
    try:
        chave = meili.requisicao("GET", f"/keys/{uid}")
    except MeiliErro as exc:
        if not exc.nao_encontrado:
            raise
        chave = meili.requisicao(
            "POST",
            "/keys",
            {"uid": uid, "actions": acoes, "indexes": [f"{meili.indice}*"], "expiresAt": None},
        )
    return chave["key"]


def main() -> None:
    settings = get_settings()
    mestra = os.environ.get("MEILI_MASTER_KEY") or Path("/run/meili-master/master").read_text()
    mestra = mestra.strip()
    meili = Meili(settings.meili_url, mestra, settings.meili_index)
    busca = garantir_chave(meili, "busca", ["search"])
    indexacao = garantir_chave(meili, "indexacao", ACOES_INDEXACAO)
    preparar_indice(
        create_engine(settings.migration_url),
        Meili(settings.meili_url, indexacao, settings.meili_index),
    )
    preparar_indice_textos(Meili(settings.meili_url, indexacao, settings.meili_index_textos))
    preparar_indice_simples(
        Meili(settings.meili_url, indexacao, settings.meili_index_obras), CONFIG_INDICE_OBRAS
    )
    preparar_indice_simples(
        Meili(settings.meili_url, indexacao, settings.meili_index_orcamentos),
        CONFIG_INDICE_ORCAMENTOS,
    )
    gravar_chaves(busca, indexacao, settings.aws_region)


def gravar_chaves(busca: str, indexacao: str, regiao: str) -> None:
    segredo_busca = os.environ.get("MEILI_SEARCH_KEY_SECRET_ARN")
    segredo_indexacao = os.environ.get("MEILI_INDEX_KEY_SECRET_ARN")
    if segredo_busca and segredo_indexacao:
        import boto3

        sm = boto3.client("secretsmanager", region_name=regiao)
        for segredo, valor in ((segredo_busca, busca), (segredo_indexacao, indexacao)):
            atual = sm.get_secret_value(SecretId=segredo)["SecretString"]
            if atual != valor:
                sm.put_secret_value(SecretId=segredo, SecretString=valor)
        return
    Path("/run/meili-busca/meili_search_key").write_text(busca)
    Path("/run/meili-indexacao/meili_index_key").write_text(indexacao)


if __name__ == "__main__":
    main()
