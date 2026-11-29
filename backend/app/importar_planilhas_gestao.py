"""Importa as planilhas de gestão da empresa (controle de propostas, custos por centro de custo,
quantitativos orçado x projeto, históricos por obra e preços de referência) para o banco.

Uso (Postgres no ar e migrações aplicadas):

    uv run python -m app.importar_planilhas_gestao "/pasta/das/planilhas" --empresa-id <uuid>
    uv run python -m app.importar_planilhas_gestao "/pasta" --empresa-id <uuid> --ensaio

O que lê (pelo nome da aba, em qualquer arquivo .xlsx/.xlsm/.xlsb da pasta):
- Controle Orçamentos ............ controle_proposta
- Banco de Dados GC .............. custo_centro_obra e centro_custo
- Dados GC ....................... centro_custo_descricao
- Relatório R01 (COP da obra) .... quantitativo_servico (e liga o documento à obra)
- Materiais, Mão de Obra,
  Equipamentos e Fretes .......... custo_insumo_referencia
- Quantitativos Globais, Histórico Geral, Histórico Concreto, Histórico Margens,
  Armazéns Graneleiros ........... obra_indicador (uma linha por célula)
- Armazéns Graneleiros ........... também armazem_graneleiro (uma linha por armazém)
- Orçamento, MC TOTAL, Custo Sienge  orcamento_planilha_item (com memorial de cálculo)
- Verbas em Geral, Eletromecânica .. custo_insumo_referencia
- TODAS as abas .................. planilha_linha: cada linha não vazia, como está na planilha
  (inclusive as que também viram tabela), para nenhum dado ficar de fora.
O resumo lista as abas que ficaram só na forma bruta (planilha_linha).

Regras
- Cada arquivo vira um `documento` da empresa (sem obra, exceto o COP, que é de uma obra).
- Todo registro guarda a origem (documento, aba, linha; coluna nos indicadores) e nasce `pendente`.
- Valor ausente ou inválido fica NULL. Nada é estimado nem completado.
- Obra só é criada a partir de abas que informam o status dela (Banco de Dados GC, Histórico
  Geral, Quantitativos Globais, Histórico Concreto). Nas outras, o registro é ligado a uma obra
  que já existe pelo número (`728 - ...`) ou fica com `obra_id` nulo e o texto original.
- Rodar de novo não duplica: cada registro é único pela origem.
- Nada sai da máquina: o conteúdo não é enviado a serviço externo nem logado.
"""

import argparse
import datetime as dt
import math
import re
import sys
import uuid
import warnings
from collections import Counter, defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.tenant import fixar_contexto
from app.importar_obra import normalizar, sha256_do_arquivo
from app.models import (
    ArmazemGraneleiro,
    CentroCusto,
    CentroCustoDescricao,
    ControleProposta,
    CustoCentroObra,
    CustoInsumoReferencia,
    Documento,
    Empresa,
    Obra,
    ObraIndicador,
    OrcamentoPlanilhaItem,
    PlanilhaLinha,
    QuantitativoServico,
)
from app.models.documento import StatusDocumento

NAO_IDENTIFICADO = "não identificado"
EXTENSOES = {".xlsx", ".xlsm", ".xlsb"}
MAX_COLUNAS = 200
LINHAS_VAZIAS_MAX = 500
LOTE = 1000
LIMITE_NUMERO = Decimal(10) ** 13  # cabe em todas as colunas numéricas

# Erros de fórmula como o pyxlsb devolve (.xlsb): #NULL!, #DIV/0!, #VALUE!, #REF!, #NAME?,
# #NUM!, #N/A. No .xlsx/.xlsm eles chegam como texto começando por "#".
ERROS_XLSB = {"0x0", "0x7", "0xf", "0x17", "0x1d", "0x24", "0x2a"}

Linha = tuple[int, tuple]  # (número da linha na planilha, valores)
Registro = dict[str, Any]


# --------------------------------------------------------------------------- conversão de células


def texto(valor: Any, tamanho: int | None = None) -> str | None:
    """Texto da célula, sem espaços nas pontas. Número inteiro vira '123' (sem '.0')."""
    if valor is None or isinstance(valor, bool):
        return None
    if isinstance(valor, float):
        if not math.isfinite(valor):
            return None
        valor = int(valor) if valor.is_integer() else valor
    if isinstance(valor, dt.datetime | dt.date):
        valor = valor.isoformat()[:10]
    t = re.sub(r"\s+", " ", str(valor)).strip()
    if not t or t.startswith("#") or t in {"-", "–", "—"} or t in ERROS_XLSB:
        return None  # #REF!, #N/D (e os mesmos erros no .xlsb); "-" = sem dado
    return t[:tamanho] if tamanho else t


def numero(valor: Any) -> Decimal | None:
    """Decimal só quando a célula é número de verdade e cabe nas colunas; senão None."""
    if valor is None or isinstance(valor, bool):
        return None
    if isinstance(valor, str):
        v = valor.strip()
        if not re.fullmatch(r"-?\d+([.,]\d+)?", v):
            return None
        valor = v.replace(",", ".")
    if isinstance(valor, float) and not math.isfinite(valor):
        return None
    if not isinstance(valor, int | float | Decimal | str):
        return None
    try:
        dec = Decimal(repr(valor)) if isinstance(valor, float) else Decimal(valor)
    except InvalidOperation:
        return None
    return dec if abs(dec) < LIMITE_NUMERO else None


