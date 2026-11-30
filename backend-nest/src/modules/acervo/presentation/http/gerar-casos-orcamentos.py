"""Gera orcamentos.casos.ts a partir das respostas do backend legado (FastAPI + Pydantic).

Uso, na raiz do repositório:
  cd backend && PYTHONPATH=. uv run python \
    ../backend-nest/src/modules/acervo/presentation/http/gerar-casos-orcamentos.py \
    > ../backend-nest/src/modules/acervo/presentation/http/orcamentos.casos.ts

Os modelos `OrcamentoNovo`, `OrcamentoEdicao`, `ItemManual` e `ItemEdicao` são os reais do legado. As rotas
repetem as assinaturas de `app/api/acervo.py` sem as dependências de banco e de permissão.
Cada caso aceito traz `aceito`: o que o Pydantic entregou ao serviço, com Decimal em texto e só as chaves enviadas
nos modelos de edição. Corpos com milhares de itens são montados por `receita` (`campo` repetido `vezes` vezes)
e o `input` repetido na resposta, quando grande, é trocado por "@omitido@".
"""

import json
import re
from uuid import UUID

from fastapi import FastAPI, Response
from fastapi.testclient import TestClient

from app.schemas.acervo import ItemEdicao, ItemManual, OrcamentoEdicao, OrcamentoNovo

app = FastAPI()


@app.post("/orcamentos")
def criar(dados: OrcamentoNovo):
    return dados.model_dump(mode="json")


@app.patch("/orcamentos/{orcamento_id}")
def editar(orcamento_id: UUID, dados: OrcamentoEdicao):
    return {"id": str(orcamento_id), "dados": dados.model_dump(mode="json", exclude_unset=True)}


@app.post("/orcamentos/{orcamento_id}/itens")
def adicionar(orcamento_id: UUID, dados: ItemManual):
    return {"id": str(orcamento_id), "dados": dados.model_dump(mode="json")}


@app.patch("/orcamentos/{orcamento_id}/itens/{item_id}")
def editar_item(orcamento_id: UUID, item_id: UUID, dados: ItemEdicao):
    return {
        "id": str(orcamento_id),
        "item": str(item_id),
        "dados": dados.model_dump(mode="json", exclude_unset=True),
    }


@app.delete("/orcamentos/{orcamento_id}/itens/{item_id}", status_code=204)
def remover(orcamento_id: UUID, item_id: UUID):
    return Response(status_code=204)


cliente = TestClient(app, raise_server_exceptions=False)
casos = []
CABECALHO = {"content-type": "application/json"}
ORC = "763c42aa-7b26-4bea-bd65-c1be5d4813c6"
ITEM = "9d1f2c3e-4a5b-4c6d-8e7f-0a1b2c3d4e5f"


def R(caractere, vezes):
    """Texto longo: o corpo guardado leva `@rep:c:n@` e o envio ao legado expande."""
    return f"@rep:{caractere}:{vezes}@"


def expandir(texto):
    return re.sub(r"@rep:(.):(\d+)@", lambda m: m.group(1) * int(m.group(2)), texto)


def comprimir(valor):
    """Repetições de um só caractere com mais de 200 posições viram `@rep:c:n@`, como no teste."""
    if isinstance(valor, str):
        return R(valor[0], len(valor)) if len(valor) > 200 and len(set(valor)) == 1 else valor
    if isinstance(valor, list):
        return [comprimir(v) for v in valor]
    if isinstance(valor, dict):
        return {k: comprimir(v) for k, v in valor.items()}
    return valor


def compacto(detail):
    saida = []
    for erro in map(comprimir, detail):
        grande = len(json.dumps(erro.get("input"), ensure_ascii=False, separators=(",", ":"))) > 2000
        saida.append({**erro, "input": "@omitido@"} if grande else erro)
    return saida


