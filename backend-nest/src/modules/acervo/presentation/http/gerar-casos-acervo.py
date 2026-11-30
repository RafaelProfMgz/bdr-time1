"""Gera acervo.casos.ts a partir das respostas do backend legado (FastAPI + Pydantic).

Uso, na raiz do repositório:
  cd backend && PYTHONPATH=. uv run python \
    ../backend-nest/src/modules/acervo/presentation/http/gerar-casos-acervo.py \
    > ../backend-nest/src/modules/acervo/presentation/http/acervo.casos.ts

Os modelos `RevisaoPreco` e `NovoFornecedor` e o tipo `IdInteiro` são os reais do legado. As rotas
repetem as assinaturas de `app/api/historico.py` sem as dependências de banco e de permissão.
Cada caso 200 de corpo traz `aceito`: o que o Pydantic entregou ao serviço, com Decimal em texto.
Os 422 de `fornecedor_id` malformado ficam de fora: o legado inclui a mensagem do parser Rust de UUID.
"""

import json
from typing import Annotated
from uuid import UUID

from fastapi import FastAPI, Query
from fastapi.testclient import TestClient

from app.api.historico import IdInteiro
from app.schemas.historico import NovoFornecedor, RevisaoPreco

app = FastAPI()


@app.get("/precos")
def listar_precos(
    busca: Annotated[str | None, Query(max_length=120)] = None,
    categoria: Annotated[str | None, Query(max_length=40)] = None,
    limite: Annotated[int, Query(ge=1, le=500)] = 100,
    deslocamento: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
):
    return {}


@app.get("/precos/{preco_id}")
def detalhar_preco(preco_id: IdInteiro):
    return {}


@app.post("/precos/{preco_id}/revisao")
def revisar_preco(preco_id: IdInteiro, revisao: RevisaoPreco):
    return revisao.model_dump(mode="json")


@app.post("/fornecedores")
def criar_fornecedor(novo: NovoFornecedor):
    return novo.model_dump(mode="json")


@app.get("/fornecedores/{fornecedor_id}")
def detalhar_fornecedor(fornecedor_id: UUID):
    return {}


cliente = TestClient(app, raise_server_exceptions=False)
casos = []
CABECALHO = {"content-type": "application/json"}


def registrar(nome, metodo, url, resposta, corpo=None):
    assert resposta.headers["content-type"].startswith("application/json"), (nome, resposta.status_code)
    saida = resposta.json()
    caso = dict(nome=nome, metodo=metodo, url=url, status=resposta.status_code,
                detail=saida.get("detail") if resposta.status_code == 422 else None)
    if corpo is not None:
        caso["corpo"] = corpo
    if resposta.status_code == 200 and metodo == "POST":
        caso["aceito"] = saida
    casos.append(caso)


def post(nome, url, texto):
    registrar(nome, "POST", url, cliente.post(url, content=texto.encode(), headers=CABECALHO), texto)


def get(nome, url):
    registrar(nome, "GET", url, cliente.get(url))


def revisao(nome, corpo, preco_id="5"):
    post(nome, f"/precos/{preco_id}/revisao", json.dumps(corpo, ensure_ascii=False))


def correcao(nome, **campos):
    revisao(nome, {"acao": "corrigir", "justificativa": "Conferido", "correcao": campos})


def preco(nome, literal):
    """`literal` é o texto JSON do valor, para controlar se o número chega como int, float ou texto."""
    post(nome, "/precos/5/revisao",
         '{"acao": "corrigir", "justificativa": "Conferido", "correcao": {"preco_unitario": %s}}' % literal)