def data(valor: Any) -> dt.date | None:
    if isinstance(valor, dt.datetime):
        return valor.date()
    if isinstance(valor, dt.date):
        return valor
    return None


def codigo(valor: Any, tamanho: int = 20) -> str | None:
    """Código como aparece na planilha: 644.0 -> '644'."""
    return texto(valor, tamanho)


def ano(valor: Any) -> int | None:
    """Ano da planilha; dois dígitos (22) são do século atual (2022), como na codificação 22_010."""
    n = numero(valor)
    if n is None or n != n.to_integral_value():
        return None
    a = int(n)
    if 0 <= a < 100:
        a += 2000
    return a if 1900 <= a <= 2100 else None


_OBRA = re.compile(r"^\s*(\d{1,6})\s*(?:[-–]\s*)?(\S.*)?$")


def referencia_obra(valor: Any) -> tuple[str, str] | None:
    """'728 - SPE FS USINA DE ETANOL' -> ('728', texto completo). None se não começa por número."""
    t = texto(valor, 255)
    if not t:
        return None
    m = _OBRA.match(t)
    if not m or not m.group(2):
        return None
    return m.group(1), t


STATUS_OBRA = {
    "finalizada": "concluida",
    "encerrada": "concluida",
    "concluido": "concluida",
    "concluida": "concluida",
    "em andamento": "em_andamento",
    "ativa": "em_andamento",
    "em execucao": "em_andamento",
}


def status_da_obra(valor: Any) -> str | None:
    t = texto(valor)
    return STATUS_OBRA.get(normalizar(t)) if t else None


def chave(cabecalho: str) -> str:
    """Cabeçalho normalizado para consulta: 'CUSTO ORÇ/M² CIVIL' -> 'custo_orc_m2_civil'."""
    t = normalizar(cabecalho.replace("²", "2").replace("³", "3"))
    return re.sub(r"[^a-z0-9]+", "_", t).strip("_")[:120] or "coluna"


# --------------------------------------------------------------------------- leitura


def ler_abas(caminho: Path) -> dict[str, list[Linha]]:
    """Todas as abas com as linhas não vazias, lendo os valores calculados (cache das fórmulas)."""
    abas: dict[str, list[Linha]] = {}
    if caminho.suffix.lower() == ".xlsb":
        from pyxlsb import open_workbook

        with open_workbook(str(caminho)) as wb:
            for nome in wb.sheets:
                with wb.get_sheet(nome) as aba:
                    linhas: list[Linha] = []
                    vazias = 0
                    for row in aba.rows():
                        valores = tuple(c.v for c in row[:MAX_COLUNAS])
                        if any(v not in (None, "") for v in valores):
                            linhas.append((row[0].r + 1, valores))
                            vazias = 0
                        else:
                            vazias += 1
                            if vazias >= LINHAS_VAZIAS_MAX:
                                break
                    abas[nome] = linhas
        return abas

    from openpyxl import load_workbook

    wb = load_workbook(caminho, read_only=True, data_only=True)
    try:
        for aba in wb.worksheets:
            linhas = []
            vazias = 0
            for n, valores in enumerate(
                aba.iter_rows(values_only=True, max_col=MAX_COLUNAS), start=1
            ):
                if any(v not in (None, "") for v in valores):
                    linhas.append((n, tuple(valores)))
                    vazias = 0
                else:
                    vazias += 1
                    if vazias >= LINHAS_VAZIAS_MAX:
                        break
            abas[aba.title] = linhas
    finally:
        wb.close()
    return abas


def achar_cabecalho(
    linhas: list[Linha], obrigatorios: tuple[str, ...], ate: int = 40
) -> tuple[int, dict[str, int]] | None:
    """Primeira linha (entre as `ate` primeiras) que tem todos os cabeçalhos obrigatórios.

    Devolve (posição na lista, {cabeçalho normalizado: índice da coluna}). Cabeçalho repetido
    ganha sufixo ' (2)', ' (3)'...
    """
    procurados = {normalizar(o) for o in obrigatorios}
    for pos, (_, valores) in enumerate(linhas[:ate]):
        mapa: dict[str, int] = {}
        for i, v in enumerate(valores):
            t = texto(v)
            if not t:
                continue
            k = normalizar(t)
            n = 2
            base = k
            while k in mapa:
                k = f"{base} ({n})"
                n += 1
            mapa[k] = i
        if procurados <= set(mapa):
            return pos, mapa
    return None


def celula(valores: tuple, mapa: dict[str, int], *nomes: str) -> Any:
    """Valor da primeira coluna encontrada entre os nomes aceitos (iguais ou, se não houver,
    cabeçalho que começa pelo nome: planilhas cortam cabeçalhos longos)."""
    for nome in nomes:
        i = mapa.get(normalizar(nome))
        if i is None:
            i = next((c for k, c in mapa.items() if k.startswith(normalizar(nome))), None)
        if i is not None and i < len(valores):
            return valores[i]
    return None


def cabecalho_original(linhas: list[Linha], pos: int) -> dict[int, str]:
    """Índice da coluna -> texto original do cabeçalho (sem quebras de linha)."""
    return {i: t for i, v in enumerate(linhas[pos][1]) if (t := texto(v, 255))}


# --------------------------------------------------------------------------- extração por aba