def registrar(nome, metodo, url, resposta, corpo=None, receita=None):
    saida = resposta.json() if resposta.content else None
    caso = dict(
        nome=nome,
        metodo=metodo,
        url=url,
        status=resposta.status_code,
        detail=compacto(saida["detail"]) if resposta.status_code == 422 else None,
    )
    if corpo is not None:
        caso["corpo"] = corpo
    if receita is not None:
        caso["receita"] = receita
    if resposta.status_code == 200:
        caso["aceito"] = comprimir(saida)
    casos.append(caso)


def enviar(nome, metodo, url, texto=None, receita=None):
    if texto is None:
        resposta = cliente.request(metodo, url)
    else:
        resposta = cliente.request(metodo, url, content=expandir(texto).encode(), headers=CABECALHO)
    registrar(nome, metodo, url, resposta, texto, receita)


def corpo(nome, metodo, url, valor):
    enviar(nome, metodo, url, json.dumps(valor, ensure_ascii=False))


def grande(nome, base, campo, vezes, modelo):
    receita = {"base": base, "campo": campo, "vezes": vezes, "modelo": modelo}
    texto = json.dumps({**base, campo: [modelo] * vezes}, ensure_ascii=False)
    enviar(nome, "POST", "/orcamentos", texto, receita)
    casos[-1].pop("corpo", None)


def item(**campos):
    base = dict(
        descricao="Concreto", unidade="m³", quantidade="10", estatistica_quantidade="mediana", n_obras=3,
    )
    return {**base, **campos}


def novo(**campos):
    base = dict(titulo="Galpão", pedido_texto="Pedido", itens=[item()])
    return {**base, **campos}


def sem(base, *chaves):
    return {k: v for k, v in base.items() if k not in chaves}


# ---- OrcamentoNovo -------------------------------------------------------------------------------------------
POST = "/orcamentos"
enviar("sem corpo", "POST", POST)
for nome, texto in [("corpo lista", "[]"), ("corpo texto", '"x"'), ("corpo nulo", "null"), ("corpo número", "5"),
                    ("corpo vazio", "{}"), ("json inválido", "{"), ("campo extra é ignorado", json.dumps(novo(extra=1)))]:
    enviar(nome, "POST", POST, texto)

