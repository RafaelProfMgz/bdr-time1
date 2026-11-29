"""Reconstrói os índices do Meilisearch a partir do Postgres e espera terminar.

Roda dentro do container `indexador-busca`, o único com a chave de escrita do Meilisearch:

    docker compose exec indexador-busca python -m app.indexar_tudo

O que faz
1. Prepara os índices (cria e configura se faltar): itens, textos, obras e orçamentos.
2. Esvazia os índices e marca tudo para indexar de novo: itens revisados (fila
   `item_busca_pendente`), textos lidos (`metadados.texto_indexado`) e obras e orçamentos
   (`indexado_em` nulo).
3. Processa os lotes até não sobrar nada pendente. Se o indexador em segundo plano pegar parte
   do trabalho, espera ele terminar.
"""

import sys
from dataclasses import dataclass, field
from time import monotonic, sleep

from sqlalchemy import Engine, create_engine, func, insert, or_, select, update

from app.core.config import get_settings
from app.indexador_busca import (
    CONFIG_INDICE_OBRAS,
    CONFIG_INDICE_ORCAMENTOS,
    INDEXADO_EM,
    LIDO_EM,
    indexar_alterados,
    indexar_lote,
    indexar_textos_lote,
    preparar_indice,
    preparar_indice_simples,
    preparar_indice_textos,
)
from app.models import Documento, ItemBuscaPendente, ItemPlanilha, Obra, Orcamento
from app.services.busca import itens_consultaveis
from app.services.meili import Meili

PRAZO_S = 30 * 60


@dataclass
class Indices:
    itens: Meili
    textos: Meili
    obras: Meili
    orcamentos: Meili

    def todos(self) -> list[Meili]:
        return [self.itens, self.textos, self.obras, self.orcamentos]


@dataclass
class Totais:
    marcados: dict[str, int] = field(default_factory=dict)
    indexados: dict[str, int] = field(
        default_factory=lambda: dict.fromkeys(("itens", "textos", "obras", "orcamentos"), 0)
    )


def marcar_tudo(engine: Engine) -> dict[str, int]:
    """Marca tudo como não indexado. Devolve quanto ficou pendente em cada índice."""
    with engine.begin() as conn:
        existentes = select(ItemBuscaPendente.item_id)
        itens = itens_consultaveis(ItemPlanilha.id).where(ItemPlanilha.id.not_in(existentes))
        conn.execute(insert(ItemBuscaPendente).from_select(["item_id"], itens))
        conn.execute(
            update(Documento)
            .where(LIDO_EM.is_not(None))
            .values(metadados=Documento.metadados.op("-")("texto_indexado"))
        )
        for modelo in (Obra, Orcamento):
            # `atualizado_em` repetido: não conta como alteração do registro.
            conn.execute(
                update(modelo).values(indexado_em=None, atualizado_em=modelo.atualizado_em)
            )
    return pendentes(engine)


def pendentes(engine: Engine) -> dict[str, int]:
    with engine.connect() as conn:

        def contar(modelo, *filtro) -> int:
            return conn.scalar(select(func.count()).select_from(modelo).where(*filtro)) or 0

        return {
            "itens": contar(ItemBuscaPendente),
            "textos": contar(
                Documento, LIDO_EM.is_not(None), INDEXADO_EM.is_distinct_from(LIDO_EM)
            ),
            **{
                nome: contar(
                    modelo,
                    or_(modelo.indexado_em.is_(None), modelo.indexado_em < modelo.atualizado_em),
                )
                for nome, modelo in (("obras", Obra), ("orcamentos", Orcamento))
            },
        }


def indexar_tudo(engine: Engine, indices: Indices, *, limpar: bool = True) -> Totais:
    preparar_indice(engine, indices.itens)
    preparar_indice_textos(indices.textos)
    preparar_indice_simples(indices.obras, CONFIG_INDICE_OBRAS)
    preparar_indice_simples(indices.orcamentos, CONFIG_INDICE_ORCAMENTOS)
    if limpar:
        for meili in indices.todos():
            meili.escrever("DELETE", f"{meili.caminho_indice}/documents", None)
    t = Totais(marcados=marcar_tudo(engine))
    passos = {
        "orcamentos": lambda: indexar_alterados(engine, indices.orcamentos, "orcamento"),
        "obras": lambda: indexar_alterados(engine, indices.obras, "obra"),
        "itens": lambda: indexar_lote(engine, indices.itens),
        "textos": lambda: indexar_textos_lote(engine, indices.textos),
    }
    prazo = monotonic() + PRAZO_S
    while monotonic() < prazo:
        trabalhou = False
        for nome, passo in passos.items():
            if n := passo():
                t.indexados[nome] += n
                trabalhou = True
                break
        if trabalhou:
            continue
        if not any(pendentes(engine).values()):
            return t
        sleep(1)  # o indexador em segundo plano está com um lote
    raise TimeoutError("Indexação não terminou no prazo")


def main() -> None:
    s = get_settings()
    engine = create_engine(s.migration_url, pool_pre_ping=True)
    chave = s.meili_index_key
    indices = Indices(
        itens=Meili(s.meili_url, chave, s.meili_index),
        textos=Meili(s.meili_url, chave, s.meili_index_textos),
        obras=Meili(s.meili_url, chave, s.meili_index_obras),
        orcamentos=Meili(s.meili_url, chave, s.meili_index_orcamentos),
    )
    print(f"Reindexando {', '.join(m.indice for m in indices.todos())}...", flush=True)
    t = indexar_tudo(engine, indices, limpar="--sem-limpar" not in sys.argv)
    for nome, marcados in t.marcados.items():
        print(f"{nome}: {marcados} marcados, {t.indexados[nome]} indexados por este comando")
    print("(o que faltar foi feito pelo indexador em segundo plano)\nÍndices em dia.")


if __name__ == "__main__":
    main()
