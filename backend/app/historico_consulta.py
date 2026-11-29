"""Leva o histórico das planilhas de gestão para a base consultável (IA, Meilisearch, sklearn)
e aprova em lote, com registro de quem aprovou.

Uso (depois de `app.importar_planilhas_gestao`):

    uv run python -m app.historico_consulta promover --empresa-id <uuid>
    uv run python -m app.historico_consulta aprovar --empresa-id <uuid> --email <conta> \\
        --aba "Armazéns Graneleiros" [--arquivo "PO_....xlsb"] [--ensaio]

promover (tudo nasce `pendente`; rodar de novo não duplica)
- Campos de projeto da obra (`campo_extraido`), que o ranking de semelhança (sklearn) usa:
  - largura e comprimento: Vão e Comp dos armazéns, só quando, em todos os armazéns da obra,
    Vão × Comp confere com a Área da mesma linha (até 1%), o que confirma metros;
  - fundação: Tipo de Estaca;
  - capacidade: CAPACIDADE TONELADAS do Histórico Geral (o ranking compara em toneladas);
  - area_total: ÁREA CONSTRUÍDA do Histórico Geral (vai para `obra.area_m2` na aprovação, se
    estiver vazia).
  Obra com valores diferentes entre armazéns não recebe o campo: não escolhemos um por ela.
  Valor zero ou negativo não vira medida de projeto.
- Itens de planilha (`item_planilha`): linhas de serviço (com quantidade orçada) do controle de
  quantitativos (COP),
  que alimentam o quadro de materiais, o montador, o Meilisearch e a busca da IA.

aprovar
- Marca `aprovado` (com revisado_por e revisado_em) o que está `pendente` nos documentos de
  gestão, filtrando por aba e, opcionalmente, por arquivo. Só documentos da disciplina "Gestão"
  (criados pelo importador de planilhas de gestão) são afetados.
- Quem aprova é a pessoa do `--email`, que precisa ser membro da empresa e ter conferido os dados.
"""

import argparse
import sys
import uuid
from collections import defaultdict
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import create_engine, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.tenant import fixar_contexto
from app.importar_obra import normalizar
from app.models import (
    ArmazemGraneleiro,
    CampoExtraido,
    CentroCusto,
    CentroCustoDescricao,
    ControleProposta,
    CustoCentroObra,
    CustoInsumoReferencia,
    Documento,
    ItemPlanilha,
    Membro,
    Obra,
    ObraIndicador,
    OrcamentoPlanilhaItem,
    QuantitativoServico,
    Usuario,
)

DISCIPLINA_GESTAO = "Gestão"
ABA_ARMAZENS = "Armazéns Graneleiros"
TOLERANCIA_GEOMETRIA = Decimal("0.01")
LOTE = 1000

# Tabelas com origem (documento, aba) que a aprovação percorre.
COM_ABA = (
    ArmazemGraneleiro,
    CentroCusto,
    CentroCustoDescricao,
    ControleProposta,
    CustoCentroObra,
    CustoInsumoReferencia,
    ObraIndicador,
    OrcamentoPlanilhaItem,
    QuantitativoServico,
    ItemPlanilha,
)


def _docs_gestao(db: Session, empresa_id: uuid.UUID, arquivo: str | None = None):
    stmt = select(Documento.id).where(
        Documento.empresa_id == empresa_id, Documento.disciplina == DISCIPLINA_GESTAO
    )
    if arquivo:
        stmt = stmt.where(Documento.nome_arquivo == arquivo)
    return stmt


def _fmt(valor: Decimal) -> str:
    """Decimal sem zeros à direita: 56.0000 -> '56'."""
    texto = format(valor.normalize(), "f")
    return texto


def geometria_confere(vao: Decimal | None, comp: Decimal | None, area: Decimal | None) -> bool:
    """Vão × Comp bate com a Área da mesma linha (até 1%): as três medidas são coerentes."""
    if not vao or not comp or not area or vao <= 0 or comp <= 0 or area <= 0:
        return False
    return abs(vao * comp - area) <= area * TOLERANCIA_GEOMETRIA