for nome, valor in [
    ("titulo ausente", sem(novo(), "titulo")), ("titulo vazio", novo(titulo="")), ("titulo só espaços", novo(titulo="   ")),
    ("titulo com 200", novo(titulo="x" * 200)), ("titulo com 201", novo(titulo="x" * 201)),
    ("titulo com 201 acentos", novo(titulo="é" * 201)), ("titulo com 201 emojis", novo(titulo="😀" * 201)),
    ("titulo com 200 emojis", novo(titulo="😀" * 200)),
    ("titulo número", novo(titulo=5)), ("titulo nulo", novo(titulo=None)), ("titulo lista", novo(titulo=["a"])),
    ("titulo booleano", novo(titulo=True)), ("titulo aparado", novo(titulo="  Galpão  ")),
    ("titulo com NEL", novo(titulo="\x85Galpão\x85")), ("titulo com BOM", novo(titulo="\ufeffGalpão")),
    ("titulo com FS", novo(titulo="\x1cGalpão\x1c")), ("titulo com espaço ideográfico", novo(titulo="\u3000Galpão\u3000")),
    ("titulo com espaço de largura zero", novo(titulo="\u200bGalpão")), ("titulo só NEL", novo(titulo="\x85")),
    ("titulo só FS", novo(titulo="\x1c")), ("titulo 201 após aparar", novo(titulo=" " + "x" * 201 + " ")),
    ("titulo 200 após aparar", novo(titulo=" " + "x" * 200 + " ")),
    ("pedido_texto ausente", sem(novo(), "pedido_texto")), ("pedido_texto vazio aceito", novo(pedido_texto="")),
    ("pedido_texto com 20000", novo(pedido_texto=R("x", 20000))), ("pedido_texto com 20001", novo(pedido_texto=R("x", 20001))),
    ("pedido_texto número", novo(pedido_texto=1)), ("pedido_texto nulo", novo(pedido_texto=None)),
    ("pedido_texto não é aparado", novo(pedido_texto="  x  ")),
    ("pedido_md nulo", novo(pedido_md=None)), ("pedido_md texto", novo(pedido_md="# x")),
    ("pedido_md com 20001", novo(pedido_md=R("x", 20001))), ("pedido_md número", novo(pedido_md=3)),
    ("referencias nulo", novo(referencias=None)), ("referencias texto", novo(referencias="x")),
    ("referencias vazia", novo(referencias=[])), ("referencias objeto", novo(referencias={})),
    ("referencias com 50", novo(referencias=[{"obra_id": i + 1, "similaridade": 50} for i in range(50)])),
    ("referencias com 51", novo(referencias=[{"obra_id": i + 1, "similaridade": 50} for i in range(51)])),
    ("referencias item número", novo(referencias=[1])), ("referencias item texto", novo(referencias=["x"])),
    ("referencias item nulo", novo(referencias=[None])), ("referencias item lista", novo(referencias=[[]])),
    ("referencias item vazio", novo(referencias=[{}])),
    ("referencias repetidas", novo(referencias=[{"obra_id": 1, "similaridade": 10}, {"obra_id": 1, "similaridade": 20}])),
    ("itens ausente", sem(novo(), "itens")), ("itens nulo", novo(itens=None)), ("itens vazio", novo(itens=[])),
    ("itens texto", novo(itens="x")), ("itens objeto", novo(itens={})), ("itens número", novo(itens=5)),
    ("item número", novo(itens=[5])), ("item texto", novo(itens=["x"])), ("item nulo", novo(itens=[None])),
    ("item lista", novo(itens=[[]])), ("item vazio", novo(itens=[{}])),
    ("item válido e inválido", novo(itens=[item(), {}, item(descricao=""), item(n_obras=-1)])),
    ("vários campos inválidos", {"titulo": "", "pedido_texto": 1, "pedido_md": 2, "referencias": [{}],
                                  "itens": [{"descricao": 1}]}),
]:
    corpo(nome, "POST", POST, valor)