@dataclass
class Extraido:
    """Registros de um arquivo, por tabela, com a referência de obra a resolver no banco."""

    registros: dict[str, list[Registro]] = field(default_factory=lambda: defaultdict(list))
    obras_com_status: dict[str, tuple[str, str, str | None]] = field(default_factory=dict)
    obra_do_documento: str | None = None  # código da obra (COP)
    abas_lidas: list[str] = field(default_factory=list)
    abas_ignoradas: list[str] = field(default_factory=list)

    def obra_com_status(self, ref: tuple[str, str] | None, status: Any, classe: Any = None):
        """Registra uma obra que pode ser criada (a aba informa o status dela)."""
        st = status_da_obra(status)
        if not ref or not st:
            return
        cls = texto(classe, 80)
        atual = self.obras_com_status.get(ref[0])
        if atual is None:
            self.obras_com_status[ref[0]] = (ref[1], st, cls)
        elif atual[2] is None and cls:  # outra aba traz a classe que faltava
            self.obras_com_status[ref[0]] = (atual[0], atual[1], cls)


def _base(aba: str, linha: int) -> Registro:
    return {"aba": aba[:120], "linha": linha}


CAMPOS_PROPOSTA: dict[str, tuple[tuple[str, ...], Callable[[Any], Any]]] = {
    "numero": (("Nº Proposta",), lambda v: codigo(v, 20)),
    "codificacao": (("Codificação Proposta",), lambda v: texto(v, 255)),
    "cliente": (("Cliente",), lambda v: texto(v, 255)),
    "descricao": (("Descrição Obra",), texto),
    "municipio": (("Município",), lambda v: texto(v, 120)),
    "uf": (("Estado",), lambda v: t if (t := texto(v)) and len(t) == 2 else None),
    "captacao": (("Captação",), lambda v: texto(v, 80)),
    "solicitacao": (("Solicitação",), data),
    "inicio": (("Início",), data),
    "meta": (("Meta",), data),
    "entrega": (("Entrega Proposta",), data),
    "data_fechamento": (("Data Fechamento",), data),
    "status_orcamento": (("Status Orçamento",), lambda v: texto(v, 40)),
    "status_elaboracao": (("Status Elaboração",), lambda v: texto(v, 40)),
    "percentual_orcado": (("% Orç",), numero),
    "revisao": (("Revisão",), lambda v: texto(v, 20)),
    "categoria": (("Categoria",), lambda v: texto(v, 80)),
    "segmento": (("Segmento",), lambda v: texto(v, 80)),
    "tipo": (("Tipo",), lambda v: texto(v, 80)),
    "porte": (("Porte",), lambda v: texto(v, 40)),
    "obra_codigo": (("Nº Sienge",), lambda v: codigo(v, 30)),
    "obra_nome": (("Nº e Nome da Obra",), lambda v: texto(v, 255)),
    "prazo_contratado": (("Prazo Contratado",), lambda v: texto(v, 60)),
    "custo_direto": (("Custo Direto",), numero),
    "percentual_impostos": (("% Impostos",), numero),
    "impostos": (("Impostos",), numero),
    "percentual_margem": (("% Margem",), numero),
    "margem": (("Margem",), numero),
    "ir_csll": (("IR + CSLL",), numero),
    "percentual_margem_liquida": (("% Margem Líquida",), numero),
    "margem_liquida": (("Margem Líquida",), numero),
    "venda": (("Venda",), numero),
    "venda_civil": (("Venda Civil",), numero),
    "aco_civil_kg": (("Aço Civil",), numero),
    "aco_ca_kg": (("Aço CA-50/60",), numero),
    "concreto_m3": (("Concreto",), numero),
    "pre_moldado_m3": (("Pré-moldado",), numero),
    "telha": (("Telha",), numero),
    "isopainel_m2": (("Isopainel",), numero),
    "area_m2": (("Área (m²)",), numero),
    "orcamentista": (("Orçamentista",), lambda v: texto(v, 120)),
    "responsavel_execucao": (("Resp. Execução",), lambda v: texto(v, 120)),
    "analista_projeto": (("Analista Projeto",), lambda v: texto(v, 120)),
    "observacao": (("Observação",), texto),
}
_PROPOSTA_USADAS = {normalizar(n) for nomes, _ in CAMPOS_PROPOSTA.values() for n in nomes} | {"ano"}


def _json(valor: Any) -> Any:
    if isinstance(valor, dt.datetime | dt.date):
        return valor.isoformat()[:10]
    if isinstance(valor, float) and not math.isfinite(valor):
        return None
    if isinstance(valor, int | float | bool) or valor is None:
        return valor
    return texto(valor, 2000)


def extrair_controle_propostas(aba: str, linhas: list[Linha], ext: Extraido) -> bool:
    achado = achar_cabecalho(linhas, ("Ano", "Nº Proposta", "Cliente"))
    if not achado:
        return False
    pos, mapa = achado
    originais = cabecalho_original(linhas, pos)
    for n, valores in linhas[pos + 1 :]:
        a = ano(celula(valores, mapa, "Ano"))
        num = codigo(celula(valores, mapa, "Nº Proposta"))
        if a is None or num is None:
            continue
        reg = _base(aba, n) | {"ano": a}
        for campo, (nomes, conv) in CAMPOS_PROPOSTA.items():
            reg[campo] = conv(celula(valores, mapa, *nomes))
        extras = {
            originais[i]: _json(valores[i])
            for k, i in mapa.items()
            if k not in _PROPOSTA_USADAS and i < len(valores) and i in originais
            and _json(valores[i]) is not None
        }  # fmt: skip
        reg["extras"] = extras or None
        reg["_obra"] = (reg["obra_codigo"], None) if reg["obra_codigo"] else None
        ext.registros["controle_proposta"].append(reg)
    return True


