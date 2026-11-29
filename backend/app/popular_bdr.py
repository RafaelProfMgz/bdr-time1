"""Monta a empresa BDR a partir da pasta de uma obra real (seed local, nada sai da máquina).

Uso (Postgres no ar e migrações aplicadas):

    uv run python -m app.popular_bdr "/caminho/723 - Nome da obra" --cliente "Nome do cliente" \\
        --email voce@exemplo.com --remover-ficticios

O que faz, em ordem
1. Garante a empresa (`--empresa`, padrão "BDR").
2. `--remover-ficticios`: apaga dessa empresa o que o `popular_ficticio` gravou nela (obras
   `[Demo]`, clientes, insumos, orçamentos `ORC-DEMO-*`...). Acha esses dados pelo carimbo de
   criação das obras `[Demo]`; dados reais não são tocados.
3. Importa a pasta com o `importar_obra` (documentos e itens de planilha). Se a obra já tem
   documentos, pula; `--reimportar` força (idempotente, só demora: lê os arquivos de novo).
4. Lê as propostas comerciais (arquivos `PTC*.docx` e `PTC*.pdf`) e grava:
   - `proposta_obra`: número, revisão, fase, local, objeto, resumo e validade;
   - `campo_extraido`: tipologia, cidade, UF, capacidade, diâmetro do silo, área da casa de
     máquinas, vazão de secador e pré-limpeza e tipo de fundação, cada um com o trecho de origem.
5. Completa a obra: número interno (do nome da pasta), cliente (`--cliente`), tipologia, cidade e
   UF. Só preenche o que está vazio e o que foi lido; o que não aparece fica nulo.
6. Lê o conteúdo dos demais documentos com o `extrair_textos` (PDF, DOCX, DOC, TXT, CSV, XLS,
   DXF, HTML; DWG só metadados): texto por página, itens das tabelas e campos técnicos.
   `--sem-textos` pula; `--refazer-textos` lê de novo o que já foi lido.
7. `--email`: dá acesso de administrador a esses usuários (precisam ter entrado no Traço uma vez).

Regras
- Tudo que é extraído nasce `pendente`. `--aprovar-revisao` registra a revisão em nome do
  primeiro `--email` para os campos, as propostas e os itens das planilhas indicadas em
  `--planilha`. Use só quando essa pessoa de fato conferiu os dados.
- Nenhum dado da obra fica no código: tudo é lido da pasta informada.
"""

import argparse
import re
import sys
import unicodedata
import zipfile
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path

from sqlalchemy import create_engine, delete, func, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.db.base import Base
from app.db.tenant import fixar_contexto
from app.importar_obra import NAO_IDENTIFICADO, importar, obter_empresa
from app.models import (
    CampoExtraido,
    Cliente,
    Documento,
    Empresa,
    ItemPlanilha,
    Obra,
    Orcamento,
    PropostaObra,
    Usuario,
)
from app.models.planilha import StatusRevisao
from app.popular_ficticio import PREFIXO_OBRA, dar_acesso

TEXTO_MAX = 2000
SACA_KG = Decimal(60)  # saca de grãos padrão (60 kg), para expressar a capacidade em toneladas
# Tabelas de acesso e de log nunca entram na limpeza dos dados fictícios.
FORA_DA_LIMPEZA = {"empresa", "usuario", "membro", "grupo", "log_acesso", "log_auditoria"}
CONECTIVOS = {"de", "do", "da", "dos", "das", "e"}


# --- leitura das propostas -------------------------------------------------------------------


@dataclass
class Campo:
    campo: str
    valor: str
    unidade: str | None
    trecho: str
    pagina: int | None = None


@dataclass
class Proposta:
    arquivo: Path
    numero: str | None = None
    revisao: str | None = None
    fase: str | None = None
    titulo: str | None = None
    local: str | None = None
    cidade: str | None = None
    uf: str | None = None
    objeto: str | None = None
    resumo: str | None = None
    validade: date | None = None
    campos: list[Campo] = field(default_factory=list)


