"""Ranking de obras semelhantes com scikit-learn (etapa 4.5) e a rota /planejamento/semelhantes."""

import math
import random
import uuid
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from app.models import CampoExtraido, Documento, Obra, StatusDocumento
from app.schemas.acervo import ObraReferencia
from app.services.busca import (
    MINIMO_CANDIDATAS,
    STATUS_CONSULTAVEIS,
    _texto_do_filtro,
    ids_de_obras_candidatas,
)
from app.services.meili import Meili, MeiliErro
from app.services.semelhanca import (
    CAMPOS_NUMERICOS,
    PESOS,
    ROTULOS,
    Chaves,
    distancia_tipologia,
    ranquear,
)
from tests.test_auth_api import client, criar_empresa, novo_usuario, tokens  # noqa: F401

TIPOLOGIA = "Armazém graneleiro"


def obra(id_: int, tipologia=TIPOLOGIA, **campos) -> ObraReferencia:
    dados = {c: None for c in ("comprimento", "largura", "altura", "capacidade", "area_m2")}
    dados |= {k: Decimal(str(v)) for k, v in campos.items() if k not in ("fundacao", "uf")}
    return ObraReferencia(
        id=id_,
        nome=f"Obra {id_}",
        tipologia=tipologia,
        cidade=None,
        uf=campos.get("uf"),
        ano=None,
        status="concluida",
        fundacao=campos.get("fundacao"),
        arquivo=None,
        **dados,
    )


def ranking_do_front(chaves: Chaves, acervo: list[ObraReferencia]):
    """Média ponderada explícita (antigo frontend/lib/ranking.ts + termo de tipologia).

    É a referência que o truque de colunas repetidas do scikit-learn tem de reproduzir.
    """

    def valor(o, c):
        v = o.area_m2 if c == "area" else getattr(o, c)
        return None if v is None else float(v)

    candidatos = list(acervo)
    escala = {}
    for c in CAMPOS_NUMERICOS:
        vs = [valor(o, c) for o in candidatos if valor(o, c) is not None]
        if vs:
            m = sum(vs) / len(vs)
            d = math.sqrt(sum((x - m) ** 2 for x in vs) / len(vs))
            escala[c] = d if d > 0 else (abs(m) or 1)
    resultado = []
    for o in candidatos:
        # Tipologia: sempre presente, distância de 0 a 1 pelas palavras em comum.
        pedido = presente = PESOS["tipologia"]
        soma = PESOS["tipologia"] * distancia_tipologia(chaves.tipologia, o.tipologia) ** 2
        comparados, ausentes = [], []
        for c in CAMPOS_NUMERICOS:
            q = getattr(chaves, c)
            if q is None:
                continue
            pedido += PESOS[c]
            v = valor(o, c)
            if v is None or c not in escala:
                ausentes.append(ROTULOS[c])
                continue
            presente += PESOS[c]
            soma += PESOS[c] * ((q - v) / escala[c]) ** 2
            comparados.append((ROTULOS[c], 0 if q == 0 else (v - q) / q * 100))
        for c in ("fundacao", "uf"):
            q = getattr(chaves, c)
            if q is None:
                continue
            pedido += PESOS[c]
            v = getattr(o, c)
            if v is None:
                ausentes.append(ROTULOS[c])
            else:
                presente += PESOS[c]
                soma += PESOS[c] * (0 if v == q else 1)
        distancia = math.sqrt(pedido / presente * soma)
        cobertura = presente / pedido
        similaridade = math.floor(100 * math.exp(-distancia / 2) * (0.5 + 0.5 * cobertura) + 0.5)
        resultado.append((o.id, similaridade, comparados, ausentes))
    resultado.sort(key=lambda r: r[1], reverse=True)
    return resultado[:8]


def como_tupla(ranking):
    return [
        (s.obra.id, s.similaridade, [(c.campo, c.diferenca_pct) for c in s.comparados], s.ausentes)
        for s in ranking
    ]


def test_tipologia_diferente_entra_mas_fica_abaixo():
    acervo = [
        obra(1, area_m2=5000, capacidade=60000, fundacao="Estaca hélice contínua", uf="MT"),
        obra(2, area_m2=1200, capacidade=8000, fundacao="Sapata isolada", uf="PR"),
        obra(3, tipologia="Silo metálico", area_m2=5000, capacidade=60000),
    ]
    chaves = Chaves(
        TIPOLOGIA, area=4800, capacidade=60000, fundacao="Estaca hélice contínua", uf="MT"
    )
    ranking = ranquear(chaves, acervo)
    # O Silo tem as mesmas medidas, mas outra tipologia: entra, abaixo da obra 1.
    assert [s.obra.id for s in ranking][0] == 1
    assert {s.obra.id for s in ranking} == {1, 2, 3}
    assert ranking[0].similaridade > max(s.similaridade for s in ranking[1:])
    assert ranking[0].ausentes == []
    assert ranking[0].comparados[0].campo == "Área construída"
    assert ranking[0].comparados[0].diferenca_pct == pytest.approx(5000 / 4800 * 100 - 100)


