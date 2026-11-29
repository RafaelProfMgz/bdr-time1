"""Popula o banco com dados FICTÍCIOS (Faker) só para desenvolvimento e demonstração.

    uv run python -m app.popular_ficticio                 # empresa "Demo (dados fictícios)"
    uv run python -m app.popular_ficticio --recriar       # apaga a empresa Demo e gera de novo
    uv run python -m app.popular_ficticio --empresa-id <uuid>   # grava numa empresa existente
    uv run python -m app.popular_ficticio --recriar --email voce@exemplo.com --simular-revisao

- `--email`: dá acesso de administrador à empresa para esse usuário (ele precisa ter entrado
  no Traço uma vez, para existir na tabela `usuario`). Assim os dados aparecem após o login.
- `--simular-revisao`: marca parte dos itens como revisados por esse usuário e dá aos orçamentos
  status variados (validado, enviado, aprovado, recusado), para a busca e o painel terem o que
  mostrar. É uma revisão SIMULADA sobre dados inventados; exige `--email`.

- Nada aqui vem de documentos da BDR: nomes, CNPJs, CPFs, preços e quantidades são inventados.
- As obras levam o prefixo `[Demo]` para não se confundir com obras reais.
- Por padrão usa uma empresa à parte, para não misturar com os dados importados.
- A semente é fixa: duas execuções geram os mesmos dados (use `--semente` para variar).
- Sem `--simular-revisao`, itens de planilha nascem `pendente` e orçamentos em `rascunho`,
  como manda a regra de revisão.
- Só use em banco de desenvolvimento.
"""

import argparse
import random
import re
import sys
import uuid
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

from faker import Faker
from sqlalchemy import create_engine, delete, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.tenant import fixar_contexto
from app.importar_obra import normalizar
from app.models import (
    CampoExtraido,
    Cargo,
    Cliente,
    Deposito,
    Documento,
    Empresa,
    EstoqueMovimento,
    EstoqueSaldo,
    Fornecedor,
    Funcionario,
    Grupo,
    Insumo,
    InsumoFornecedor,
    ItemPlanilha,
    Membro,
    Obra,
    ObraFuncionario,
    Orcamento,
    OrcamentoItem,
    OrcamentoItemOrigem,
    OrcamentoReferencia,
    Plano,
    Usuario,
)
from app.models.documento import StatusDocumento

NOME_EMPRESA_DEMO = "Demo (dados fictícios)"
PREFIXO_OBRA = "[Demo]"

# (descrição, unidade, categoria, preço base fictício em R$)
CATALOGO = [
    ("Concreto usinado fck 25 MPa", "m³", "material", 620.0),
    ("Concreto usinado fck 30 MPa", "m³", "material", 670.0),
    ("Aço CA-50 10,0 mm", "kg", "material", 7.2),
    ("Aço CA-60 5,0 mm", "kg", "material", 7.8),
    ("Cimento CP II F 40", "sc", "material", 49.0),
    ("Areia média lavada", "m³", "material", 115.0),
    ("Brita 1", "m³", "material", 130.0),
    ("Brita 0", "m³", "material", 135.0),
    ("Tijolo cerâmico 9x19x19", "un", "material", 1.1),
    ("Bloco de concreto 14x19x39", "un", "material", 4.9),
    ("Forma de madeira compensada 12 mm", "m²", "material", 38.0),
    ("Madeira serrada 5x5 cm", "m", "material", 9.5),
    ("Tela soldada Q92", "m²", "material", 9.8),
    ("Telha trapezoidal galvalume 0,50 mm", "m²", "material", 61.0),
    ("Telha termoacústica 30 mm", "m²", "material", 128.0),
    ("Perfil U enrijecido 127x60x20 #2,25", "kg", "material", 9.4),
    ("Chapa de aço ASTM A36 4,75 mm", "kg", "material", 7.1),
    ("Parafuso sextavado 3/8 galvanizado", "un", "material", 1.6),
    ("Tinta acrílica fosca 18 L", "un", "material", 389.0),
    ("Eletroduto PVC 3/4", "m", "material", 4.2),
    ("Cabo flexível 10 mm²", "m", "material", 11.5),
    ("Disjuntor tripolar 63 A", "un", "material", 118.0),
    ("Luminária LED industrial 150 W", "un", "material", 420.0),
    ("Tubo PVC esgoto 100 mm", "m", "material", 24.0),
    ("Manta asfáltica 4 mm", "m²", "material", 52.0),
    ("Diesel S10", "l", "material", 5.99),
    ("Locação de retroescavadeira", "mês", "equipamento", 22000.0),
    ("Locação de guindaste 30 t", "mês", "equipamento", 40000.0),
    ("Locação de caminhão munck", "mês", "equipamento", 27000.0),
    ("Locação de pá carregadeira", "mês", "equipamento", 25000.0),
    ("Betoneira 400 L", "mês", "equipamento", 1800.0),
    ("Gerador 100 kVA", "mês", "equipamento", 9500.0),
    ("Estaca hélice contínua Ø40 cm", "m", "servico", 118.0),
    ("Serviço de armação de aço", "kg", "servico", 3.9),
    ("Serviço de fabricação de formas", "m²", "servico", 21.5),
    ("Montagem de estrutura metálica", "kg", "servico", 4.0),
    ("Montagem de cobertura", "m²", "servico", 32.0),
    ("Terraplanagem e compactação", "m³", "servico", 14.0),
    ("Instalação elétrica de força", "pt", "servico", 190.0),
    ("Pintura de estrutura metálica", "m²", "servico", 27.0),
]