def texto_docx(caminho: Path) -> list[tuple[int | None, str]]:
    """Parágrafos do .docx (sem página: o Word não guarda a paginação no arquivo)."""
    xml = zipfile.ZipFile(caminho).read("word/document.xml").decode("utf-8", "ignore")
    paragrafos = (re.sub(r"<[^>]+>", "", p) for p in re.findall(r"<w:p[ >].*?</w:p>", xml, re.S))
    return [(None, _limpar(p)) for p in paragrafos if p.strip()]


def texto_pdf(caminho: Path) -> list[tuple[int | None, str]]:
    import pdfplumber

    linhas = []
    with pdfplumber.open(caminho) as pdf:
        for n, pagina in enumerate(pdf.pages, start=1):
            texto = pagina.extract_text() or ""
            linhas.extend((n, _limpar(linha)) for linha in texto.splitlines())
    return [(n, linha) for n, linha in linhas if linha]


def _limpar(texto: str) -> str:
    texto = re.sub(r"&amp;", "&", texto)
    return re.sub(r"\s+", " ", texto).strip()


def numero_br(texto: str) -> Decimal | None:
    """`53.275` -> 53275, `18,42` -> 18.42, `1.234,5` -> 1234.5."""
    limpo = texto.strip().replace(".", "").replace(",", ".")
    try:
        valor = Decimal(limpo)
    except InvalidOperation:
        return None
    return valor if valor.is_finite() and valor > 0 else None


def nome_proprio(texto: str) -> str:
    """`SÃO joão` -> `São João`; conectivos ficam minúsculos (`Vila Nova do Sul`)."""
    palavras = texto.strip().split()
    return " ".join(
        p.lower() if i and p.lower() in CONECTIVOS else p[:1].upper() + p[1:].lower()
        for i, p in enumerate(palavras)
    )


def _sem_acento(texto: str) -> str:
    return unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode().lower()


def _cortar(texto: str | None, limite: int = TEXTO_MAX) -> str | None:
    return texto[:limite].strip() if texto else None


def ler_proposta(caminho: Path) -> Proposta:
    """Lê uma proposta comercial (PTC) e devolve os campos achados, cada um com o trecho."""
    linhas = texto_docx(caminho) if caminho.suffix.lower() == ".docx" else texto_pdf(caminho)
    return extrair_proposta(caminho, linhas)


def extrair_proposta(caminho: Path, linhas: list[tuple[int | None, str]]) -> Proposta:
    p = Proposta(arquivo=caminho)
    nome = caminho.stem
    if m := re.search(r"PTC\s+(\d{2}_\d{2,4})_R(\d{1,3})", nome, re.I):
        p.numero, p.revisao = m.group(1), f"R{int(m.group(2)):02d}"
    if m := re.search(r"\bFase\s+([A-Z0-9])\b", nome, re.I):
        p.fase = f"Fase {m.group(1).upper()}"
    p.titulo = _cortar(re.sub(r"\s+", " ", nome), 255)

    corrido = " ".join(t for _, t in linhas)

    def pagina_de(achado: str) -> int | None:
        chave = achado.strip()[:25]
        return next((n for n, t in linhas if chave and chave in t), None)

    if m := re.search(r"Local da Obra:\s*(.+?)\s*(?=Objeto:|$)", corrido):
        p.local = _cortar(m.group(1), 255)
        if lm := re.search(r"[–-]\s*([^–\-]+?)\s*-\s*([A-Z]{2})\s*$", p.local):
            p.cidade, p.uf = nome_proprio(lm.group(1)), lm.group(2).upper()
            trecho = f"Local da Obra: {p.local}"
            p.campos.append(Campo("cidade", p.cidade, None, trecho, pagina_de("Local da Obra")))
            p.campos.append(Campo("uf", p.uf, None, trecho, pagina_de("Local da Obra")))
    if m := re.search(r"Objeto:\s*(.+?)\s*(?=Resumo:|Matriz de responsabilidades|$)", corrido):
        p.objeto = _cortar(m.group(1))
    if m := re.search(r"Resumo:\s*(.+?)\s*(?=Matriz de responsabilidades|ITEM DESCRI|$)", corrido):
        p.resumo = _cortar(m.group(1))
    if m := re.search(r"Validade da Proposta:?\s*(\d{2})/(\d{2})/(\d{4})", corrido):
        try:
            p.validade = date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
        except ValueError:
            p.validade = None

    escopo = _sem_acento(f"{p.objeto or ''} {p.resumo or ''}")
    if re.search(r"unidade de (recebimento|beneficiamento|armazenagem)", escopo):
        trecho = f"Objeto: {p.objeto}" if p.objeto else f"Resumo: {p.resumo}"
        p.campos.append(
            Campo(
                "tipologia",
                "Unidade de beneficiamento de grãos",
                None,
                _cortar(trecho) or "",
                pagina_de("Objeto:"),
            )
        )

    p.campos.extend(campos_tecnicos(linhas))
    return p