revisao("aprovar sem justificativa", {"acao": "aprovar"})
revisao("acao ausente", {})
revisao("acao inválida", {"acao": "apagar"})
revisao("acao maiúscula", {"acao": "APROVAR"})
revisao("acao nula", {"acao": None})
revisao("acao número", {"acao": 1})
revisao("acao lista", {"acao": ["aprovar"]})
revisao("campo extra é ignorado", {"acao": "aprovar", "extra": 1})
post("corpo lista", "/precos/5/revisao", "[]")
post("corpo texto", "/precos/5/revisao", '"aprovar"')
post("corpo nulo", "/precos/5/revisao", "null")
revisao("justificativa curta", {"acao": "rejeitar", "justificativa": "abcd"})
revisao("justificativa curta após aparar", {"acao": "rejeitar", "justificativa": "  abcd  "})
revisao("justificativa só espaços", {"acao": "rejeitar", "justificativa": "     "})
revisao("justificativa com 5 aceita", {"acao": "rejeitar", "justificativa": "abcde"})
revisao("justificativa aparada aceita", {"acao": "rejeitar", "justificativa": "  abcde  "})
revisao("justificativa longa", {"acao": "rejeitar", "justificativa": "x" * 501})
revisao("justificativa com 500 aceita", {"acao": "rejeitar", "justificativa": "x" * 500})
revisao("justificativa longa com acento", {"acao": "rejeitar", "justificativa": "é" * 501})
revisao("justificativa número", {"acao": "rejeitar", "justificativa": 12345})
revisao("justificativa lista", {"acao": "rejeitar", "justificativa": ["abcde"]})
revisao("justificativa booleano", {"acao": "rejeitar", "justificativa": True})
revisao("justificativa nula aceita", {"acao": "aprovar", "justificativa": None})
revisao("correcao texto", {"acao": "corrigir", "justificativa": "Conferido", "correcao": "x"})
revisao("correcao lista", {"acao": "corrigir", "justificativa": "Conferido", "correcao": []})
revisao("correcao número", {"acao": "corrigir", "justificativa": "Conferido", "correcao": 1})
revisao("correcao nula aceita", {"acao": "corrigir", "justificativa": "Conferido", "correcao": None})
revisao("correcao vazia aceita", {"acao": "corrigir", "justificativa": "Conferido", "correcao": {}})

correcao("descricao só espaços", descricao="   ")
correcao("descricao vazia", descricao="")
correcao("descricao longa", descricao="x" * 2001)
correcao("descricao com 2000 aceita", descricao="x" * 2000)
correcao("descricao aparada aceita", descricao="  Cimento  ")
correcao("descricao número", descricao=5)
correcao("descricao booleano", descricao=True)
correcao("descricao lista", descricao=["a"])
correcao("descricao nula aceita", descricao=None)
correcao("unidade longa", unidade="x" * 21)
correcao("unidade com 20 aceita", unidade="x" * 20)
correcao("unidade vazia aceita", unidade="")
correcao("unidade aparada aceita", unidade="  kg ")
correcao("unidade número", unidade=5)
correcao("unidade nula aceita", unidade=None)
correcao("centro_custo_codigo longo", centro_custo_codigo="x" * 21)
correcao("centro_custo_codigo número", centro_custo_codigo=102)
correcao("centro_custo_codigo vazio aceito", centro_custo_codigo="")
correcao("centro_custo_codigo aceito", centro_custo_codigo="102")
correcao("vários campos inválidos", descricao="  ", unidade="x" * 21, preco_unitario=-1, centro_custo_codigo=3)