def _familia(valor: Any) -> tuple[str | None, str | None]:
    """'100 - MOBILIZAÇÃO E MANUTENÇÃO' -> ('100', texto completo)."""
    t = texto(valor, 255)
    if not t:
        return None, None
    m = re.match(r"^\s*([\w.]+)\s*-\s*", t)
    return (m.group(1)[:20] if m else None), t


def extrair_banco_gc(aba: str, linhas: list[Linha], ext: Extraido) -> bool:
    achado = achar_cabecalho(linhas, ("Obra", "Cód Família", "CC Atual", "Orçado"))
    if not achado:
        return False
    pos, mapa = achado
    for n, v in linhas[pos + 1 :]:
        ref = referencia_obra(celula(v, mapa, "Obra"))
        if not ref:
            continue
        ext.obra_com_status(ref, celula(v, mapa, "Status da Obra"), celula(v, mapa, "Classe Custo"))
        fam_cod, fam = _familia(celula(v, mapa, "Família"))
        fam_cod = codigo(celula(v, mapa, "Cód Família")) or fam_cod
        cc = codigo(celula(v, mapa, "CC Atual"))
        cc_desc = texto(celula(v, mapa, "Descrição Atual"), 255)
        ext.registros["custo_centro_obra"].append(
            _base(aba, n)
            | {
                "_obra": ref,
                "obra_referencia": ref[1],
                "ano": ano(celula(v, mapa, "Ano")),
                "familia_codigo": fam_cod,
                "familia": fam,
                "centro_custo_codigo": cc,
                "centro_custo_descricao": cc_desc,
                "centro_custo_original_codigo": codigo(celula(v, mapa, "CC Original")),
                "centro_custo_original_descricao": texto(celula(v, mapa, "Descrição"), 255),
                "orcado": numero(celula(v, mapa, "Orçado")),
                "realizado": numero(celula(v, mapa, "Realizado")),
                "comprometido": numero(celula(v, mapa, "Comprometido")),
                "classe_custo": texto(celula(v, mapa, "Classe Custo"), 120),
                "tipo_obra": texto(celula(v, mapa, "Tipo Obra"), 120),
                "caracteristica": texto(celula(v, mapa, "Característica"), 120),
                "status_obra": texto(celula(v, mapa, "Status da Obra"), 40),
                "area_construida_m2": numero(celula(v, mapa, "Área Construída")),
                "capacidade_armazenagem": numero(celula(v, mapa, "Capacidade Armazenagem")),
            }
        )
        if cc:
            ext.registros["centro_custo"].append(
                _base(aba, n)
                | {
                    "codigo": cc,
                    "nome": cc_desc,
                    "familia_codigo": fam_cod,
                    "familia_nome": fam,
                }
            )
    return True


def extrair_dados_gc(aba: str, linhas: list[Linha], ext: Extraido) -> bool:
    achado = achar_cabecalho(linhas, ("Descrição", "Centro de Custo"))
    if not achado:
        return False
    pos, mapa = achado
    for n, v in linhas[pos + 1 :]:
        desc = texto(celula(v, mapa, "Descrição"))
        if not desc:
            continue
        ext.registros["centro_custo_descricao"].append(
            _base(aba, n)
            | {
                "descricao": desc,
                "descricao_normalizada": normalizar(desc),
                "centro_custo_codigo": codigo(celula(v, mapa, "Centro de Custo")),
                "especificacao": texto(celula(v, mapa, "Especificação"), 255),
            }
        )
    return True


def extrair_relatorio_cop(aba: str, linhas: list[Linha], ext: Extraido) -> bool:
    achado = achar_cabecalho(linhas, ("Unidade Construtiva", "Descrição Serviço", "Código GC"))
    if not achado:
        return False
    pos, mapa = achado
    # A obra aparece acima do cabeçalho: célula "Obra" seguida do número e nome.
    ref = None
    for _, v in linhas[:pos]:
        for i, c in enumerate(v[:-1]):
            if texto(c) and normalizar(texto(c)) == "obra":
                ref = referencia_obra(v[i + 1])
                break
        if ref:
            break
    if ref:
        ext.obra_do_documento = ref[0]
    for n, v in linhas[pos + 1 :]:
        desc = texto(celula(v, mapa, "Descrição Serviço"))
        if not desc:
            continue
        ext.registros["quantitativo_servico"].append(
            _base(aba, n)
            | {
                "_obra": ref,
                "unidade_construtiva": texto(celula(v, mapa, "Unidade Construtiva"), 255),
                "etapa": texto(celula(v, mapa, "Etapa"), 255),
                "subetapa": texto(celula(v, mapa, "Subetapa"), 255),
                "projeto": texto(celula(v, mapa, "Projeto"), 255),
                "nivel": texto(celula(v, mapa, "Nivel", "Nível"), 40),
                "item": codigo(celula(v, mapa, "Item"), 40),
                "descricao": desc,
                "descricao_normalizada": normalizar(desc),
                "codigo_gc": codigo(celula(v, mapa, "Código GC")),
                "unidade": texto(celula(v, mapa, "Un.", "Un"), 20),
                "quantidade_orcada": numero(celula(v, mapa, "Qtd Orçado")),
                "preco_unitario_orcado": numero(celula(v, mapa, "Preço Un Orç")),
                "valor_orcado": numero(celula(v, mapa, "R$ Orç")),
                "quantidade_projeto": numero(celula(v, mapa, "Qtd Projeto")),
                "valor_projeto": numero(celula(v, mapa, "R$ Projeto")),
                "desvio_quantidade": numero(celula(v, mapa, "Desvio Qtd")),
                "desvio_valor": numero(celula(v, mapa, "Desvio R$ OrçxProj")),
                "tipo_desvio": texto(celula(v, mapa, "Tipo Desvio"), 80),
                "observacao": texto(celula(v, mapa, "Observação/Justificativa")),
            }
        )
    return True


