from pydantic import BaseModel


class TextoDoPedido(BaseModel):
    """Texto extraído do arquivo ou do áudio. O front junta ao campo do pedido."""

    texto: str
    model_config = {"json_schema_extra": {"example": {"texto": "Armazém graneleiro de 4.800 m²"}}}