# (nome, custo/hora fictício)
CARGOS = [
    ("Servente", 9.6),
    ("Pedreiro", 13.5),
    ("Carpinteiro", 13.5),
    ("Armador", 14.2),
    ("Soldador", 19.0),
    ("Montador de estrutura metálica", 18.0),
    ("Eletricista", 17.5),
    ("Encarregado de obras", 22.7),
    ("Técnico de segurança do trabalho", 24.0),
    ("Engenheiro civil", 85.0),
]

TIPOLOGIAS = [
    "Armazém graneleiro",
    "Silo metálico",
    "Casa de máquinas",
    "Barracão industrial",
    "Unidade de beneficiamento de grãos",
    "Galpão de classificação",
]
UFS = ["MT", "GO", "MS", "PR", "RS", "BA", "MG", "SP"]
STATUS_OBRA = ["concluida", "concluida", "concluida", "em_andamento", "planejada"]
# Pesos da revisão simulada (status do item, peso)
REVISAO_ITEM = [("aprovado", 70), ("corrigido", 10), ("rejeitado", 5), ("pendente", 15)]
STATUS_ORCAMENTO = [
    "rascunho",
    "validado",
    "enviado",
    "enviado",
    "aprovado",
    "aprovado",
    "recusado",
]
GRUPO_ADMIN = "admin"


def so_digitos(texto: str) -> str:
    return re.sub(r"\D", "", texto)


def dinheiro(valor: float, casas: int = 2) -> Decimal:
    return Decimal(str(round(valor, casas)))


def obter_empresa(db: Session, empresa_id: str | None, recriar: bool) -> Empresa:
    if empresa_id:
        empresa = db.get(Empresa, uuid.UUID(empresa_id))
        if not empresa:
            sys.exit(f"Empresa {empresa_id} não existe.")
        existe = db.scalar(
            select(Obra.id).where(Obra.empresa_id == empresa.id, Obra.nome.like(f"{PREFIXO_OBRA}%"))
        )
        if existe:
            sys.exit("Essa empresa já tem obras [Demo]. Nada foi gravado.")
        return empresa

    empresa = db.scalar(select(Empresa).where(Empresa.nome == NOME_EMPRESA_DEMO))
    if empresa and not recriar:
        sys.exit("A empresa Demo já existe. Use --recriar para apagá-la e gerar de novo.")
    if empresa:
        db.execute(delete(Empresa).where(Empresa.id == empresa.id))  # cascata nas tabelas filhas
        db.commit()
    plano = db.scalar(select(Plano).order_by(Plano.criado_em).limit(1))
    if not plano:
        sys.exit("Nenhum plano cadastrado. Rode `uv run alembic upgrade head` primeiro.")
    empresa = Empresa(nome=NOME_EMPRESA_DEMO, plano_id=plano.id)
    db.add(empresa)
    db.commit()
    return empresa


def obter_usuario(db: Session, email: str) -> Usuario:
    usuario = db.scalar(select(Usuario).where(Usuario.email == email.strip().lower()))
    if not usuario:
        sys.exit(f"Usuário {email} não existe. Entre no Traço uma vez com ele e rode de novo.")
    return usuario