for nome, literal in [
    ("negativo", "-1"),
    ("negativo fracionário", "-0.5"),
    ("negativo em texto", '"-1"'),
    ("menos zero em texto", '"-0"'),
    ("menos zero fracionário", "-0.0"),
    ("zero", "0"),
    ("zero em texto", '"0"'),
    ("no limite inteiro", "10000000000000"),
    ("no limite em notação científica", "1e13"),
    ("no limite em texto", '"10000000000000"'),
    ("no limite em texto científico", '"1e13"'),
    ("acima do limite", "10000000000001"),
    ("acima do limite em texto", '"20000000000000.5"'),
    ("muito acima do limite em texto", '"1e999"'),
    ("logo abaixo do limite em texto", '"9999999999999.9999"'),
    ("logo abaixo do limite em número", "9999999999999.9999"),
    ("texto", '"abc"'),
    ("texto vazio", '""'),
    ("texto só espaços", '"   "'),
    ("texto hexadecimal", '"0x1"'),
    ("texto com vírgula", '"1,5"'),
    ("texto com dois pontos", '"1.2.3"'),
    ("texto só com sinal", '"-"'),
    ("texto só com ponto", '"."'),
    ("expoente sem dígitos", '"1e"'),
    ("booleano verdadeiro", "true"),
    ("booleano falso", "false"),
    ("lista", "[1]"),
    ("lista vazia", "[]"),
    ("objeto", "{}"),
    ("nulo aceito", "null"),
    ("NaN em texto", '"NaN"'),
    ("nan minúsculo em texto", '"nan"'),
    ("Infinity em texto", '"Infinity"'),
    ("inf em texto", '"inf"'),
    ("-Infinity em texto", '"-Infinity"'),
    ("inteiro", "100"),
    ("inteiro em texto", '"100"'),
    ("texto com ponto zero", '"100.0"'),
    ("texto com zeros à direita", '"12.50"'),
    ("texto com espaços", '"  12.50 "'),
    ("texto com sublinhado", '"1_000"'),
    ("texto com sinal de mais", '"+5"'),
    ("texto sem parte inteira", '".5"'),
    ("texto sem parte fracionária", '"5."'),
    ("texto com zeros à esquerda", '"00012.5"'),
    ("texto com expoente", '"1e3"'),
    ("texto com expoente maiúsculo", '"1E3"'),
    ("texto com expoente e sinal", '"1.5e+2"'),
    ("texto com expoente negativo", '"1e-7"'),
    ("texto com expoente negativo e zeros", '"25e-2"'),
    ("texto zero com expoente", '"0e5"'),
    ("texto zero com escala", '"0.000"'),
    ("texto com mais de quatro casas", '"12.345678"'),
    ("texto com oito casas", '"0.00000001"'),
    ("texto com seis casas", '"0.000001"'),
    ("texto com sete casas", '"0.0000001"'),
    ("número com mais de quatro casas", "12.345678"),
    ("número fracionário", "12.5"),
    ("número com expoente", "1e-7"),
    ("número pequeno", "0.00001"),
    ("número com muitas casas", "0.1234567890123456"),
    ("número flutuante inteiro", "100.0"),
    ("número com expoente inteiro", "1e3"),
]:
    preco(f"preco_unitario {nome}", literal)

for nome, corpo in [
    ("razao_social ausente", {}),
    ("razao_social curta", {"razao_social": "x"}),
    ("razao_social só espaços", {"razao_social": "   "}),
    ("razao_social aparada curta", {"razao_social": " x "}),
    ("razao_social longa", {"razao_social": "x" * 201}),
    ("razao_social com 200 aceita", {"razao_social": "x" * 200}),
    ("razao_social com acento longa", {"razao_social": "é" * 201}),
    ("razao_social número", {"razao_social": 12}),
    ("razao_social nula", {"razao_social": None}),
    ("razao_social lista", {"razao_social": ["Aço"]}),
    ("razao_social aparada aceita", {"razao_social": "  Aço Ltda "}),
    ("nome_fantasia longo", {"razao_social": "Aço", "nome_fantasia": "x" * 201}),
    ("nome_fantasia número", {"razao_social": "Aço", "nome_fantasia": 1}),
    ("nome_fantasia nulo aceito", {"razao_social": "Aço", "nome_fantasia": None}),
    ("cnpj longo", {"razao_social": "Aço", "cnpj": "1" * 19}),
    ("cnpj com 18 aceito", {"razao_social": "Aço", "cnpj": "11.222.333/0001-81"}),
    ("cnpj número", {"razao_social": "Aço", "cnpj": 11222333000181}),
    ("contato longo", {"razao_social": "Aço", "contato": "c" * 121}),
    ("contato lista", {"razao_social": "Aço", "contato": []}),
    ("email sem arroba", {"razao_social": "Aço", "email": "semarroba"}),
    ("email sem ponto", {"razao_social": "Aço", "email": "a@b"}),
    ("email com espaço", {"razao_social": "Aço", "email": "a b@c.co"}),
    ("email vazio", {"razao_social": "Aço", "email": ""}),
    ("email longo", {"razao_social": "Aço", "email": "a" * 320 + "@b.co"}),
    ("email longo e inválido", {"razao_social": "Aço", "email": "a" * 321}),
    ("email número", {"razao_social": "Aço", "email": 5}),
    ("email aparado aceito", {"razao_social": "Aço", "email": "  a@b.co "}),
    ("email maiúsculo aceito", {"razao_social": "Aço", "email": "A@B.CO"}),
    ("telefone longo", {"razao_social": "Aço", "telefone": "1" * 31}),
    ("telefone número", {"razao_social": "Aço", "telefone": 1199999999}),
    ("cidade longa", {"razao_social": "Aço", "cidade": "c" * 121}),
    ("cidade booleano", {"razao_social": "Aço", "cidade": False}),
    ("uf inexistente", {"razao_social": "Aço", "uf": "XX"}),
    ("uf minúscula", {"razao_social": "Aço", "uf": "mg"}),
    ("uf com espaço", {"razao_social": "Aço", "uf": " MG "}),
    ("uf vazia", {"razao_social": "Aço", "uf": ""}),
    ("uf número", {"razao_social": "Aço", "uf": 31}),
    ("uf lista", {"razao_social": "Aço", "uf": ["MG"]}),
    ("uf nula aceita", {"razao_social": "Aço", "uf": None}),
    ("uf aceita", {"razao_social": "Aço", "uf": "MG"}),
    ("vários campos inválidos", {"razao_social": "x", "cnpj": "1" * 19, "email": "a", "uf": "XX", "telefone": 1}),
    ("corpo completo aceito", {
        "razao_social": " Aço Ltda ", "nome_fantasia": "Aço", "cnpj": "11.222.333/0001-81", "contato": "Ana",
        "email": "a@b.co", "telefone": "3133334444", "cidade": "Contagem", "uf": "MG",
    }),
]:
    post(nome, "/fornecedores", json.dumps(corpo, ensure_ascii=False))