for rotulo, campo, valores in [
    ("descricao", "descricao", [("ausente", None), ("vazia", ""), ("só espaços", "  "), ("com 255", "x" * 255),
                                ("com 256", "x" * 256), ("número", 1), ("nula", False), ("aparada", " a "),
                                ("com 256 acentos", "é" * 256), ("com NEL", "\x85a")]),
    ("unidade", "unidade", [("ausente", None), ("vazia aceita", ""), ("só espaços aceita", "   "), ("com 20", "x" * 20),
                            ("com 21", "x" * 21), ("número", 1), ("aparada", " m² "), ("com 21 acentos", "²" * 21)]),
    ("quantidade", "quantidade", [
        ("ausente", None), ("negativa", -1), ("negativa em texto", "-1"), ("menos zero", "-0"), ("zero", 0),
        ("texto", "abc"), ("vazia", ""), ("só espaços", "  "), ("12 inteiros e 4 casas", "123456789012.1234"),
        ("13 inteiros", "1234567890123"), ("13 inteiros com casas", "1234567890123.1"),
        ("5 casas", "1.12345"), ("5 casas número", 1.12345), ("5 casas zeros", "1.12340"),
        ("17 dígitos", "12345678901234567"), ("16 dígitos", "1234567890123456"),
        ("booleano", True), ("lista", []), ("objeto", {}), ("nula", "@nulo@"), ("expoente", "1e3"),
        ("expoente número", 1e3), ("expoente grande", "1e20"), ("expoente negativo", "1e-5"),
        ("expoente negativo aceito", "1e-4"), ("sublinhado", "1_000"), ("vírgula", "1,5"), ("sinal de mais", "+5"),
        ("sem parte inteira", ".5"), ("sem fração", "5."), ("NaN", "NaN"), ("Infinity", "Infinity"),
        ("-Infinity", "-Infinity"), ("inf", "inf"), ("número decimal", 12.5), ("número inteiro", 7),
        ("número minúsculo", 0.0001), ("número muito minúsculo", 0.00001), ("zeros à esquerda", "00012.5"),
        ("espaços", " 12.5 "), ("dígitos árabes", "١٢"), ("0.000", "0.000"), ("enorme", 1e30),
    ]),
    ("custo_unitario", "custo_unitario", [
        ("nulo", "@nulo@"), ("negativo", -0.5), ("negativo em texto", "-0.5"), ("texto", "x"),
        ("5 casas", "1.12345"), ("13 inteiros", "1234567890123"), ("aceito", "123.4567"), ("zero", 0),
        ("booleano", False), ("lista", [1]), ("vazio", ""), ("número", 1.25), ("expoente", "1e2"),
    ]),
    ("estatistica_quantidade", "estatistica_quantidade", [
        ("ausente", None), ("manual", "manual"), ("maiúscula", "MEDIA"), ("nula", "@nulo@"), ("número", 1),
        ("moda", "moda"), ("media", "media"), ("lista", ["media"]), ("com espaço", " media"),
    ]),
    ("estatistica_custo", "estatistica_custo", [
        ("nula", "@nulo@"), ("inválida", "x"), ("moda", "moda"), ("manual", "manual"), ("número", 1),
        ("maiúscula", "Media"),
    ]),
    ("ajustado", "ajustado", [
        ("verdadeiro", True), ("falso", False), ("nulo", "@nulo@"), ("texto sim", "yes"), ("texto true", "true"),
        ("texto T", "T"), ("texto on", "on"), ("texto 1", "1"), ("texto sim em português", "sim"), ("texto vazio", ""),
        ("um", 1), ("zero", 0), ("dois", 2), ("um decimal", 1.0), ("fração", 0.5), ("lista", []),
        ("texto FALSE", "FALSE"), ("texto n", "n"),
    ]),
    ("n_obras", "n_obras", [
        ("ausente", None), ("negativo", -1), ("zero", 0), ("10000", 10000), ("10001", 10001), ("texto", "5"),
        ("texto inválido", "x"), ("fração", 5.5), ("inteiro decimal", 5.0), ("nulo", "@nulo@"), ("booleano", True),
        ("lista", [1]), ("texto com sinal", "+5"), ("texto com zeros", "05"), ("texto decimal", "5.0"),
        ("texto sublinhado", "1_0"), ("texto vazio", ""), ("enorme", 10**20),
    ]),
    ("origens", "origens", [
        ("vazia", []), ("válida", [1, 2, 3]), ("repetida", [3, 3, 1]), ("texto aceito", ["5"]), ("texto inválido", ["x"]),
        ("fração", [1.5]), ("inteiro decimal", [2.0]), ("booleano", [True]), ("nulo no meio", [1, None, 3]),
        ("nula", "@nulo@"), ("texto", "x"), ("objeto", {}), ("zero e negativo", [0, -5]),
        ("com 500", list(range(1, 501))), ("com 501", list(range(1, 502))), ("com 501 inválidos", ["x"] * 501),
        ("vários inválidos", ["a", 1, "b", 2.5]), ("grande", [2**62, 2**64]),
    ]),
]:
    for nome, valor in valores:
        base = item()
        if valor is None:
            base.pop(campo)
        elif valor == "@nulo@":
            base[campo] = None
        else:
            base[campo] = valor
        corpo(f"item {rotulo} {nome}", "POST", POST, novo(itens=[base]))