def _campos_de_armazens(db: Session, empresa_id: uuid.UUID) -> list[dict]:
    """largura, comprimento e fundação por obra, só quando todos os armazéns concordam."""
    por_obra: dict[int, dict[str, set]] = defaultdict(lambda: defaultdict(set))
    origem: dict[tuple[int, str], ArmazemGraneleiro] = {}
    armazens = db.scalars(
        select(ArmazemGraneleiro)
        .where(ArmazemGraneleiro.empresa_id == empresa_id, ArmazemGraneleiro.obra_id.is_not(None))
        .order_by(ArmazemGraneleiro.linha)
    ).all()
    incoerentes = {
        a.obra_id for a in armazens if not geometria_confere(a.vao, a.comprimento, a.area)
    }
    for a in armazens:
        valores = {"fundacao": a.tipo_estaca}
        if a.obra_id not in incoerentes:  # medidas só se todos os armazéns da obra conferem
            valores |= {"largura": a.vao, "comprimento": a.comprimento}
        for campo, valor in valores.items():
            if valor is None:
                continue
            chave = normalizar(valor) if isinstance(valor, str) else valor.normalize()
            por_obra[a.obra_id][campo].add(chave)
            origem.setdefault((a.obra_id, campo), a)

    rotulo = {"largura": "Vão", "comprimento": "Comp", "fundacao": "Tipo de Estaca"}
    linhas = []
    for obra_id, campos in por_obra.items():
        for campo, distintos in campos.items():
            if len(distintos) != 1:
                continue  # armazéns diferentes: não escolhemos um valor pela obra
            a = origem[(obra_id, campo)]
            bruto = {"largura": a.vao, "comprimento": a.comprimento, "fundacao": a.tipo_estaca}[
                campo
            ]
            valor = bruto if isinstance(bruto, str) else _fmt(bruto)
            trecho = f"{a.aba}, linha {a.linha}: {rotulo[campo]} = {valor}"
            if campo != "fundacao":
                trecho += f" (Vão × Comp = Área {_fmt(a.area)} na mesma linha)"
            linhas.append(
                {
                    "obra_id": obra_id,
                    "documento_id": a.documento_id,
                    "campo": campo,
                    "valor": valor,
                    "unidade": "m" if campo != "fundacao" else None,
                    "trecho": trecho,
                }
            )
    return linhas


def _campos_de_historico(db: Session, empresa_id: uuid.UUID) -> list[dict]:
    """capacidade (t) e área construída da obra, do Histórico Geral; só valores positivos."""
    alvo = {"capacidade_toneladas": ("capacidade", "t"), "area_construida": ("area_total", "m²")}
    linhas = []
    for i in db.scalars(
        select(ObraIndicador)
        .where(
            ObraIndicador.empresa_id == empresa_id,
            ObraIndicador.fonte == "historico_geral",
            ObraIndicador.chave.in_(alvo),
            ObraIndicador.obra_id.is_not(None),
            ObraIndicador.valor > 0,
        )
        .order_by(ObraIndicador.linha)
    ):
        campo, unidade = alvo[i.chave]
        linhas.append(
            {
                "obra_id": i.obra_id,
                "documento_id": i.documento_id,
                "campo": campo,
                "valor": _fmt(i.valor),
                "unidade": unidade,
                "trecho": f"{i.aba}, linha {i.linha}, coluna {i.coluna}: {i.indicador} = "
                f"{_fmt(i.valor)}",
            }
        )
    return linhas


def promover(db: Session, empresa_id: uuid.UUID) -> dict[str, int]:
    contagem: dict[str, int] = {}

    # Campos de projeto (sklearn): não duplica o mesmo campo/trecho da mesma obra.
    novos = 0
    for c in _campos_de_armazens(db, empresa_id) + _campos_de_historico(db, empresa_id):
        existe = db.scalar(
            select(CampoExtraido.id).where(
                CampoExtraido.empresa_id == empresa_id,
                CampoExtraido.obra_id == c["obra_id"],
                CampoExtraido.campo == c["campo"],
                CampoExtraido.trecho == c["trecho"],
            )
        )
        if existe is None:
            db.add(CampoExtraido(empresa_id=empresa_id, **c))
            novos += 1
    contagem["campo_extraido"] = novos

    # Serviços do COP (nível 4) como itens de planilha (materiais, montador, Meili, IA).
    q = QuantitativoServico
    fontes = db.scalars(
        select(q).where(
            q.empresa_id == empresa_id,
            q.obra_id.is_not(None),
            # Linha de serviço: a que tem quantidade orçada. Títulos de etapa não têm. (O COP
            # 728 marca isso como Nível 4; o 729 não tem a coluna Nível e usa um código a mais.)
            q.quantidade_orcada.is_not(None),
            q.documento_id.in_(_docs_gestao(db, empresa_id)),
        )
    ).all()
    linhas = [
        {
            "empresa_id": empresa_id,
            "obra_id": s.obra_id,
            "documento_id": s.documento_id,
            "aba": s.aba,
            "linha": s.linha,
            "codigo": s.item,
            "descricao": s.descricao,
            "descricao_normalizada": s.descricao_normalizada,
            "unidade": s.unidade,
            "quantidade": s.quantidade_orcada,
            "custo_unitario": s.preco_unitario_orcado,
            "custo_total": s.valor_orcado,
        }
        for s in fontes
    ]
    inseridos = 0
    for i in range(0, len(linhas), LOTE):
        inseridos += len(
            db.scalars(
                pg_insert(ItemPlanilha)
                .values(linhas[i : i + LOTE])
                .on_conflict_do_nothing(index_elements=["documento_id", "aba", "linha"])
                .returning(ItemPlanilha.id)
            ).all()
        )
    contagem["item_planilha"] = inseridos
    return contagem