def test_campo_ausente_nao_vira_valor_e_aparece_em_ausentes():
    acervo = [obra(1, area_m2=4800), obra(2, area_m2=4800, capacidade=60000)]
    ranking = ranquear(Chaves(TIPOLOGIA, area=4800, capacidade=1000), acervo)
    por_id = {s.obra.id: s for s in ranking}
    assert por_id[1].ausentes == ["Capacidade"]
    # A obra 1 compara só a área (idêntica): a capacidade que falta não entra na distância,
    # mas a nota cai pela cobertura (tipologia 2 + área 2 de 6 pedidos = 2/3 → 83%).
    assert por_id[1].similaridade == 83
    assert por_id[2].similaridade < 100


def test_sem_medida_em_comum_ranqueia_pela_tipologia():
    acervo = [
        obra(1, area_m2=4800),
        obra(2, capacidade=60000),
        obra(3, tipologia="Silo metálico"),
        obra(4, tipologia="Armazem graneleiro de soja"),  # sem acento e com palavra a mais
    ]
    ranking = ranquear(Chaves(TIPOLOGIA, area=5000), acervo)
    assert ranking[0].obra.id == 1  # a única com a área comparável
    assert ranking[-1].obra.id == 3  # nenhuma palavra em comum
    assert {s.obra.id: s.ausentes for s in ranking}[2] == ["Área construída"]
    # Só a tipologia: as de mesma tipologia empatam no topo; o Silo fica por último.
    so_tipologia = ranquear(Chaves(TIPOLOGIA), acervo)
    assert [s.similaridade for s in so_tipologia[:2]] == [100, 100]
    assert so_tipologia[-1].obra.id == 3


def test_distancia_de_tipologia_por_palavras():
    assert distancia_tipologia("Armazém graneleiro", "armazem GRANELEIRO") == 0
    assert distancia_tipologia("Barracão industrial", "Barracão de máquinas") == pytest.approx(
        2 / 3
    )
    assert distancia_tipologia("Barracão industrial", "Silo metálico") == 1


@pytest.mark.parametrize("semente", range(30))
def test_mesmo_resultado_do_ranking_do_front(semente):
    sorteio = random.Random(semente)

    def talvez(gerar):
        return gerar() if sorteio.random() < 0.7 else None

    acervo = []
    for i in range(sorteio.randint(1, 15)):
        campos = {
            "area_m2": talvez(lambda: sorteio.randint(100, 20000)),
            "capacidade": talvez(lambda: sorteio.randint(0, 90000)),
            "comprimento": talvez(lambda: sorteio.randint(10, 200)),
            "largura": talvez(lambda: sorteio.choice([20, 30, 30, 40])),
            "altura": talvez(lambda: round(sorteio.uniform(5, 30), 2)),
            "fundacao": talvez(lambda: sorteio.choice(["Sapata isolada", "Estaca pré-moldada"])),
            "uf": talvez(lambda: sorteio.choice(["MT", "PR", "GO"])),
        }
        tipologia = TIPOLOGIA if sorteio.random() < 0.8 else "Silo metálico"
        acervo.append(obra(i + 1, tipologia, **{k: v for k, v in campos.items() if v is not None}))
    chaves = Chaves(
        TIPOLOGIA,
        area=talvez(lambda: sorteio.randint(100, 20000)),
        capacidade=talvez(lambda: sorteio.choice([0, sorteio.randint(1, 90000)])),
        comprimento=talvez(lambda: sorteio.randint(10, 200)),
        largura=talvez(lambda: 30),
        altura=talvez(lambda: 12.5),
        fundacao=talvez(lambda: "Sapata isolada"),
        uf=talvez(lambda: "MT"),
    )
    esperado = ranking_do_front(chaves, acervo)
    obtido = como_tupla(ranquear(chaves, acervo))
    assert [(i, s, a) for i, s, _, a in obtido] == [(i, s, a) for i, s, _, a in esperado]
    for (_, _, c_obtido, _), (_, _, c_esperado, _) in zip(obtido, esperado, strict=True):
        assert [c for c, _ in c_obtido] == [c for c, _ in c_esperado]
        assert [d for _, d in c_obtido] == pytest.approx([d for _, d in c_esperado])


