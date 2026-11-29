"""Assistente do Planejar (Bedrock): entende o pedido, monta as chaves, busca e comenta.

1. A IA lê o pedido e devolve um entendimento curto e as chaves (tool `montar_busca`).
2. Meilisearch (busca livre) + scikit-learn (ranking aproximado) acham as obras semelhantes.
3. A IA lê o ranking, pode consultar itens orçados (tool `buscar_itens_orcados`) e escreve a
   descrição e as dicas, marcando como (estimativa) o que não veio da base.

A lista devolvida ao front é sempre a do passo 2; o texto da IA só a comenta.
"""

import json
import logging
import re
import uuid

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Obra
from app.schemas.planejamento import ChavesDoPedido, ObrasSemelhantes, RespostaDoAssistente
from app.services import busca, historico, ia, planejamento
from app.services.meili import MeiliErro

logger = logging.getLogger(__name__)
MAX_RODADAS = 4
LIMITE_ITENS = 10
LIMITE_TIPOLOGIAS = 200

MONTAR_BUSCA = {
    "name": "montar_busca",
    "description": (
        "Monta as chaves da busca de obras semelhantes a partir do pedido. Preencha só o que o "
        "pedido disser ou indicar com clareza; o que não foi dito fica de fora."
    ),
    "inputSchema": {
        "json": {
            "type": "object",
            "properties": {
                "entendimento": {
                    "type": "string",
                    "description": "Uma ou duas frases, com suas palavras, do que o usuário quer.",
                },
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
            "required": ["entendimento", "tipologia"],
        }
    },
}

BUSCAR_ITENS = {
    "name": "buscar_itens_orcados",
    "description": (
        "Procura itens de planilhas revisadas da empresa (descrição, unidade, quantidade, obra). "
        "A quantidade e o fornecedor são aproximados. Não traz preços."
    ),
    "inputSchema": {
        "json": {
            "type": "object",
            "properties": {
                "texto": {"type": "string", "description": "O que procurar, ex.: concreto fck 30"},
                "quantidade": {"type": "number", "description": "Quantidade aproximada"},
                "fornecedor": {"type": "string", "description": "Nome aproximado do fornecedor"},
            },
            "required": ["texto"],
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


def _texto(mensagem: dict) -> str:
    return "\n".join(b["text"] for b in mensagem.get("content", []) if "text" in b).strip()


def _resumo_das_obras(
    resultado: ObrasSemelhantes, tecnico: dict[int, dict] | None = None
) -> list[dict]:
    """Obras semelhantes para a IA. `tecnico`: indicadores e armazéns aprovados das planilhas de
    gestão (sem dinheiro), com a origem de cada valor."""
    campos = ("nome", "tipologia", "cidade", "uf", "ano", "area_m2", "capacidade",
              "comprimento", "largura", "altura", "fundacao")  # fmt: skip
    tecnico = tecnico or {}
    return [
        {
            **{c: v for c, v in s.obra.model_dump(mode="json").items() if c in campos},
            "similaridade_pct": s.similaridade,
            "campos_sem_dado": s.ausentes,
            **({"historico_tecnico": tecnico[s.obra.id]} if s.obra.id in tecnico else {}),
        }
        for s in resultado.semelhantes
    ]


def _executar_itens(db, empresa_id, permissoes: set[str], entrada: dict) -> dict:
    texto = str(entrada.get("texto") or "").strip()[:200]
    if not texto:
        return {"erro": "informe o texto"}
    fornecedor = entrada.get("fornecedor")
    pode_insumo = "insumo:ver" in permissoes
    if fornecedor and not pode_insumo:
        return {"erro": "sem permissão para filtrar por fornecedor"}
    try:
        quantidade = float(entrada["quantidade"]) if entrada.get("quantidade") else None
    except (TypeError, ValueError):
        quantidade = None
    r = busca.buscar_itens(
        db,
        empresa_id,
        texto,
        obra_id=None,
        limite=LIMITE_ITENS,
        offset=0,
        mostrar_insumo=pode_insumo,
        quantidade=quantidade if quantidade and quantidade > 0 else None,
        fornecedor=str(fornecedor)[:200] if fornecedor else None,
    )
    return {
        "itens": [
            {
                "descricao": i.descricao,
                "unidade": i.unidade,
                "quantidade": None if i.quantidade is None else float(i.quantidade),
                "obra": i.obra_nome,
                "arquivo": i.nome_arquivo,
            }
            for i in r.itens
        ],
        "faixa_de_quantidade": r.fator_faixa,
        "fornecedores_encontrados": r.fornecedores,
    }


def _sistema(contexto: str) -> str:
    return f"{ia.habilidades()}\n\n# Contexto desta empresa\n\n{contexto}"


def responder(
    db: Session, empresa_id: uuid.UUID, permissoes: set[str], pergunta: str
) -> RespostaDoAssistente:
    """Levanta `ia.IaErro` (passo 1) ou `MeiliErro` (busca). Falha no passo 3 vira resposta nula."""
    tipologias = _tipologias(db, empresa_id)
    contexto = "Tipologias já cadastradas: " + ("; ".join(tipologias) or "nenhuma ainda") + "."
    sistema = _sistema(contexto)

    # 1. Entendimento + chaves.
    primeira = ia.conversar(
        sistema,
        [{"role": "user", "content": [{"text": pergunta}]}],
        [MONTAR_BUSCA],
        forcar="montar_busca",
        max_tokens=500,
    )
    uso = _uso_da_ferramenta(primeira["mensagem"], "montar_busca") or {"input": {}}
    entrada = uso.get("input") or {}
    entendimento = str(entrada.get("entendimento") or "").strip() or pergunta
    chaves = _chaves(entrada, pergunta)

    # 2. Busca livre + ranking aproximado.
    resultado = planejamento.obras_semelhantes(db, empresa_id, chaves)

    # 3. Descrição e dicas, com consulta opcional aos itens orçados.
    ferramentas = [BUSCAR_ITENS] if "projeto:ver" in permissoes else []
    dados = {
        "pedido": pergunta,
        "chaves_da_busca": chaves.model_dump(mode="json", exclude_none=True),
        "faixa_usada": resultado.fator_faixa,
        "obras_semelhantes": _resumo_das_obras(
            resultado,
            historico.contexto_tecnico(db, empresa_id, [s.obra.id for s in resultado.semelhantes]),
        ),
    }
    mensagens = [
        {
            "role": "user",
            "content": [
                {
                    "text": (
                        "Resultado da busca na base da empresa (JSON abaixo). Escreva para o "
                        "orçamentista: ### Referências (as obras mais úteis e por quê), "
                        "### Dicas (o que conferir no orçamento) e, se precisar, ### Lacunas "
                        "(o que falta na base, com estimativas marcadas). Seja breve.\n\n"
                        + json.dumps(dados, ensure_ascii=False)
                    )
                }
            ],
        }
    ]
    resposta: str | None = None
    try:
        for _ in range(MAX_RODADAS):
            r = ia.conversar(sistema, mensagens, ferramentas or None)
            mensagens.append(r["mensagem"])
            if r["parada"] != "tool_use":
                resposta = sem_precos(_texto(r["mensagem"])) or None
                break
            retornos = []
            for bloco in r["mensagem"].get("content", []):
                uso = bloco.get("toolUse")
                if not uso:
                    continue
                if uso.get("name") == BUSCAR_ITENS["name"] and ferramentas:
                    saida = _executar_itens(db, empresa_id, permissoes, uso.get("input") or {})
                else:
                    saida = {"erro": "ferramenta desconhecida"}
                retornos.append(
                    {"toolResult": {"toolUseId": uso["toolUseId"], "content": [{"json": saida}]}}
                )
            mensagens.append({"role": "user", "content": retornos})
    except (ia.IaErro, MeiliErro) as exc:
        logger.warning("Assistente sem descrição: %s", type(exc).__name__)

    return RespostaDoAssistente(
        entendimento=entendimento,
        chaves=chaves,
        resposta=resposta,
        semelhantes=resultado.semelhantes,
        fator_faixa=resultado.fator_faixa,
        modelo=get_settings().bedrock_modelo,
    )
