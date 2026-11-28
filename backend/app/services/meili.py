"""Cliente HTTP do Meilisearch. As chaves ficam no servidor."""

import json
from time import monotonic, sleep
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


class MeiliErro(Exception):
    def __init__(self, mensagem: str, *, nao_encontrado: bool = False) -> None:
        super().__init__(mensagem)
        self.nao_encontrado = nao_encontrado


class Meili:
    def __init__(self, url: str, chave: str, indice: str) -> None:
        self.url = url.rstrip("/")
        self.chave = chave
        self.indice = indice
        self.caminho_indice = f"/indexes/{indice}"

    def requisicao(self, metodo: str, caminho: str, dados: Any = None) -> dict[str, Any]:
        if not self.url or not self.chave:
            raise MeiliErro("Meilisearch sem configuração")
        try:
            url = urlsplit(self.url)
            if url.scheme not in ("http", "https") or not url.netloc:
                raise MeiliErro("URL inválida do Meilisearch")
            req = Request(  # noqa: S310 — somente HTTP(S) da configuração do servidor.
                self.url + caminho,
                method=metodo,
                data=json.dumps(dados).encode() if dados is not None else None,
                headers={"Content-Type": "application/json"},
            )
            req.add_unredirected_header("Authorization", f"Bearer {self.chave}")
            # A URL vem exclusivamente da configuração do servidor.
            with urlopen(req, timeout=5) as resposta:  # noqa: S310
                resultado = json.load(resposta)
        except HTTPError as exc:
            exc.close()
            raise MeiliErro(
                f"Meilisearch respondeu HTTP {exc.code}", nao_encontrado=exc.code == 404
            ) from None
        except (URLError, OSError, ValueError) as exc:
            raise MeiliErro("Falha de comunicação com o Meilisearch") from exc
        if not isinstance(resultado, dict):
            raise MeiliErro("Resposta inválida do Meilisearch")
        return resultado

    def escrever(self, metodo: str, caminho: str, dados: Any) -> None:
        tarefa = self.requisicao(metodo, caminho, dados).get("taskUid")
        if not isinstance(tarefa, int):
            raise MeiliErro("Identificador de tarefa ausente no Meilisearch")
        prazo = monotonic() + 60
        while monotonic() < prazo:
            resultado = self.requisicao("GET", f"/tasks/{tarefa}")
            status = resultado.get("status")
            if status == "succeeded":
                return
            if status not in ("enqueued", "processing"):
                raise MeiliErro(f"Tarefa {tarefa} do Meilisearch falhou")
            sleep(0.25)
        raise MeiliErro(f"Tempo esgotado aguardando a tarefa {tarefa} do Meilisearch")