def test_rota_usa_campos_revisados_da_empresa(client, tokens, banco, monkeypatch):  # noqa: F811
    dono, _ = banco
    payload = {"tipologia": TIPOLOGIA, "area": 4800, "capacidade": 60000, "uf": "MT"}
    assert client.post("/planejamento/semelhantes", json=payload).status_code == 401

    headers, _ = novo_usuario(tokens)
    empresa_id = uuid.UUID(criar_empresa(client, headers))
    outra, _ = novo_usuario(tokens)
    criar_empresa(client, outra, "Outra")

    ids: dict[str, int] = {}
    with Session(dono, expire_on_commit=False) as db, db.begin():
        for nome, area, capacidade, status in [
            ("Parecida", 5000, "60000", STATUS_CONSULTAVEIS[0]),
            ("Distante", 900, "5000", STATUS_CONSULTAVEIS[0]),
            ("Sem revisão", 3500, "60000", "pendente"),
        ]:
            o = Obra(empresa_id=empresa_id, nome=nome, tipologia=TIPOLOGIA, uf="MT", area_m2=area)
            db.add(o)
            db.flush()
            ids[nome] = o.id
            doc = Documento(
                empresa_id=empresa_id,
                obra_id=o.id,
                nome_arquivo="memorial.pdf",
                s3_key=uuid.uuid4().hex,
                sha256=uuid.uuid4().hex,
                status=StatusDocumento.CONCLUIDO,
            )
            db.add(doc)
            db.flush()
            db.add(
                CampoExtraido(
                    empresa_id=empresa_id,
                    obra_id=o.id,
                    documento_id=doc.id,
                    campo="capacidade",
                    valor=capacidade,
                    status=status,
                )
            )
        silo = Obra(empresa_id=empresa_id, nome="Silo", tipologia="Silo metálico", area_m2=4800)
        db.add(silo)
        db.flush()
        ids["Silo"] = silo.id

    # Meilisearch falso: devolve só ids. Inclui o Silo (outra tipologia) e um id inexistente,
    # que o Postgres tem de descartar; "Distante" fica de fora do pré-filtro.
    chamadas = []

    def meili_falso(_meili, metodo, caminho, dados=None):
        chamadas.append((caminho, dados))
        hits = [ids["Parecida"], ids["Sem revisão"], ids["Silo"], 2**31 - 1]
        return {"hits": [{"id": i} for i in hits]}

    monkeypatch.setattr(Meili, "requisicao", meili_falso)
    resp = client.post("/planejamento/semelhantes", json=payload, headers=headers)
    assert resp.status_code == 200, resp.text
    caminho, consulta = chamadas[-1]
    assert caminho.endswith("_obras/search")
    assert consulta["attributesToRetrieve"] == ["id"]
    # Menos de 5 obras em todas as faixas: a última consulta é a tipologia inteira.
    assert chamadas[0][1]["q"] == TIPOLOGIA  # tipologia é texto livre, não filtro exato
    assert chamadas[0][1]["filter"][1:] == [
        "area 4363.6364 TO 5280",
        "capacidade 54545.4545 TO 66000",
    ]
    # Menos de 5 com a tipologia: a última busca abre para todas as obras da empresa.
    assert (consulta["q"], consulta["filter"]) == ("", [f'empresa_id = "{empresa_id}"'])
    nomes = [s["obra"]["nome"] for s in resp.json()["semelhantes"]]
    assert nomes[0] == "Parecida" and set(nomes) == {"Parecida", "Sem revisão", "Silo"}
    assert resp.json()["fator_faixa"] is None

    def meili_com_tudo(_meili, metodo, caminho, dados=None):
        return {"hits": [{"id": i} for i in ids.values()]}

    monkeypatch.setattr(Meili, "requisicao", meili_com_tudo)
    resp = client.post("/planejamento/semelhantes", json=payload, headers=headers)
    assert resp.status_code == 200, resp.text
    semelhantes = resp.json()["semelhantes"]
    assert [s["obra"]["nome"] for s in semelhantes][0] == "Parecida"
    assert {s["obra"]["nome"] for s in semelhantes} == {
        "Parecida",
        "Sem revisão",
        "Distante",
        "Silo",
    }
    assert semelhantes[0]["obra"]["capacidade"] == "60000"
    # Capacidade não revisada não é usada: aparece como ausente, não como valor.
    sem_revisao = next(s for s in semelhantes if s["obra"]["nome"] == "Sem revisão")
    assert sem_revisao["obra"]["capacidade"] is None
    assert sem_revisao["ausentes"] == ["Capacidade"]
    assert {c["campo"] for c in semelhantes[0]["comparados"]} == {"Área construída", "Capacidade"}

    # Outra empresa não vê as obras desta.
    resp = client.post("/planejamento/semelhantes", json=payload, headers=outra)
    assert resp.json() == {"semelhantes": [], "fator_faixa": None}

    def indisponivel(*args, **kwargs):
        raise MeiliErro("fora do ar")

    monkeypatch.setattr(Meili, "requisicao", indisponivel)
    resp = client.post("/planejamento/semelhantes", json=payload, headers=headers)
    assert resp.status_code == 503

    invalidos = [
        {},
        {"tipologia": ""},
        {"tipologia": "x", "area": -1},
        {"tipologia": "x", "uf": "mt"},
    ]
    for invalido in invalidos:
        resp = client.post("/planejamento/semelhantes", json=invalido, headers=headers)
        assert resp.status_code == 422, invalido