for nome, campo, valores in [
    ("obra_id", "obra_id", [("ausente", None), ("zero", 0), ("negativo", -1), ("máximo", 2147483647),
                            ("acima do máximo", 2147483648), ("texto", "5"), ("texto inválido", "x"), ("fração", 5.5),
                            ("inteiro decimal", 5.0), ("nulo", "@nulo@"), ("booleano", True), ("lista", [1])]),
    ("similaridade", "similaridade", [("ausente", None), ("negativa", -1), ("101", 101), ("100", 100), ("zero", 0),
                                      ("texto", "50.5"), ("texto inválido", "abc"), ("nula", "@nulo@"), ("booleano", True),
                                      ("expoente", "1e2"), ("NaN", "NaN"), ("enorme", "1e999"), ("muitas casas", "33.33333333333"),
                                      ("número", 12.345678), ("100.0000001", "100.0000001"), ("espaços", " 5 "),
                                      ("menos zero", "-0"), ("lista", [])]),
]:
    for rotulo, valor in valores:
        base = {"obra_id": 1, "similaridade": 50}
        if valor is None:
            base.pop(campo)
        elif valor == "@nulo@":
            base[campo] = None
        else:
            base[campo] = valor
        corpo(f"referencia {nome} {rotulo}", "POST", POST, novo(referencias=[base]))

grande("itens com 5001", novo(), "itens", 5001, item())
grande("referencias com 51 inválidas", novo(), "referencias", 51, {})

# ---- OrcamentoEdicao -----------------------------------------------------------------------------------------
PATCH = f"/orcamentos/{ORC}"
enviar("edicao sem corpo", "PATCH", PATCH)
for nome, texto in [("edicao corpo lista", "[]"), ("edicao corpo texto", '"x"'), ("edicao corpo nulo", "null"),
                    ("edicao vazia", "{}"), ("edicao extra ignorado", '{"extra": 1}')]:
    enviar(nome, "PATCH", PATCH, texto)
for nome, valor in [
    ("titulo nulo", {"titulo": None}), ("titulo vazio", {"titulo": ""}), ("titulo espaços", {"titulo": "  "}),
    ("titulo aparado", {"titulo": "  Novo  "}), ("titulo 201", {"titulo": "x" * 201}), ("titulo 200", {"titulo": "x" * 200}),
    ("titulo número", {"titulo": 3}), ("titulo lista", {"titulo": []}),
    ("pedido_texto nulo", {"pedido_texto": None}), ("pedido_texto vazio", {"pedido_texto": ""}),
    ("pedido_texto espaços", {"pedido_texto": "   "}), ("pedido_texto aparado", {"pedido_texto": "  a  "}),
    ("pedido_texto 20001", {"pedido_texto": R("x", 20001)}), ("pedido_texto 20000", {"pedido_texto": R("x", 20000)}),
    ("pedido_texto número", {"pedido_texto": 1}),
    ("observacao nula", {"observacao": None}), ("observacao 5001", {"observacao": R("x", 5001)}),
    ("observacao 5000", {"observacao": R("x", 5000)}), ("observacao booleano", {"observacao": True}),
    ("observacao com NEL", {"observacao": "\x85"}),
    ("status nulo", {"status": None}), ("status rascunho", {"status": "rascunho"}), ("status validado", {"status": "validado"}),
    ("status enviado", {"status": "enviado"}), ("status aprovado", {"status": "aprovado"}),
    ("status recusado", {"status": "recusado"}), ("status inválido", {"status": "cancelado"}),
    ("status maiúsculo", {"status": "RASCUNHO"}), ("status número", {"status": 1}), ("status lista", {"status": []}),
    ("status com espaço", {"status": " validado"}),
    ("todos inválidos", {"titulo": "", "pedido_texto": 1, "observacao": 2, "status": "x"}),
    ("todos aceitos", {"titulo": " T ", "pedido_texto": "P", "observacao": "O", "status": "enviado"}),
]:
    corpo(f"edicao {nome}", "PATCH", PATCH, valor)

# ---- ItemManual ----------------------------------------------------------------------------------------------
ITENS = f"/orcamentos/{ORC}/itens"
manual = dict(descricao="Pedreiro", unidade="h", quantidade="2.5")
enviar("manual sem corpo", "POST", ITENS)
for nome, texto in [("manual corpo lista", "[]"), ("manual corpo texto", '"x"'), ("manual corpo nulo", "null"),
                    ("manual vazio", "{}")]:
    enviar(nome, "POST", ITENS, texto)