PADROES_TECNICOS: list[tuple[str, str, str]] = [
    ("capacidade_sacas", r"capacidade de\s*([\d.]+(?:,\d+)?)\s*sacas", "sc"),
    (
        "diametro_silo",
        r"silo(?:[^.;]|\.(?=\d)){0,60}?di[aâ]metro\s*Ø?\s*=?\s*([\d.]+,\d+|\d+)\s*m\b",
        "m",
    ),
    ("area_casa_maquinas", r"Casa de M[aá]quinas\s*([\d.]+,\d+|\d+)\s*m²\s*em planta", "m²"),
    ("vazao_secador", r"Secador\s*(?:-\s*|de\s+)?(\d+(?:,\d+)?)\s*t(?:on)?/h", "t/h"),
    ("vazao_pre_limpeza", r"Pr[eé]-?\s?limpeza\s*(?:de\s*)?(\d+(?:,\d+)?)\s*t(?:on)?/h", "t/h"),
]


def campos_tecnicos(linhas: list[tuple[int | None, str]]) -> list[Campo]:
    """Capacidade, diâmetro do silo, área, vazões e fundação achados no texto, com o trecho.

    Pega a primeira ocorrência de cada campo. O que não aparece não vira campo.
    """
    corrido = " ".join(t for _, t in linhas)
    campos: list[Campo] = []

    def pagina_de(achado: str) -> int | None:
        chave = achado.strip()[:25]
        return next((n for n, t in linhas if chave and chave in t), None)

    for campo, padrao, unidade in PADROES_TECNICOS:
        m = re.search(padrao, corrido, re.I)
        if not m or (valor := numero_br(m.group(1))) is None:
            continue
        trecho, pagina = _trecho(corrido, m), pagina_de(m.group(0))
        campos.append(Campo(campo, _decimal_texto(valor), unidade, trecho, pagina))
        if campo == "capacidade_sacas":
            toneladas = valor * SACA_KG / 1000
            campos.append(
                Campo(
                    "capacidade",
                    _decimal_texto(toneladas),
                    "t",
                    f"{trecho} (convertido: saca de 60 kg)",
                    pagina,
                )
            )

    if m := re.search(r"estacas?\s+(?:do\s+tipo\s+)?h[eé]lice\s+cont[ií]nua", corrido, re.I):
        trecho, pagina = _trecho(corrido, m), pagina_de(m.group(0))
        campos.append(Campo("fundacao", "Estaca hélice contínua", None, trecho, pagina))
    return campos


def _trecho(texto: str, m: re.Match, margem: int = 80) -> str:
    inicio = max(0, m.start() - margem)
    fim = min(len(texto), m.end() + margem)
    return ("…" if inicio else "") + texto[inicio:fim].strip() + ("…" if fim < len(texto) else "")


def _decimal_texto(valor: Decimal) -> str:
    return format(valor.normalize(), "f")


def codigo_da_pasta(nome: str) -> str | None:
    """`723 - UN Armazenagem ...` -> `723`."""
    m = re.match(r"\s*(\d{2,6})\s*-", nome)
    return m.group(1) if m else None