# aba -> (categoria, cabeçalho da descrição, cabeçalho do custo total, cabeçalho do tipo)
INSUMOS = {
    "materiais": ("material", ("Materiais",), ("Custo Orçado",), ("Referência",)),
    "mao de obra": ("mao_de_obra", ("Mão de Obra",), ("Custo Orçado",), ("Tipo",)),
    "equipamentos e fretes": (
        "equipamento",
        ("Equipamentos e Combustível para Obra", "Equipamentos e Combustível p"),
        ("Orçado",),
        ("Categoria",),
    ),
    "verbas em geral": ("verba", ("Verbas em Geral",), ("Orçado",), ()),
    "eletromecanica": ("eletromecanica", ("Eletromecânica",), ("Custo Orçado",), ("Fornecedor",)),
}


def extrair_insumos(aba: str, linhas: list[Linha], ext: Extraido) -> bool:
    categoria, desc_nomes, total_nomes, tipo_nomes = INSUMOS[normalizar(aba)]
    achado = achar_cabecalho(linhas, ("Centro de Custo", "R$/un"))
    if not achado:
        return False
    pos, mapa = achado
    # Descrição: o cabeçalho é o próprio nome da categoria (às vezes truncado); é a 2ª coluna.
    i_desc = next((mapa[normalizar(n)] for n in desc_nomes if normalizar(n) in mapa), 1)
    cabecalho_desc = normalizar(texto(linhas[pos][1][i_desc]) or "")
    for n, v in linhas[pos + 1 :]:
        desc = texto(v[i_desc]) if i_desc < len(v) else None
        cc_bruto = texto(celula(v, mapa, "Centro de Custo"))
        if (
            not desc
            or normalizar(desc) == cabecalho_desc  # cabeçalho repetido
            or (cc_bruto and normalizar(cc_bruto) == "centro de custo")  # subcabeçalho de seção
            or normalizar(desc).startswith("custo total")  # linha de total (soma), não é preço
        ):
            continue
        ext.registros["custo_insumo_referencia"].append(
            _base(aba, n)
            | {
                "categoria": categoria,
                "centro_custo_codigo": codigo(celula(v, mapa, "Centro de Custo")),
                "descricao": desc,
                "descricao_normalizada": normalizar(desc),
                "unidade": texto(celula(v, mapa, "un", "Un"), 20),
                "preco_unitario": numero(celula(v, mapa, "R$/un")),
                "quantidade": numero(celula(v, mapa, "Qtd.")),
                "custo_orcado": numero(celula(v, mapa, *total_nomes)),
                "tipo": texto(celula(v, mapa, *tipo_nomes), 80) if tipo_nomes else None,
                "referencia": texto(celula(v, mapa, "Referência"), 255),
            }
        )
    return True


def extrair_orcamento(aba: str, linhas: list[Linha], ext: Extraido) -> bool:
    """Abas Orçamento e MC TOTAL: hierarquia com composição do preço e memorial à esquerda."""
    achado = achar_cabecalho(linhas, ("Item", "Descrição", "Qtde", "Custo unit insumo"))
    if not achado:
        return False
    pos, mapa = achado
    i_item = mapa["item"]
    fonte = "mc_total" if normalizar(aba) == "mc total" else "orcamento"
    for n, v in linhas[pos + 1 :]:
        desc = texto(celula(v, mapa, "Descrição"))
        if not desc:
            continue
        memorial = [v[i] if 0 <= i < len(v) else None for i in (i_item - 4, i_item - 3, i_item - 2)]
        param, unid, valor = memorial
        unid_txt = texto(unid, 20)
        valor_num = numero(valor)
        valor_txt = None if valor_num is not None else texto(valor)
        ext.registros["orcamento_planilha_item"].append(
            _base(aba, n)
            | {
                "_do_documento": True,
                "fonte": fonte,
                "nivel": codigo(v[i_item - 1], 10) if i_item >= 1 and i_item - 1 < len(v) else None,
                "item": codigo(celula(v, mapa, "Item"), 40),
                "codigo_gc": codigo(celula(v, mapa, "GC")),
                "descricao": desc,
                "descricao_normalizada": normalizar(desc),
                "unidade": texto(celula(v, mapa, "un"), 20),
                "quantidade": numero(celula(v, mapa, "Qtde")),
                "custo_unitario": numero(celula(v, mapa, "Custo unit insumo")),
                "custo_total": None,
                "material": numero(celula(v, mapa, "Material")),
                "mao_de_obra": numero(celula(v, mapa, "MDO")),
                "equipamento": numero(celula(v, mapa, "Equipamento")),
                "verbas": numero(celula(v, mapa, "Verbas em Geral")),
                "eletromecanica": numero(celula(v, mapa, "Eletromecânica")),
                "risco": numero(celula(v, mapa, "Risco")),
                "fd": numero(celula(v, mapa, "FD")),
                "margem": numero(celula(v, mapa, "Margem")),
                "venda_unitaria": numero(celula(v, mapa, "Venda unitária")),
                "venda_total": numero(celula(v, mapa, "Venda total")),
                "memorial_parametro": texto(param, 255),
                "memorial_unidade": None if unid_txt == "Unid" else unid_txt,
                "memorial_valor": valor_num,
                "memorial_texto": None if valor_txt == "Qtd." else valor_txt,
            }
        )
    return True