for nome, valor in [
    ("válido", manual), ("com custo", {**manual, "custo_unitario": "10.5"}), ("custo nulo", {**manual, "custo_unitario": None}),
    ("sem descricao", sem(manual, "descricao")), ("sem unidade", sem(manual, "unidade")),
    ("sem quantidade", sem(manual, "quantidade")), ("descricao vazia", {**manual, "descricao": " "}),
    ("descricao 256", {**manual, "descricao": "x" * 256}), ("unidade 21", {**manual, "unidade": "x" * 21}),
    ("unidade nula", {**manual, "unidade": None}), ("quantidade negativa", {**manual, "quantidade": -1}),
    ("quantidade nula", {**manual, "quantidade": None}), ("quantidade 5 casas", {**manual, "quantidade": "1.00001"}),
    ("custo negativo", {**manual, "custo_unitario": -1}), ("custo 5 casas", {**manual, "custo_unitario": "1.00001"}),
    ("custo texto", {**manual, "custo_unitario": "x"}), ("custo 13 inteiros", {**manual, "custo_unitario": "1234567890123"}),
    ("todos inválidos", {"descricao": "", "unidade": 1, "quantidade": "x", "custo_unitario": -1}),
    ("extras ignorados", {**manual, "estatistica": "moda", "ajustado": True}),
]:
    corpo(f"manual {nome}", "POST", ITENS, valor)

# ---- ItemEdicao ----------------------------------------------------------------------------------------------
PATCH_ITEM = f"/orcamentos/{ORC}/itens/{ITEM}"
enviar("item edicao sem corpo", "PATCH", PATCH_ITEM)
for nome, texto in [("item edicao corpo lista", "[]"), ("item edicao corpo texto", '"x"'),
                    ("item edicao corpo nulo", "null"), ("item edicao vazia", "{}")]:
    enviar(nome, "PATCH", PATCH_ITEM, texto)
for nome, valor in [
    ("descricao nula", {"descricao": None}), ("descricao vazia", {"descricao": ""}), ("descricao espaços", {"descricao": " "}),
    ("descricao 256", {"descricao": "x" * 256}), ("descricao 255", {"descricao": "x" * 255}),
    ("descricao número", {"descricao": 1}), ("descricao aparada", {"descricao": " Aço "}),
    ("unidade nula", {"unidade": None}), ("unidade vazia", {"unidade": ""}), ("unidade 21", {"unidade": "x" * 21}),
    ("unidade aparada", {"unidade": " kg "}), ("unidade número", {"unidade": 1}),
    ("quantidade nula", {"quantidade": None}), ("quantidade zero", {"quantidade": 0}),
    ("quantidade negativa", {"quantidade": -1}), ("quantidade texto", {"quantidade": "3.5"}),
    ("quantidade inválida", {"quantidade": "x"}), ("quantidade 5 casas", {"quantidade": "1.00001"}),
    ("quantidade 13 inteiros", {"quantidade": "1234567890123"}), ("quantidade booleano", {"quantidade": True}),
    ("custo nulo", {"custo_unitario": None}), ("custo zero", {"custo_unitario": 0}), ("custo negativo", {"custo_unitario": -1}),
    ("custo texto", {"custo_unitario": "7.25"}), ("custo inválido", {"custo_unitario": []}),
    ("custo 5 casas", {"custo_unitario": "1.00001"}), ("custo expoente", {"custo_unitario": "1e3"}),
    ("justificativa nula", {"justificativa": None}), ("justificativa vazia", {"justificativa": ""}),
    ("justificativa 2001", {"justificativa": "x" * 2001}), ("justificativa 2000", {"justificativa": "x" * 2000}),
    ("justificativa número", {"justificativa": 1}), ("justificativa com espaços", {"justificativa": "  x  "}),
    ("todos inválidos", {"descricao": "", "unidade": 1, "quantidade": -1, "custo_unitario": "x", "justificativa": 2}),
    ("todos aceitos", {"descricao": "D", "unidade": "u", "quantidade": "1", "custo_unitario": "2", "justificativa": "j"}),
]:
    corpo(f"item edicao {nome}", "PATCH", PATCH_ITEM, valor)