def _ordem_revisao(p: Proposta) -> int:
    return int(p.revisao[1:]) if p.revisao else -1


# --- banco -----------------------------------------------------------------------------------


def remover_ficticios(db: Session, empresa: Empresa) -> int:
    """Apaga da empresa as linhas gravadas pelo `popular_ficticio` (mesmo carimbo de criação)."""
    carimbos = list(
        db.scalars(
            select(Obra.criado_em)
            .distinct()
            .where(Obra.empresa_id == empresa.id, Obra.nome.like(f"{PREFIXO_OBRA}%"))
        )
    )
    if not carimbos:
        return 0
    total = 0
    for tabela in reversed(Base.metadata.sorted_tables):
        colunas = tabela.c
        if tabela.name in FORA_DA_LIMPEZA or not {"empresa_id", "criado_em"} <= set(colunas.keys()):
            continue
        r = db.execute(
            delete(tabela).where(colunas.empresa_id == empresa.id, colunas.criado_em.in_(carimbos))
        )
        total += r.rowcount or 0
    # Sobras com marca explícita (caso alguma tenha outro carimbo).
    db.execute(
        delete(Orcamento).where(
            Orcamento.empresa_id == empresa.id, Orcamento.codigo.like("ORC-DEMO-%")
        )
    )
    db.commit()
    return total


def obter_cliente(db: Session, empresa: Empresa, nome: str) -> Cliente:
    cliente = db.scalar(
        select(Cliente).where(Cliente.empresa_id == empresa.id, Cliente.nome == nome)
    )
    if not cliente:
        cliente = Cliente(empresa_id=empresa.id, nome=nome)
        db.add(cliente)
        db.flush()
    return cliente


def gravar_propostas(
    db: Session, obra: Obra, pasta: Path, propostas: list[Proposta]
) -> tuple[int, int]:
    """Grava `proposta_obra` e `campo_extraido`. Não sobrescreve o que já foi revisado."""
    n_propostas = n_campos = 0
    for p in propostas:
        relativo = p.arquivo.relative_to(pasta).as_posix()
        documento = db.scalar(
            select(Documento).where(
                Documento.obra_id == obra.id, Documento.caminho_relativo == relativo
            )
        )
        if documento is None:  # arquivo duplicado por conteúdo: usa o documento já catalogado
            continue
        dados = {
            "numero": p.numero,
            "revisao": p.revisao,
            "fase": p.fase,
            "titulo": p.titulo,
            "local": p.local,
            "objeto": p.objeto,
            "resumo": p.resumo,
            "validade": p.validade,
        }
        existente = db.scalar(select(PropostaObra).where(PropostaObra.documento_id == documento.id))
        if existente is None:
            db.add(
                PropostaObra(
                    empresa_id=obra.empresa_id, obra_id=obra.id, documento_id=documento.id, **dados
                )
            )
            n_propostas += 1
        elif existente.status == StatusRevisao.PENDENTE.value:
            for chave, valor in dados.items():
                setattr(existente, chave, valor)

        revisados = set(
            db.scalars(
                select(CampoExtraido.campo).where(
                    CampoExtraido.documento_id == documento.id,
                    CampoExtraido.status != StatusRevisao.PENDENTE.value,
                )
            )
        )
        db.execute(
            delete(CampoExtraido).where(
                CampoExtraido.documento_id == documento.id,
                CampoExtraido.status == StatusRevisao.PENDENTE.value,
            )
        )
        for c in p.campos:
            if c.campo in revisados:
                continue
            db.add(
                CampoExtraido(
                    empresa_id=obra.empresa_id,
                    obra_id=obra.id,
                    documento_id=documento.id,
                    campo=c.campo,
                    valor=c.valor,
                    unidade=c.unidade,
                    pagina=c.pagina,
                    trecho=_cortar(c.trecho),
                )
            )
            n_campos += 1
    db.flush()
    return n_propostas, n_campos