def extrair_custo_sienge(aba: str, linhas: list[Linha], ext: Extraido) -> bool:
    """Aba Custo Sienge: orçamento como foi lançado no Sienge (nível, código, quantidade, preço)."""
    achado = achar_cabecalho(linhas, ("Nível", "Descrição", "Quant. orçada", "Preço unitário"))
    if not achado:
        return False
    pos, mapa = achado
    i_nivel = mapa[normalizar("Nível")]
    i_item = i_nivel + 1  # coluna sem título ("Coluna1") com o código hierárquico
    for n, v in linhas[pos + 1 :]:
        desc = texto(celula(v, mapa, "Descrição"))
        if not desc:
            continue
        ext.registros["orcamento_planilha_item"].append(
            _base(aba, n)
            | {
                "_do_documento": True,
                "fonte": "custo_sienge",
                "nivel": codigo(v[i_nivel], 10) if i_nivel < len(v) else None,
                "item": codigo(v[i_item], 40) if i_item < len(v) else None,
                "codigo_gc": codigo(celula(v, mapa, "Cód. auxiliar referência")),
                "descricao": desc,
                "descricao_normalizada": normalizar(desc),
                "unidade": texto(celula(v, mapa, "Unidade"), 20),
                "quantidade": numero(celula(v, mapa, "Quant. orçada")),
                "custo_unitario": numero(celula(v, mapa, "Preço unitário")),
                "custo_total": numero(celula(v, mapa, "Preço total")),
            }
            | dict.fromkeys(
                (
                    "material",
                    "mao_de_obra",
                    "equipamento",
                    "verbas",
                    "eletromecanica",
                    "risco",
                    "fd",
                    "margem",
                    "venda_unitaria",
                    "venda_total",
                    "memorial_parametro",
                    "memorial_unidade",
                    "memorial_valor",
                    "memorial_texto",
                ),
            )  # fmt: skip
        )
    return True


# aba -> (fonte, cabeçalhos obrigatórios, coluna da obra, coluna do status ou None, classe ou None)
INDICADORES = {
    "quantitativos globais": (
        "quantitativos_globais", ("Nº OBRA", "OBRA"), "OBRA", "STATUS", None,
    ),
    "historico geral": ("historico_geral", ("OBRA", "STATUS"), "OBRA", "STATUS", "CLASSE CUSTO"),
    "historico concreto": (
        "historico_concreto", ("Nº e Nome da Obra", "Status"), "Nº e Nome da Obra", "Status", None,
    ),
    "historico margens": ("historico_margens", ("Obra", "Venda"), "Obra", None, None),
    "armazens graneleiros": ("armazens_graneleiros", ("Ano", "Obra"), "Obra", None, None),
}  # fmt: skip


def extrair_indicadores(aba: str, linhas: list[Linha], ext: Extraido) -> bool:
    fonte, obrigatorios, col_obra, col_status, col_classe = INDICADORES[normalizar(aba)]
    achado = achar_cabecalho(linhas, obrigatorios)
    if not achado:
        return False
    pos, mapa = achado
    originais = cabecalho_original(linhas, pos)
    # Grupos (ex.: ESTACAS, BLOCOS): linha de cima, célula mesclada só no início do bloco.
    grupos: dict[int, str] = {}
    if pos > 0:
        atual = None
        acima = linhas[pos - 1][1]
        for i in range(max(len(acima), len(linhas[pos][1]))):
            t = texto(acima[i], 120) if i < len(acima) else None
            atual = t or atual
            if atual:
                grupos[i] = atual
    i_obra = mapa[normalizar(col_obra)]
    vistos: Counter[str] = Counter()
    nomes = {}
    for i, nome in sorted(originais.items()):
        vistos[nome] += 1
        nomes[i] = nome if vistos[nome] == 1 else f"{nome} ({vistos[nome]})"
    for n, v in linhas[pos + 1 :]:
        ref_bruta = texto(v[i_obra], 255) if i_obra < len(v) else None
        if not ref_bruta:
            continue
        ref = referencia_obra(ref_bruta)
        if fonte == "armazens_graneleiros":
            ext.registros["armazem_graneleiro"].append(_armazem(aba, n, v, mapa, ref, ref_bruta))
        if col_status:
            ext.obra_com_status(
                ref,
                celula(v, mapa, col_status),
                celula(v, mapa, col_classe) if col_classe else None,
            )
        for i, nome in nomes.items():
            if i == i_obra or i >= len(v):
                continue
            bruto = v[i]
            valor = numero(bruto) if not isinstance(bruto, dt.date) else None
            valor_texto = None if valor is not None else texto(bruto)
            if valor is None and valor_texto is None:
                continue
            ext.registros["obra_indicador"].append(
                _base(aba, n)
                | {
                    "_obra": ref,
                    "obra_referencia": ref_bruta,
                    "fonte": fonte,
                    "coluna": i + 1,
                    "grupo": grupos.get(i),
                    "indicador": nome[:255],
                    "chave": chave(nome),
                    "valor": valor,
                    "valor_texto": valor_texto,
                }
            )
    return True