post("fornecedor corpo lista", "/fornecedores", "[]")
post("fornecedor corpo texto", "/fornecedores", '"x"')
post("fornecedor corpo nulo", "/fornecedores", "null")

for id_ in ["0", "-1", "abc", "1.5", "1.0", "1.00", "1_0", "1__0", "_1", "1_", "+5", "-0", " 5", "00005", "5e0",
            "٥", "9223372036854775807", "9223372036854775808", "99999999999999999999999", "5", "0.0", "-5.0"]:
    revisao(f"revisao com preco_id {id_!r}", {"acao": "aprovar"}, id_.replace(" ", "%20"))
    get(f"detalhe com preco_id {id_!r}", f"/precos/{id_.replace(' ', '%20')}")

for consulta in [
    "limite=0", "limite=1", "limite=500", "limite=501", "limite=-1", "limite=x", "limite=", "limite=1.5", "limite=1.0",
    "limite=1_0", "limite=%2B5", "limite=%205", "limite=99999999999999999999", "limite=1&limite=0", "limite=0&limite=1",
    "deslocamento=0", "deslocamento=-1", "deslocamento=1000000", "deslocamento=1000001", "deslocamento=x",
    "deslocamento=", "deslocamento=2.5",
    "busca=" + "a" * 120, "busca=" + "a" * 121, "busca=" + "é" * 121, "busca=", "busca=a&busca=" + "a" * 121,
    "categoria=" + "a" * 40, "categoria=" + "a" * 41, "categoria=",
    "limite=0&deslocamento=-1&busca=" + "a" * 121 + "&categoria=" + "a" * 41,
    "limite=x&deslocamento=x", "",
]:
    get(f"listar precos com {consulta!r}", f"/precos?{consulta}" if consulta else "/precos")

for id_ in ["763c42aa-7b26-4bea-bd65-c1be5d4813c6", "763C42AA-7B26-4BEA-BD65-C1BE5D4813C6",
            "763c42aa7b264beabd65c1be5d4813c6", "{763c42aa-7b26-4bea-bd65-c1be5d4813c6}",
            "urn:uuid:763c42aa-7b26-4bea-bd65-c1be5d4813c6"]:
    get(f"detalhe de fornecedor com id {id_!r}", f"/fornecedores/{id_}")

print("export type Caso = {")
print("  nome: string; metodo: \"GET\" | \"POST\"; url: string; status: number; detail: unknown; corpo?: string;")
print("  aceito?: unknown;")
print("};\n")
print("export const casos: Caso[] = [")
for caso in casos:
    print("  " + json.dumps(caso, ensure_ascii=False) + ",")
print("];")