def completar_obra(
    obra: Obra, pasta: Path, propostas: list[Proposta], cliente: Cliente | None
) -> list[str]:
    """Preenche só o que está vazio. Cidade/UF/tipologia vêm da revisão mais recente que as cita."""
    mudou = []
    if obra.codigo is None and (codigo := codigo_da_pasta(pasta.name)):
        obra.codigo = codigo
        mudou.append(f"código {codigo}")
    if cliente is not None and obra.cliente_id is None:
        obra.cliente_id = cliente.id
        mudou.append("cliente")
    recentes = sorted(propostas, key=_ordem_revisao, reverse=True)
    local = next((p for p in recentes if p.cidade and p.uf), None)
    if local and obra.cidade is None and obra.uf is None:
        obra.cidade, obra.uf = local.cidade, local.uf
        mudou.append(f"local {local.cidade}/{local.uf} ({local.arquivo.name})")
    tipologia = next((c.valor for p in recentes for c in p.campos if c.campo == "tipologia"), None)
    if tipologia and obra.tipologia == NAO_IDENTIFICADO:
        obra.tipologia = tipologia
        mudou.append(f"tipologia {tipologia}")
    return mudou


def conflitos(propostas: list[Proposta]) -> list[str]:
    """Campos com valores diferentes entre propostas, para a revisão humana decidir."""
    valores: dict[str, dict[str, list[str]]] = {}
    for p in propostas:
        for c in p.campos:
            valores.setdefault(c.campo, {}).setdefault(c.valor, []).append(p.arquivo.name)
    return [
        f"{campo}: " + " | ".join(f"{v} ({', '.join(sorted(set(a)))})" for v, a in vs.items())
        for campo, vs in valores.items()
        if len(vs) > 1
    ]


