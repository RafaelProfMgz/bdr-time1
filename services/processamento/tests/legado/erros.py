"""Erros de negócio. Services e dependências os lançam; o handler em main.py vira resposta HTTP."""


class ErroDeNegocio(Exception):
    status_code = 400
    mensagem = "Requisição inválida"

    def __init__(self, mensagem: str | None = None) -> None:
        self.mensagem = mensagem or self.mensagem
        super().__init__(self.mensagem)