def _armazem(
    aba: str, n: int, v: tuple, mapa: dict[str, int], ref: tuple[str, str] | None, bruta: str
) -> Registro:
    """Identificação e medidas de filtro de um armazém, como estão na planilha."""
    return _base(aba, n) | {
        "_obra": ref,
        "obra_referencia": bruta,
        "ano": ano(celula(v, mapa, "Ano")),
        "parede": texto(celula(v, mapa, "Parede"), 40),
        "vao": numero(celula(v, mapa, "Vão")),
        "comprimento": numero(celula(v, mapa, "Comp")),
        "projeto": texto(celula(v, mapa, "Proj"), 80),
        "tipo": texto(celula(v, mapa, "Tipo"), 80),
        "produto": texto(celula(v, mapa, "Produto"), 120),
        "area": numero(celula(v, mapa, "Área")),
        "capacidade": numero(celula(v, mapa, "Capacidade")),
        "tipo_estaca": texto(celula(v, mapa, "Tipo de Estaca"), 80),
        "peso_aco_total": numero(celula(v, mapa, "Peso Aço TOTAL")),
        "taxa_aco_m2": numero(celula(v, mapa, "Tx Aço AZ / m²")),
    }


EXTRATORES: dict[str, Callable[[str, list[Linha], Extraido], bool]] = {
    "controle orcamentos": extrair_controle_propostas,
    "banco de dados gc": extrair_banco_gc,
    "dados gc": extrair_dados_gc,
    "relatorio r01": extrair_relatorio_cop,
    "orcamento": extrair_orcamento,
    "mc total": extrair_orcamento,
    "custo sienge": extrair_custo_sienge,
    **dict.fromkeys(INSUMOS, extrair_insumos),
    **dict.fromkeys(INDICADORES, extrair_indicadores),
}


def _bruta(valores: tuple) -> list:
    """Valores da linha como na planilha (JSON), sem as células vazias do fim."""
    lista = [_json(v) for v in valores]
    while lista and lista[-1] in (None, ""):
        lista.pop()
    return lista


def extrair(abas: dict[str, list[Linha]]) -> Extraido:
    ext = Extraido()
    for nome, linhas in abas.items():
        # Toda linha de toda aba fica guardada como está (planilha_linha), com a origem.
        for n, valores in linhas:
            bruta = _bruta(valores)
            if bruta:
                ext.registros["planilha_linha"].append(
                    _base(nome, n) | {"_do_documento": True, "valores": bruta}
                )
        extrator = EXTRATORES.get(normalizar(nome))
        if extrator and extrator(nome, linhas, ext):
            ext.abas_lidas.append(nome)
        else:
            ext.abas_ignoradas.append(nome)
    return ext


# --------------------------------------------------------------------------- gravação

MODELOS = {
    "orcamento_planilha_item": OrcamentoPlanilhaItem,
    "planilha_linha": PlanilhaLinha,
    "armazem_graneleiro": ArmazemGraneleiro,
    "controle_proposta": ControleProposta,
    "custo_centro_obra": CustoCentroObra,
    "centro_custo": CentroCusto,
    "centro_custo_descricao": CentroCustoDescricao,
    "quantitativo_servico": QuantitativoServico,
    "custo_insumo_referencia": CustoInsumoReferencia,
    "obra_indicador": ObraIndicador,
}
TEM_OBRA = {
    "orcamento_planilha_item",
    "planilha_linha",
    "armazem_graneleiro",
    "controle_proposta",
    "custo_centro_obra",
    "quantitativo_servico",
    "obra_indicador",
}


@dataclass
class Resumo:
    arquivos: int = 0
    documentos_novos: int = 0
    obras_criadas: list[str] = field(default_factory=list)
    gravados: Counter = field(default_factory=Counter)
    lidos: Counter = field(default_factory=Counter)
    sem_obra: Counter = field(default_factory=Counter)
    abas_ignoradas: dict[str, list[str]] = field(default_factory=dict)
    erros: list[str] = field(default_factory=list)


class Obras:
    """Resolve o número da obra (`728`) para o id, criando só quando há status informado."""

    def __init__(self, db: Session, empresa_id: uuid.UUID, resumo: Resumo):
        self.db, self.empresa_id, self.resumo = db, empresa_id, resumo
        self.cache: dict[str, int | None] = {}

    def achar(self, cod: str) -> int | None:
        if cod in self.cache:
            return self.cache[cod]
        obra_id = self.db.scalar(
            select(Obra.id)
            .where(
                Obra.empresa_id == self.empresa_id,
                or_(
                    Obra.codigo == cod,
                    Obra.codigo.is_(None) & Obra.nome.like(f"{cod} -%"),
                ),
            )
            .order_by(Obra.id)
            .limit(1)
        )
        self.cache[cod] = obra_id
        return obra_id

    def criar_se_faltar(self, cod: str, nome: str, status: str, classe: str | None) -> None:
        if self.achar(cod) is not None:
            return
        obra = Obra(
            empresa_id=self.empresa_id,
            codigo=cod[:30],
            nome=nome[:200],
            tipologia=classe or NAO_IDENTIFICADO,
            status=status,
        )
        self.db.add(obra)
        self.db.flush()
        self.cache[cod] = obra.id
        self.resumo.obras_criadas.append(nome)


