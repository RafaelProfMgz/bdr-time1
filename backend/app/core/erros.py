"""Erros de negócio. Services e dependências os lançam; o handler em main.py vira resposta HTTP."""


class ErroDeNegocio(Exception):
    status_code = 400
    mensagem = "Requisição inválida"

    def __init__(self, mensagem: str | None = None) -> None:
        self.mensagem = mensagem or self.mensagem
        super().__init__(self.mensagem)


class NaoAutenticado(ErroDeNegocio):
    status_code = 401
    mensagem = "Não autenticado"


class SemPermissao(ErroDeNegocio):
    status_code = 403
    mensagem = "Sem permissão"


class NaoEncontrado(ErroDeNegocio):
    status_code = 404
    mensagem = "Não encontrado"


class Conflito(ErroDeNegocio):
    status_code = 409
    mensagem = "Conflito"


class Invalido(ErroDeNegocio):
    """Dado coerente no formato, mas que não serve (ex.: insumo de outra empresa ou inativo)."""

    status_code = 422
    mensagem = "Dados inválidos"