def aprovar(db: Session, obra: Obra, revisor: Usuario, planilhas: list[str]) -> dict[str, int]:
    agora = datetime.now(UTC)
    marca = {
        "status": StatusRevisao.APROVADO.value,
        "revisado_por": revisor.id,
        "revisado_em": agora,
    }
    pendente = StatusRevisao.PENDENTE.value
    r = {
        "campos": db.execute(
            update(CampoExtraido)
            .where(CampoExtraido.obra_id == obra.id, CampoExtraido.status == pendente)
            .values(**marca)
        ).rowcount
        or 0,
        "propostas": db.execute(
            update(PropostaObra)
            .where(PropostaObra.obra_id == obra.id, PropostaObra.status == pendente)
            .values(**marca)
        ).rowcount
        or 0,
        "itens": 0,
    }
    if r["campos"]:
        obra.atualizado_em = agora  # medidas revisadas mudaram: reindexa a obra no Meilisearch
    for trecho in planilhas:
        docs = select(Documento.id).where(
            Documento.obra_id == obra.id, Documento.nome_arquivo.ilike(f"%{trecho}%")
        )
        r["itens"] += (
            db.execute(
                update(ItemPlanilha)
                .where(ItemPlanilha.documento_id.in_(docs), ItemPlanilha.status == pendente)
                .values(**marca)
            ).rowcount
            or 0
        )
    db.commit()
    return r


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    p.add_argument("pasta", type=Path, help="pasta raiz da obra")
    p.add_argument("--empresa", default="BDR", help="nome da empresa (usa ou cria); padrão: BDR")
    p.add_argument("--nome-obra", help="padrão: nome da pasta")
    p.add_argument("--cliente", help="nome do cliente da obra (cria se não existir)")
    p.add_argument("--email", action="append", default=[], help="dá acesso de admin (repetível)")
    p.add_argument(
        "--remover-ficticios",
        action="store_true",
        help="apaga da empresa os dados gravados pelo popular_ficticio",
    )
    p.add_argument("--reimportar", action="store_true", help="lê os arquivos mesmo já importados")
    p.add_argument("--sem-textos", action="store_true", help="não lê o conteúdo dos documentos")
    p.add_argument("--refazer-textos", action="store_true", help="lê de novo os documentos")
    p.add_argument(
        "--aprovar-revisao",
        action="store_true",
        help="registra a revisão em nome do 1º --email (só se ele conferiu)",
    )
    p.add_argument(
        "--planilha",
        action="append",
        default=[],
        help="com --aprovar-revisao: aprova itens das planilhas com isto no nome",
    )
    args = p.parse_args(argv)

    pasta: Path = args.pasta.resolve()
    if not pasta.is_dir():
        sys.exit(f"Pasta não encontrada: {pasta}")
    if args.aprovar_revisao and not args.email:
        sys.exit("--aprovar-revisao precisa de --email: a revisão fica em nome de alguém.")
    nome_obra = args.nome_obra or pasta.name
    setup_logging(get_settings().log_level)

    db = Session(create_engine(get_settings().migration_url), autoflush=False)
    empresa = obter_empresa(db, None, args.empresa)
    fixar_contexto(db, empresa_id=empresa.id)
    print(f"empresa: {empresa.nome} ({empresa.id})")

    if args.remover_ficticios:
        print(f"fictícios removidos: {remover_ficticios(db, empresa)} linhas")
        fixar_contexto(db, empresa_id=empresa.id)

    obra = db.scalar(select(Obra).where(Obra.empresa_id == empresa.id, Obra.nome == nome_obra))
    tem_docs = obra is not None and db.scalar(
        select(func.count()).select_from(Documento).where(Documento.obra_id == obra.id)
    )
    if args.reimportar or not tem_docs:
        db.close()
        r = importar(
            pasta,
            empresa_id=str(empresa.id),
            criar_empresa=None,
            nome_obra=nome_obra,
            dry_run=False,
        )
        print(f"importação: {r.documentos_novos} docs novos, {r.itens} itens, {len(r.erros)} erros")
        db = Session(create_engine(get_settings().migration_url), autoflush=False)
        fixar_contexto(db, empresa_id=empresa.id)
        obra = db.scalar(select(Obra).where(Obra.empresa_id == empresa.id, Obra.nome == nome_obra))
    else:
        print("importação: obra já tem documentos, pulando (use --reimportar para ler de novo)")
    assert obra is not None  # noqa: S101

    arquivos = sorted(
        a for a in pasta.rglob("PTC*") if a.is_file() and a.suffix.lower() in {".docx", ".pdf"}
    )
    propostas = []
    for arquivo in arquivos:
        try:
            propostas.append(ler_proposta(arquivo))
        except Exception as exc:  # noqa: BLE001  arquivo corrompido não para o seed
            print(f"  aviso: {arquivo.name}: {type(exc).__name__}")
    n_prop, n_campos = gravar_propostas(db, obra, pasta, propostas)
    cliente = obter_cliente(db, empresa, args.cliente) if args.cliente else None
    mudou = completar_obra(obra, pasta, propostas, cliente)
    db.commit()
    print(f"propostas lidas: {len(propostas)} | novas: {n_prop} | campos extraídos: {n_campos}")
    print("obra: " + (", ".join(mudou) if mudou else "nada a completar"))
    for c in conflitos(propostas):
        print(f"  conflito para revisar: {c}")

    if not args.sem_textos:
        from app.extrair_textos import extrair, imprimir

        ptc = {a.relative_to(pasta).as_posix() for a in arquivos}
        imprimir(extrair(db, obra, pasta, refazer=args.refazer_textos, ignorar=ptc))
        fixar_contexto(db, empresa_id=empresa.id)

    revisor = None
    for email in args.email:
        usuario = db.scalar(select(Usuario).where(Usuario.email == email.lower()))
        if not usuario:
            print(f"  aviso: {email} ainda não entrou no Traço; acesso não concedido")
            continue
        revisor = revisor or usuario
        novo = dar_acesso(db, empresa, usuario)
        print(f"acesso admin: {email} ({'novo' if novo else 'já tinha'})")
    db.commit()

    if args.aprovar_revisao:
        if revisor is None:
            sys.exit("Nenhum --email válido para registrar a revisão.")
        fixar_contexto(db, empresa_id=empresa.id)
        r = aprovar(db, obra, revisor, args.planilha)
        print(f"revisão registrada por {revisor.email}: {r}")
    db.close()


if __name__ == "__main__":
    main()