def dar_acesso(db: Session, empresa: Empresa, usuario: Usuario) -> bool:
    """Garante o usuário como administrador da empresa. Devolve True se criou o vínculo."""
    if db.scalar(
        select(Membro.id).where(Membro.empresa_id == empresa.id, Membro.usuario_id == usuario.id)
    ):
        return False
    grupo_id = db.scalar(
        select(Grupo.id).where(Grupo.codigo == GRUPO_ADMIN, Grupo.empresa_id.is_(None))
    )
    if not grupo_id:
        sys.exit("Grupo admin não encontrado. Rode `uv run alembic upgrade head` primeiro.")
    db.add(Membro(empresa_id=empresa.id, usuario_id=usuario.id, grupo_id=grupo_id))
    return True


def momento(rnd: random.Random, inicio: date, fim: date) -> datetime:
    dia = inicio + timedelta(days=rnd.randint(0, (fim - inicio).days))
    return datetime.combine(dia, time(rnd.randint(8, 18), rnd.randint(0, 59)), tzinfo=UTC)


def popular(
    db: Session,
    empresa: Empresa,
    fake: Faker,
    rnd: random.Random,
    revisor: uuid.UUID | None = None,
) -> dict[str, int]:
    eid = empresa.id
    contagem: dict[str, int] = {}
    hoje = date.today()

    def revisao() -> dict:
        """Campos de revisão do item: pendente sem revisor; com revisor, revisão simulada."""
        if revisor is None:
            return {}
        status = rnd.choices([s for s, _ in REVISAO_ITEM], [p for _, p in REVISAO_ITEM])[0]
        if status == "pendente":
            return {}
        return {
            "status": status,
            "revisado_por": revisor,
            "revisado_em": momento(rnd, hoje - timedelta(days=180), hoje),
        }

    def somar(nome: str, qtd: int) -> None:
        contagem[nome] = contagem.get(nome, 0) + qtd

    # --- clientes e fornecedores
    docs_usados: set[str] = set()

    def documento_unico(gerar) -> str:
        while True:
            d = so_digitos(gerar())
            if d not in docs_usados:
                docs_usados.add(d)
                return d

    clientes = []
    for i in range(15):
        juridica = i % 4 != 3
        clientes.append(
            Cliente(
                empresa_id=eid,
                nome=fake.company() if juridica else fake.name(),
                tipo_pessoa="juridica" if juridica else "fisica",
                documento=documento_unico(fake.cnpj if juridica else fake.cpf),
                email=fake.company_email() if juridica else fake.email(),
                telefone=fake.phone_number()[:30],
                cidade=fake.city(),
                uf=rnd.choice(UFS),
            )
        )
    fornecedores = [
        Fornecedor(
            empresa_id=eid,
            razao_social=fake.company(),
            nome_fantasia=fake.company_suffix() and fake.bs().title()[:60],
            cnpj=documento_unico(fake.cnpj),
            contato=fake.name(),
            email=fake.company_email(),
            telefone=fake.phone_number()[:30],
            cidade=fake.city(),
            uf=rnd.choice(UFS),
        )
        for _ in range(12)
    ]
    db.add_all([*clientes, *fornecedores])
    db.flush()
    somar("cliente", len(clientes))
    somar("fornecedor", len(fornecedores))

    # --- cargos e funcionários
    cargos = [
        Cargo(empresa_id=eid, nome=n, descricao=f"Função: {n.lower()}", custo_hora=dinheiro(ch))
        for n, ch in CARGOS
    ]
    db.add_all(cargos)
    db.flush()
    funcionarios = []
    for i in range(40):
        cargo = rnd.choice(cargos)
        admissao = fake.date_between(date(2018, 1, 1), date(2025, 6, 30))
        funcionarios.append(
            Funcionario(
                empresa_id=eid,
                cargo_id=cargo.id,
                nome=fake.name(),
                cpf=documento_unico(fake.cpf),
                matricula=f"F{1000 + i}",
                tipo_vinculo=rnd.choice(["clt", "clt", "clt", "pj", "terceirizado"]),
                data_admissao=admissao,
                custo_hora=None,  # vale o do cargo
            )
        )
    db.add_all(funcionarios)
    db.flush()
    somar("cargo", len(cargos))
    somar("funcionario", len(funcionarios))

    # --- insumos e preços por fornecedor
    insumos = []
    for i, (desc, un, cat, preco) in enumerate(CATALOGO, start=1):
        insumos.append(
            Insumo(
                empresa_id=eid,
                codigo=f"INS-{i:04d}",
                descricao=desc,
                unidade=un,
                categoria=cat,
                custo_referencia=dinheiro(preco, 4),
            )
        )
    db.add_all(insumos)
    db.flush()
    base_preco = {ins.id: preco for ins, (_, _, _, preco) in zip(insumos, CATALOGO, strict=True)}
    precos = []
    for ins in insumos:
        for forn in rnd.sample(fornecedores, rnd.randint(1, 3)):
            for meses_atras in (12, 6, 0):  # histórico de preços com vigências diferentes
                precos.append(
                    InsumoFornecedor(
                        empresa_id=eid,
                        insumo_id=ins.id,
                        fornecedor_id=forn.id,
                        codigo_no_fornecedor=fake.bothify("??-####").upper(),
                        preco=dinheiro(base_preco[ins.id] * rnd.uniform(0.85, 1.2), 4),
                        vigente_desde=date.today() - timedelta(days=30 * meses_atras),
                    )
                )
    db.add_all(precos)
    somar("insumo", len(insumos))
    somar("insumo_fornecedor", len(precos))

    # --- obras fictícias, com documento, itens e campos extraídos
    obras = []
    for _ in range(8):
        ano = rnd.randint(2019, 2025)
        inicio = date(ano, rnd.randint(1, 12), 1)
        status = rnd.choice(STATUS_OBRA)
        fim = inicio + timedelta(days=rnd.randint(120, 540)) if status == "concluida" else None
        tipologia = rnd.choice(TIPOLOGIAS)
        obras.append(
            Obra(
                empresa_id=eid,
                cliente_id=rnd.choice(clientes).id,
                nome=f"{PREFIXO_OBRA} {tipologia} {fake.last_name()}",
                tipologia=tipologia,
                cidade=fake.city(),
                uf=rnd.choice(UFS),
                ano=ano,
                area_m2=dinheiro(rnd.uniform(400, 9000)),
                status=status,
                inicio=inicio,
                fim=fim,
            )
        )
    db.add_all(obras)
    db.flush()
    somar("obra", len(obras))

    itens_por_obra: dict[int, list[ItemPlanilha]] = {}
    for obra in obras:
        chave = uuid.uuid4().hex
        doc = Documento(
            empresa_id=eid,
            obra_id=obra.id,
            nome_arquivo=f"ORC_{obra.id}_R0{rnd.randint(0, 3)}.xlsx",
            disciplina="Orçamento",
            revisao=f"R0{rnd.randint(0, 3)}",
            caminho_relativo=f"demo/obra-{obra.id}/orcamento.xlsx",
            extensao="xlsx",
            tamanho_bytes=rnd.randint(50_000, 2_000_000),
            s3_key=f"demo/{eid}/obra-{obra.id}/{chave}.xlsx",
            sha256=uuid.uuid4().hex + uuid.uuid4().hex,
            status=StatusDocumento.CONCLUIDO,
        )
        db.add(doc)
        db.flush()
        itens = []
        for n, ins in enumerate(rnd.sample(insumos, rnd.randint(18, 30)), start=1):
            qtd = dinheiro(rnd.uniform(1, 5000), 4)
            cu = dinheiro(base_preco[ins.id] * rnd.uniform(0.85, 1.2), 4)
            itens.append(
                ItemPlanilha(
                    empresa_id=eid,
                    obra_id=obra.id,
                    documento_id=doc.id,
                    aba="Orçamento",
                    linha=n + 4,
                    codigo=f"1.{n}",
                    descricao=ins.descricao,
                    descricao_normalizada=normalizar(ins.descricao),
                    unidade=ins.unidade,
                    quantidade=qtd,
                    custo_unitario=cu,
                    custo_total=round(qtd * cu, 2),
                    insumo_id=ins.id,
                    **revisao(),
                )
            )
        db.add_all(itens)
        db.add_all(
            [
                CampoExtraido(
                    empresa_id=eid,
                    obra_id=obra.id,
                    documento_id=doc.id,
                    campo="tipologia",
                    valor=obra.tipologia,
                    pagina=1,
                    trecho=f"Obra: {obra.tipologia}",
                    confianca=Decimal("0.900"),
                    **revisao(),
                ),
                CampoExtraido(
                    empresa_id=eid,
                    obra_id=obra.id,
                    documento_id=doc.id,
                    campo="area_total",
                    valor=str(obra.area_m2),
                    unidade="m²",
                    pagina=2,
                    trecho=f"Área construída: {obra.area_m2} m²",
                    confianca=Decimal("0.750"),
                    **revisao(),
                ),
            ]
        )
        db.flush()
        itens_por_obra[obra.id] = itens
        somar("documento", 1)
        somar("item_planilha", len(itens))
        somar("campo_extraido", 2)

    # --- alocação de funcionários
    aloc = 0
    for obra in obras:
        for func in rnd.sample(funcionarios, rnd.randint(6, 14)):
            ini = obra.inicio or date(2024, 1, 1)
            db.add(
                ObraFuncionario(
                    empresa_id=eid,
                    obra_id=obra.id,
                    funcionario_id=func.id,
                    inicio=ini,
                    fim=obra.fim,
                    horas_previstas=dinheiro(rnd.uniform(80, 1800)),
                )
            )
            aloc += 1
    somar("obra_funcionario", aloc)

    # --- depósitos, movimentos e saldos (saldo = soma dos movimentos, nunca negativo)
    depositos = [Deposito(empresa_id=eid, nome="Almoxarifado central")]
    depositos += [
        Deposito(
            empresa_id=eid,
            obra_id=o.id,
            nome=f"Canteiro {o.nome.removeprefix(PREFIXO_OBRA).strip()}"[:120],
        )
        for o in obras[:3]
    ]
    db.add_all(depositos)
    db.flush()
    somar("deposito", len(depositos))
    n_mov = 0
    saldos: list[EstoqueSaldo] = []
    for dep in depositos:
        for ins in rnd.sample(insumos, 15):
            saldo = Decimal(0)
            for _ in range(rnd.randint(2, 5)):
                if saldo > 0 and rnd.random() < 0.4:
                    qtd = -min(saldo, dinheiro(rnd.uniform(1, float(saldo)), 4))
                    tipo = "saida"
                else:
                    qtd = dinheiro(rnd.uniform(5, 800), 4)
                    tipo = "entrada"
                if qtd == 0:
                    continue
                saldo += qtd
                db.add(
                    EstoqueMovimento(
                        empresa_id=eid,
                        deposito_id=dep.id,
                        insumo_id=ins.id,
                        tipo=tipo,
                        quantidade=qtd,
                        custo_unitario=dinheiro(base_preco[ins.id] * rnd.uniform(0.9, 1.1), 4),
                        fornecedor_id=rnd.choice(fornecedores).id if tipo == "entrada" else None,
                        obra_id=dep.obra_id if tipo == "saida" else None,
                        observacao=fake.sentence(nb_words=6),
                    )
                )
                n_mov += 1
            saldos.append(
                EstoqueSaldo(
                    empresa_id=eid,
                    deposito_id=dep.id,
                    insumo_id=ins.id,
                    quantidade=saldo,
                    estoque_minimo=dinheiro(rnd.uniform(5, 100), 4),
                )
            )
    db.add_all(saldos)
    somar("estoque_movimento", n_mov)
    somar("estoque_saldo", len(saldos))

    # --- orçamentos com referências e origem de cada item
    # Sem revisor: 6 rascunhos. Com revisão simulada: 24 em status variados, espalhados por 3 anos.
    for n in range(1, 25 if revisor else 7):
        refs = rnd.sample(obras, rnd.randint(2, 3))
        status = rnd.choice(STATUS_ORCAMENTO) if revisor else "rascunho"
        criado_em = momento(rnd, date(hoje.year - 2, 1, 1), hoje) if revisor else None
        validado = None
        if status != "rascunho":
            validado = min(criado_em + timedelta(days=rnd.randint(2, 30)), datetime.now(UTC))
        orc = Orcamento(
            empresa_id=eid,
            codigo=f"ORC-DEMO-{n:04d}",
            titulo=f"{rnd.choice(TIPOLOGIAS)} para {fake.city()}",
            cliente_id=rnd.choice(clientes).id,
            pedido_texto=fake.paragraph(nb_sentences=2),
            status=status,
            validade=(criado_em.date() if criado_em else hoje)
            + timedelta(days=rnd.randint(15, 60)),
            bdi_percentual=dinheiro(rnd.uniform(15, 30)),
            criado_por=revisor,
            validado_por=revisor if validado else None,
            validado_em=validado,
        )
        if criado_em:
            orc.criado_em = criado_em
        db.add(orc)
        db.flush()
        for ref in refs:
            db.add(
                OrcamentoReferencia(
                    empresa_id=eid,
                    orcamento_id=orc.id,
                    obra_id=ref.id,
                    similaridade=dinheiro(rnd.uniform(0.4, 0.95), 4),
                )
            )
        candidatos = [it for ref in refs for it in itens_por_obra[ref.id]]
        por_insumo: dict[uuid.UUID, list[ItemPlanilha]] = {}
        for it in candidatos:
            por_insumo.setdefault(it.insumo_id, []).append(it)
        total = Decimal(0)
        total_completo = True
        for ordem, (insumo_id, origens) in enumerate(
            rnd.sample(list(por_insumo.items()), min(10, len(por_insumo))), start=1
        ):
            ins = next(i for i in insumos if i.id == insumo_id)
            qtd = origens[0].quantidade
            # às vezes o custo não é identificado: fica NULL, nunca zero
            cu = None if rnd.random() < 0.03 else origens[0].custo_unitario
            item = OrcamentoItem(
                empresa_id=eid,
                orcamento_id=orc.id,
                ordem=ordem,
                tipo="insumo",
                insumo_id=insumo_id,
                descricao=ins.descricao,
                unidade=ins.unidade,
                quantidade=qtd,
                custo_unitario=cu,
                estatistica="mediana",
                estatistica_custo=None if cu is None else "mediana",
                n_obras=len(origens),
            )
            db.add(item)
            db.flush()
            for o in origens:
                db.add(
                    OrcamentoItemOrigem(
                        empresa_id=eid, orcamento_item_id=item.id, item_planilha_id=o.id
                    )
                )
                somar("orcamento_item_origem", 1)
            if cu is None:
                total_completo = False
            else:
                total += qtd * cu
            somar("orcamento_item", 1)
        # total só quando todos os custos são conhecidos
        orc.total = round(total * (1 + orc.bdi_percentual / 100), 2) if total_completo else None
        somar("orcamento", 1)
        somar("orcamento_referencia", len(refs))
    db.commit()
    return contagem


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    p.add_argument("--empresa-id", help="grava nesta empresa em vez de criar a Demo")
    p.add_argument("--recriar", action="store_true", help="apaga a empresa Demo e gera de novo")
    p.add_argument("--semente", type=int, default=2026)
    p.add_argument("--email", help="dá acesso de administrador à empresa para este usuário")
    p.add_argument(
        "--simular-revisao",
        action="store_true",
        help="marca parte dos itens como revisados pelo usuário de --email (dados fictícios)",
    )
    args = p.parse_args(argv)
    if args.empresa_id and args.recriar:
        sys.exit("--recriar só vale para a empresa Demo; não combine com --empresa-id.")
    if args.simular_revisao and not args.email:
        sys.exit("--simular-revisao precisa de --email: a revisão fica em nome de alguém.")

    settings = get_settings()
    if settings.app_env != "local":
        sys.exit(f"APP_ENV={settings.app_env}: este script só roda em ambiente local.")

    fake = Faker("pt_BR")
    Faker.seed(args.semente)
    rnd = random.Random(args.semente)  # noqa: S311  dados de teste, não é criptografia

    with Session(create_engine(settings.migration_url), autoflush=False) as db:
        usuario = obter_usuario(db, args.email) if args.email else None
        empresa = obter_empresa(db, args.empresa_id, args.recriar)
        fixar_contexto(db, empresa_id=empresa.id)
        nome, empresa_id = empresa.nome, empresa.id
        email = usuario.email if usuario else None
        acesso = dar_acesso(db, empresa, usuario) if usuario else False
        revisor = usuario.id if usuario and args.simular_revisao else None
        contagem = popular(db, empresa, fake, rnd, revisor)
    print(f"Empresa: {nome} ({empresa_id})")
    if email:
        situacao = "criado" if acesso else "já existia"
        print(f"  acesso de administrador para {email}: {situacao}")
    for tabela, qtd in contagem.items():
        print(f"  {tabela}: {qtd}")


if __name__ == "__main__":
    main()