# ---- UUID nos caminhos ---------------------------------------------------------------------------------------
IDS = [
    ORC, ORC.upper(), ORC.replace("-", ""), "{" + ORC + "}", "urn:uuid:" + ORC, "x", "0", "123",
    "0" * 38, "0" * 40, "0" * 44, "0" * 45, "0" * 46, "{" + "0" * 36 + "}", "{" + "0" * 35 + "}", "{" + "0" * 32 + "}",
    "urn:uuid:" + "0" * 36, "urn:uuid:" + "0" * 35, "urn:uuid:" + "0" * 32, "-" * 45, "-" * 46, "-" * 32,
    ORC[:-1], ORC + "a", ORC[:-1] + "g", ORC.replace("-", "", 1), ORC.replace("-", "", 2), ORC.replace("-", "", 3),
    ORC.replace("-", "", 4), "-" + ORC.replace("-", ""), ORC + "-", "{" + ORC, ORC + "}", "URN:UUID:" + ORC,
    "urn:uuid:" + ORC.replace("-", ""), "{" + ORC.replace("-", "") + "}", "é", "763c42aa-7b26-4bea-bd65-c1be5d4813é6",
    "763c42aa7b264beabd65c1be5d4813c", "763c42aa7b264beabd65c1be5d4813c66", "a-b-c-d-e", "----", ORC + "-763c42aa",
    "{" + ORC[:-1] + "}", "{" + ORC + "1}", "urn:uuid:" + ORC[:-1], "urn:uuid:" + ORC + "1", "urn:uuid:x",
    "{x}", "{}", "urn:uuid:", "{" + ORC.replace("-", "") + "1}", "00000000-0000-0000-0000-000000000000",
    "0" * 36, "0" * 35, "0" * 37, "g" * 32, "0" * 31 + "-", "-" * 36, "ａ" * 32, "٣" + ORC[1:],
    ORC.replace("-", "_"), " " + ORC, ORC + " ", "😀", "a😀",
]
from urllib.parse import quote

for id_ in IDS:
    seguro = quote(id_, safe="")
    enviar(f"orcamento_id {id_!r}", "PATCH", f"/orcamentos/{seguro}", "{}")
for id_ in ["x", ORC[:-1], "{" + ORC + "}", "763c42aa7b264beabd65c1be5d4813c6"]:
    seguro = quote(id_, safe="")
    enviar(f"item_id {id_!r}", "PATCH", f"/orcamentos/{ORC}/itens/{seguro}", "{}")
    enviar(f"remover item_id {id_!r}", "DELETE", f"/orcamentos/{ORC}/itens/{seguro}")
    enviar(f"remover orcamento_id {id_!r}", "DELETE", f"/orcamentos/{seguro}/itens/{ITEM}")
enviar("remover válido", "DELETE", f"/orcamentos/{ORC}/itens/{ITEM}")
enviar("remover ambos inválidos", "DELETE", "/orcamentos/x/itens/y")
enviar("adicionar id inválido e sem corpo", "POST", "/orcamentos/x/itens")
enviar("adicionar id inválido e corpo inválido", "POST", "/orcamentos/x/itens", '{"descricao": ""}')
enviar("editar item ids e corpo inválidos", "PATCH", "/orcamentos/x/itens/y", '{"quantidade": -1}')
enviar("editar item sem corpo e ids inválidos", "PATCH", "/orcamentos/x/itens/y")
enviar("editar orcamento id inválido e corpo inválido", "PATCH", "/orcamentos/x", '{"status": "z"}')

print("export type Caso = {")
print("  nome: string; metodo: \"POST\" | \"PATCH\" | \"DELETE\"; url: string; status: number; detail: unknown;")
print("  corpo?: string; receita?: { base: object; campo: string; vezes: number; modelo: object };")
print("  aceito?: unknown;")
print("};\n")
print("export const casos: Caso[] = [")
for caso in casos:
    print("  " + json.dumps(caso, ensure_ascii=False) + ",")
print("];")