def _documento(db: Session, empresa_id: uuid.UUID, caminho: Path, resumo: Resumo) -> Documento:
    sha = sha256_do_arquivo(caminho)
    doc = db.scalar(
        select(Documento).where(Documento.empresa_id == empresa_id, Documento.sha256 == sha)
    )
    if doc:
        return doc
    doc = Documento(
        empresa_id=empresa_id,
        obra_id=None,
        nome_arquivo=caminho.name[:255],
        caminho_relativo=caminho.name,
        extensao=caminho.suffix.lower().lstrip(".")[:10],
        tamanho_bytes=caminho.stat().st_size,
        disciplina="Gestão",
        s3_key=f"local/{empresa_id}/gestao/{sha}{caminho.suffix.lower()}",
        sha256=sha,
        status=StatusDocumento.CONCLUIDO,
    )
    db.add(doc)
    db.flush()
    resumo.documentos_novos += 1
    return doc


def gravar(
    db: Session, empresa_id: uuid.UUID, doc: Documento, ext: Extraido, obras: Obras, resumo: Resumo
) -> None:
    for cod, (nome, status, classe) in ext.obras_com_status.items():
        obras.criar_se_faltar(cod, nome, status, classe)
    if ext.obra_do_documento and doc.obra_id is None:
        doc.obra_id = obras.achar(ext.obra_do_documento)

    for tabela, registros in ext.registros.items():
        modelo = MODELOS[tabela]
        linhas = []
        for reg in registros:
            reg = dict(reg)
            ref = reg.pop("_obra", None)
            if reg.pop("_do_documento", False):  # linha de um arquivo de obra (COP)
                ref = (ext.obra_do_documento, None) if ext.obra_do_documento else None
            if tabela in TEM_OBRA:
                reg["obra_id"] = obras.achar(ref[0]) if ref else None
                if reg["obra_id"] is None:
                    resumo.sem_obra[tabela] += 1
            linhas.append(reg | {"empresa_id": empresa_id, "documento_id": doc.id})
        resumo.lidos[tabela] += len(linhas)
        conflito = (
            ["empresa_id", "codigo"]
            if tabela == "centro_custo"
            else ["documento_id", "aba", "linha", "coluna"]
            if tabela == "obra_indicador"
            else ["documento_id", "aba", "linha"]
        )
        for i in range(0, len(linhas), LOTE):
            novos = db.scalars(
                pg_insert(modelo)
                .values(linhas[i : i + LOTE])
                .on_conflict_do_nothing(index_elements=conflito)
                .returning(modelo.id)
            ).all()
            resumo.gravados[tabela] += len(novos)


def importar(pasta: Path, empresa_id: str, ensaio: bool) -> Resumo:
    resumo = Resumo()
    arquivos = sorted(
        p for p in pasta.rglob("*") if p.suffix.lower() in EXTENSOES and not p.name.startswith("~$")
    )
    resumo.arquivos = len(arquivos)
    with Session(create_engine(get_settings().migration_url), autoflush=False) as db:
        empresa = db.get(Empresa, uuid.UUID(empresa_id))
        if not empresa:
            sys.exit(f"Empresa {empresa_id} não existe.")
        fixar_contexto(db, empresa_id=empresa.id)
        obras = Obras(db, empresa.id, resumo)
        # Arquivos com obras e status primeiro, para os demais acharem a obra criada.
        lidos = []
        for caminho in arquivos:
            try:
                lidos.append((caminho, extrair(ler_abas(caminho))))
            except Exception as exc:  # noqa: BLE001  arquivo corrompido não para o lote
                resumo.erros.append(f"{caminho.name}: {type(exc).__name__}")
        lidos.sort(key=lambda par: not par[1].obras_com_status)
        for caminho, ext in lidos:
            doc = _documento(db, empresa.id, caminho, resumo)
            gravar(db, empresa.id, doc, ext, obras, resumo)
            resumo.abas_ignoradas[caminho.name] = ext.abas_ignoradas
        if ensaio:
            db.rollback()
        else:
            db.commit()
    return resumo


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    p.add_argument("pasta", type=Path, help="pasta com as planilhas")
    p.add_argument("--empresa-id", required=True, help="uuid da empresa dona dos dados")
    p.add_argument("--ensaio", action="store_true", help="lê e grava numa transação desfeita")
    args = p.parse_args(argv)
    # Área de impressão, segmentação e validação de dados: irrelevantes para a leitura.
    warnings.filterwarnings("ignore", category=UserWarning, module="openpyxl")
    if not args.pasta.is_dir():
        sys.exit(f"Pasta não encontrada: {args.pasta}")

    r = importar(args.pasta.resolve(), args.empresa_id, args.ensaio)
    prefixo = "ENSAIO (nada gravado): " if args.ensaio else ""
    print(
        f"{prefixo}arquivos: {r.arquivos} | documentos novos: {r.documentos_novos} | "
        f"obras criadas: {len(r.obras_criadas)}"
    )
    for tabela in MODELOS:
        if r.lidos[tabela]:
            sem = f" | sem obra: {r.sem_obra[tabela]}" if tabela in TEM_OBRA else ""
            print(f"  {tabela}: lidos {r.lidos[tabela]} | novos {r.gravados[tabela]}{sem}")
    for arquivo, abas in r.abas_ignoradas.items():
        if abas:
            print(f"  só na forma bruta (planilha_linha) em {arquivo}: {', '.join(abas)}")
    for erro in r.erros:
        print(f"  erro: {erro}")


if __name__ == "__main__":
    main()
