"""IA extrai as chaves; busca e resumo histórico usam os registros da empresa."""

import re
import uuid

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Obra
from app.schemas.planejamento import ChavesDoPedido, ObrasSemelhantes, RespostaDoAssistente
from app.services import ia, planejamento

LIMITE_TIPOLOGIAS = 200

MONTAR_BUSCA = {
    "name": "montar_busca",
    "description": (
        "Monta as chaves da busca de obras semelhantes a partir do pedido. Preencha só o que o "
        "pedido informar explicitamente; não estime dimensões a partir da área ou tipologia. "
        "O que não foi dito fica de fora."
    ),
    "inputSchema": {
        "json": {
            "type": "object",
            "properties": {
                "tipologia": {
                    "type": "string",
                    "description": "Tipo da obra. Prefira uma das tipologias da empresa.",
                },
                "area": {"type": "number", "description": "Área construída em m²"},
                "capacidade": {"type": "number", "description": "Capacidade em toneladas"},
                "comprimento": {"type": "number", "description": "Em metros"},
                "largura": {"type": "number", "description": "Em metros"},
                "altura": {"type": "number", "description": "Em metros"},
                "fundacao": {"type": "string", "description": "Tipo de fundação"},
                "uf": {"type": "string", "description": "Sigla da UF, 2 letras maiúsculas"},
            },
            "required": ["tipologia"],
        }
    },
}


def _tipologias(db: Session, empresa_id: uuid.UUID) -> list[str]:
    return list(
        db.scalars(
            select(Obra.tipologia)
            .where(Obra.empresa_id == empresa_id, Obra.tipologia.is_not(None))
            .distinct()
            .order_by(Obra.tipologia)
            .limit(LIMITE_TIPOLOGIAS)
        )
    )


def _chaves(bruto: dict, pergunta: str) -> ChavesDoPedido:
    """Valida o que a IA mandou; campo inválido é descartado (não vira valor presumido)."""
    dados = {
        k: v for k, v in bruto.items() if k in ChavesDoPedido.model_fields and v not in ("", None)
    }
    if isinstance(dados.get("uf"), str):
        dados["uf"] = dados["uf"].strip().upper()
    dados.setdefault("tipologia", pergunta[:80])
    for _ in range(len(dados)):
        try:
            return ChavesDoPedido.model_validate(dados)
        except ValidationError as exc:
            for erro in exc.errors():
                campo = erro["loc"][0] if erro["loc"] else None
                if campo == "tipologia":
                    dados["tipologia"] = str(dados["tipologia"]).strip()[:80] or pergunta[:80]
                else:
                    dados.pop(campo, None)
    return ChavesDoPedido(tipologia=pergunta[:80])


def _uso_da_ferramenta(mensagem: dict, nome: str) -> dict | None:
    for bloco in mensagem.get("content", []):
        uso = bloco.get("toolUse")
        if uso and uso.get("name") == nome:
            return uso
    return None


# Trava final: preço só para quem tem `preco:ver`, e a IA não recebe nem deve inventar preço.
_DINHEIRO = re.compile(r"R\$|\breais\b|\bBRL\b|\$\s*\d", re.IGNORECASE)
AVISO_PRECO = "_(trecho com valor em dinheiro removido: o assistente não informa preços)_"


def sem_precos(texto: str) -> str:
    linhas = []
    for linha in texto.splitlines():
        if _DINHEIRO.search(linha):
            if not linhas or linhas[-1] != AVISO_PRECO:
                linhas.append(AVISO_PRECO)
        else:
            linhas.append(linha)
    return "\n".join(linhas).strip()


def _resumo_historico(resultado: ObrasSemelhantes) -> str:
    """Resumo dos registros retornados, sem completar lacunas com texto generativo."""
    if not resultado.semelhantes:
        return "Nenhuma obra semelhante encontrada na base para este pedido."
    linhas = ["### Referências históricas"]
    campos = (
        ("area_m2", "área", "m²"),
        ("capacidade", "capacidade", "t"),
        ("comprimento", "comprimento", "m"),
        ("largura", "largura", "m"),
        ("altura", "altura", "m"),
        ("fundacao", "fundação", ""),
    )
    for semelhante in resultado.semelhantes[:5]:
        obra = semelhante.obra
        dados, ausentes = [], []
        for campo, rotulo, unidade in campos:
            valor = getattr(obra, campo)
            if valor is None:
                ausentes.append(rotulo)
            else:
                dados.append(f"{rotulo}: {valor} {unidade}".strip())
        linhas.append(f"- {obra.nome} — semelhança aproximada: {semelhante.similaridade}%.")
        if dados:
            linhas.append("  Dados desta obra: " + "; ".join(dados) + ".")
        if ausentes:
            linhas.append("  Não identificado nesta obra: " + ", ".join(ausentes) + ".")
    linhas.extend(
        [
            "### Uso das referências",
            "Dados históricos das obras citadas. Medidas ausentes permanecem não identificadas. "
            "A semelhança é aproximada e não constitui dimensionamento da nova obra.",
        ]
    )
    return sem_precos("\n".join(linhas))


def _sistema(contexto: str) -> str:
    return f"{ia.habilidades()}\n\n# Contexto desta empresa\n\n{contexto}"


def responder(db: Session, empresa_id: uuid.UUID, pergunta: str) -> RespostaDoAssistente:
    """Interpreta o pedido, busca referências e resume somente os registros retornados."""
    tipologias = _tipologias(db, empresa_id)
    contexto = "Tipologias já cadastradas: " + ("; ".join(tipologias) or "nenhuma ainda") + "."
    sistema = _sistema(contexto)

    # 1. Extração das chaves explícitas do pedido.
    primeira = ia.conversar(
        sistema,
        [{"role": "user", "content": [{"text": pergunta}]}],
        [MONTAR_BUSCA],
        forcar="montar_busca",
        max_tokens=500,
    )
    uso = _uso_da_ferramenta(primeira["mensagem"], "montar_busca") or {"input": {}}
    entrada = uso.get("input") or {}
    chaves = _chaves(entrada, pergunta)

    # 2. Busca livre + ranking aproximado.
    resultado = planejamento.obras_semelhantes(db, empresa_id, chaves)

    return RespostaDoAssistente(
        entendimento=sem_precos(pergunta),
        chaves=chaves,
        resposta=_resumo_historico(resultado),
        semelhantes=resultado.semelhantes,
        fator_faixa=resultado.fator_faixa,
        modelo=get_settings().bedrock_modelo,
    )