def aprovar(
    db: Session,
    empresa_id: uuid.UUID,
    usuario_id: uuid.UUID,
    aba: str,
    arquivo: str | None,
) -> dict[str, int]:
    agora = datetime.now(UTC)
    docs = _docs_gestao(db, empresa_id, arquivo)
    valores = {"status": "aprovado", "revisado_por": usuario_id, "revisado_em": agora}
    contagem: dict[str, int] = {}
    for modelo in COM_ABA:
        r = db.execute(
            update(modelo)
            .where(
                modelo.empresa_id == empresa_id,
                modelo.status == "pendente",
                modelo.aba == aba,
                modelo.documento_id.in_(docs),
            )
            .values(**valores)
        )
        contagem[modelo.__tablename__] = r.rowcount or 0

    # Campos de projeto promovidos desta aba: o trecho começa pelo nome da aba.
    r = db.execute(
        update(CampoExtraido)
        .where(
            CampoExtraido.empresa_id == empresa_id,
            CampoExtraido.status == "pendente",
            CampoExtraido.documento_id.in_(docs),
            CampoExtraido.trecho.like(f"{aba},%"),
        )
        .values(**valores)
    )
    contagem["campo_extraido"] = r.rowcount or 0

    # Área aprovada vai para a obra só quando ela ainda não tem área.
    aprovadas = (
        select(CampoExtraido.obra_id, func.min(CampoExtraido.valor).label("valor"))
        .where(
            CampoExtraido.empresa_id == empresa_id,
            CampoExtraido.campo == "area_total",
            CampoExtraido.status.in_(("aprovado", "corrigido")),
        )
        .group_by(CampoExtraido.obra_id)
        .having(func.count(func.distinct(CampoExtraido.valor)) == 1)
        .subquery()
    )
    r = db.execute(
        update(Obra)
        .where(
            Obra.empresa_id == empresa_id,
            Obra.area_m2.is_(None),
            Obra.id == aprovadas.c.obra_id,
        )
        .values(area_m2=func.cast(aprovadas.c.valor, Obra.area_m2.type), atualizado_em=agora)
    )
    contagem["obra.area_m2"] = r.rowcount or 0
    return contagem


def _usuario_membro(db: Session, empresa_id: uuid.UUID, email: str) -> uuid.UUID:
    usuario = db.scalar(select(Usuario).where(Usuario.email == email.strip().lower()))
    if not usuario:
        sys.exit(f"Usuário {email} não existe: entre no Traço uma vez com ele.")
    membro = db.scalar(
        select(Membro.id).where(Membro.empresa_id == empresa_id, Membro.usuario_id == usuario.id)
    )
    if not membro:
        sys.exit(f"{email} não é membro da empresa: a aprovação fica em nome de quem revisou.")
    return usuario.id


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    sub = p.add_subparsers(dest="acao", required=True)
    pr = sub.add_parser("promover", help="leva o histórico para campos de projeto e itens")
    ap = sub.add_parser("aprovar", help="aprova em lote o que está pendente numa aba")
    for s in (pr, ap):
        s.add_argument("--empresa-id", required=True)
        s.add_argument("--ensaio", action="store_true", help="faz tudo e desfaz no fim")
    ap.add_argument("--email", required=True, help="quem conferiu e aprova")
    ap.add_argument("--aba", required=True, help='ex.: "Armazéns Graneleiros", "Relatório R01"')
    ap.add_argument("--arquivo", help="limita a um arquivo (nome exato)")
    args = p.parse_args(argv)

    empresa_id = uuid.UUID(args.empresa_id)
    with Session(create_engine(get_settings().migration_url), autoflush=False) as db:
        fixar_contexto(db, empresa_id=empresa_id)
        if args.acao == "promover":
            contagem = promover(db, empresa_id)
        else:
            usuario_id = _usuario_membro(db, empresa_id, args.email)
            contagem = aprovar(db, empresa_id, usuario_id, args.aba, args.arquivo)
        if args.ensaio:
            db.rollback()
        else:
            db.commit()
    prefixo = "ENSAIO (nada gravado): " if args.ensaio else ""
    print(f"{prefixo}{args.acao}:")
    for tabela, n in contagem.items():
        if n:
            print(f"  {tabela}: {n}")


if __name__ == "__main__":
    main()