def test_filtro_do_meili_escapa_aspas():
    assert _texto_do_filtro('Silo "A" \\ B') == '"Silo \\"A\\" \\\\ B"'


def _meili_com_medidas(obras: dict[int, dict[str, float]], chamadas: list):
    """Meilisearch falso que aplica as faixas `campo a TO b` (obra sem o campo fica de fora)."""

    def requisicao(_meili, metodo, caminho, dados=None):
        faixas = [f.split() for f in dados["filter"] if " TO " in f]
        chamadas.append(faixas)
        hits = [
            i
            for i, medidas in obras.items()
            if all(c in medidas and float(a) <= medidas[c] <= float(b) for c, a, _, b in faixas)
        ]
        return {"hits": [{"id": i} for i in hits]}

    return requisicao


def test_faixa_abre_ate_juntar_5_obras(monkeypatch):
    # Parede de 1 m, mas o acervo só tem 10, 20, 30... a faixa abre até o fator 30.
    obras = {i: {"altura": 10.0 * i} for i in range(1, 9)}
    chamadas: list = []
    monkeypatch.setattr(Meili, "requisicao", _meili_com_medidas(obras, chamadas))
    ids, fator = ids_de_obras_candidatas(uuid.uuid4(), TIPOLOGIA, {"altura": 1.0})
    # 30× (0,03 a 30 m) só junta 3: a última consulta é a tipologia inteira, sem faixa.
    assert (sorted(ids), fator) == (list(obras), None)
    assert chamadas[-1] == []

    ids, fator = ids_de_obras_candidatas(uuid.uuid4(), TIPOLOGIA, {"altura": 25.0})
    assert len(ids) >= MINIMO_CANDIDATAS and fator == 3  # 8,33 a 75 m: 10..70
    assert sorted(ids) == [1, 2, 3, 4, 5, 6, 7]


def test_valor_exato_nao_e_exigido(monkeypatch):
    obras = {i: {"area": a} for i, a in enumerate([4000, 4500, 5200, 6000, 7400, 20000], 1)}
    chamadas: list = []
    monkeypatch.setattr(Meili, "requisicao", _meili_com_medidas(obras, chamadas))
    ids, fator = ids_de_obras_candidatas(uuid.uuid4(), TIPOLOGIA, {"area": 5000.0})
    assert fator == 1.5 and sorted(ids) == [1, 2, 3, 4, 5]
    # 3 sondagens até juntar 5; a 4ª consulta busca de fato com a faixa escolhida.
    assert [c[0][1:] for c in chamadas] == [
        ["4545.4545", "TO", "5500"],
        ["4000", "TO", "6250"],
        ["3333.3333", "TO", "7500"],
        ["3333.3333", "TO", "7500"],
    ]


def test_sem_medida_nao_filtra_faixa(monkeypatch):
    chamadas: list = []
    monkeypatch.setattr(Meili, "requisicao", _meili_com_medidas({1: {}}, chamadas))
    assert ids_de_obras_candidatas(uuid.uuid4(), TIPOLOGIA, {}) == ([1], None)
    assert chamadas == [[], []]  # tipologia (menos de 5) e depois a empresa inteira, sem faixa


def test_fundacao_compara_por_palavras():
    from app.services.semelhanca import mesma_categoria

    assert mesma_categoria("fundacao", "Hélice Contínua", "Estaca hélice contínua")
    assert mesma_categoria("fundacao", "estaca HELICE continua", "Estaca hélice contínua")
    assert not mesma_categoria("fundacao", "Trado Mecânico", "Estaca hélice contínua")
    assert not mesma_categoria("fundacao", "Sapata isolada", "Radier")
    assert mesma_categoria("uf", "MT", "MT") and not mesma_categoria("uf", "MT", "mt")
