"""Gera pydantic.casos.ts a partir das respostas 422 do backend legado (FastAPI + Pydantic).

Uso, na raiz do repositório:
  cd backend && PYTHONPATH=. uv run python ../backend-nest/src/infra/http/gerar-casos-pydantic.py \
    > ../backend-nest/src/infra/http/pydantic.casos.ts

Os modelos `Probe`, `Filho`, `Decimais`, `Aparado` e as rotas `/q` e `/p/{obra_id}` espelham as classes de
`pydantic.test.ts`. `MembroIn` e `EmpresaIn` são os modelos reais de `app.schemas.acesso`.
"""

import json
import math
from decimal import Decimal
from enum import Enum
from typing import Annotated, Literal

from fastapi import FastAPI, Path, Query, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
from pydantic import BaseModel, Field, StringConstraints

from app.schemas.acesso import EmpresaIn, MembroIn


class Papel(str, Enum):
    admin = "admin"
    comercial = "comercial"


class Filho(BaseModel):
    campo: str = Field(min_length=2)


class Probe(BaseModel):
    nome: str = Field(min_length=2, max_length=10)
    opcional: str | None = Field(default=None, max_length=5)
    quantidade: int = Field(ge=0, le=100)
    posicao: int = Field(gt=0, le=9)
    preco: float
    valor: Decimal = Field(ge=0, max_digits=16, decimal_places=4)
    ativo: bool
    grupo: Literal["admin", "comercial"]
    papel: Papel
    codigo: str = Field(pattern=r"^[0-9]{8}$")
    itens: list[Filho] = Field(min_length=1, max_length=2)
    filho: Filho | None = None
    curto: str = Field(default="a", min_length=1, max_length=1)
    nota: float = Field(default=5, ge=0, le=10)
    fase: Literal["a", "b", "c"] = "a"
    tags: list[str] = Field(default_factory=list, max_length=1)


class Decimais(BaseModel):
    limitado: Decimal = Field(ge=-10, le=10)
    exclusivo: Decimal = Field(default=Decimal(1), gt=0, lt=100)
    digitos: Decimal = Field(default=Decimal(0), max_digits=16, decimal_places=4)


Aparado = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=4)]


class Textos(BaseModel):
    curto: Aparado
    codigo: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[0-9]{3}$")]
    opcional: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)] | None = None


class Consulta(BaseModel):
    limite: int = Field(default=100, ge=1, le=500)
    obrig: int


app = FastAPI()

SANITIZAR = False


def sem_nao_finitos(valor):
    if isinstance(valor, float) and not math.isfinite(valor):
        return "NaN" if math.isnan(valor) else ("Infinity" if valor > 0 else "-Infinity")
    if isinstance(valor, list):
        return [sem_nao_finitos(item) for item in valor]
    if isinstance(valor, dict):
        return {chave: sem_nao_finitos(item) for chave, item in valor.items()}
    return valor


@app.exception_handler(RequestValidationError)
async def validacao(request: Request, exc: RequestValidationError):
    if not SANITIZAR:
        return await request_validation_exception_handler(request, exc)
    return JSONResponse(status_code=422, content={"detail": sem_nao_finitos(exc.errors())})


@app.post("/probe")
def probe(p: Probe):
    return {}


@app.post("/membros")
def membros(p: MembroIn):
    return {}


@app.post("/empresas")
def empresas(p: EmpresaIn):
    return {}


@app.post("/decimais")
def decimais_rota(p: Decimais):
    return {}


@app.post("/textos")
def textos_rota(p: Textos):
    return {}


@app.get("/q")
def q(
    obrig: int,
    limite: Annotated[int, Query(ge=1, le=500)] = 100,
    busca: Annotated[str | None, Query(max_length=5)] = None,
    nota: float = 1.0,
    ativo: bool = False,
    grupo: Literal["a", "b"] = "a",
):
    return {}


@app.get("/qd")
def qd(c: Annotated[Consulta, Query()]):
    return {}


@app.get("/p/{obra_id}")
def p(obra_id: Annotated[int, Path(gt=0, le=2**31 - 1)]):
    return {}


OK = dict(
    nome="abc", quantidade=1, posicao=1, preco=1.5, valor="1.5", ativo=True, grupo="admin",
    papel="admin", codigo="12345678", itens=[{"campo": "ab"}],
)
ENDERECO = dict(
    cep="78455000", logradouro="Avenida das Industrias", numero="100", bairro="Distrito",
    cidade="Lucas do Rio Verde", uf="MT",
)
cliente = TestClient(app, raise_server_exceptions=False)
casos = []


DIVERGENCIA = (
    "O legado devolve 500 text/plain porque o JSONResponse do FastAPI serializa com allow_nan=False. "
    "O Nest devolve 422 no formato Pydantic, com NaN/Infinity/-Infinity do input como texto."
)


def registrar(nome, metodo, url, resposta, corpo=None, divergencia=False):
    assert resposta.headers["content-type"].startswith("application/json"), (nome, resposta.status_code)
    caso = dict(nome=nome, metodo=metodo, url=url, status=resposta.status_code,
                detail=resposta.json().get("detail"))
    if corpo is not None:
        caso["corpo"] = corpo
    if divergencia:
        caso["divergencia"] = DIVERGENCIA
    casos.append(caso)


def probe_json(descricao, /, **alteracoes):
    dados = {k: v for k, v in {**OK, **alteracoes}.items() if v is not ...}
    texto = json.dumps(dados, ensure_ascii=False)
    registrar(descricao, "POST", "/probe", cliente.post("/probe", content=texto.encode(),
              headers={"content-type": "application/json"}), texto)


class Cru(str):
    """Texto JSON inserido sem aspas, para literais que json.dumps não gera (NaN com sufixo, etc.)."""


def valido_com(**alteracoes):
    campos = {k: v for k, v in {**OK, **alteracoes}.items() if v is not ...}
    return "{" + ", ".join(
        f"{json.dumps(k)}: {v if isinstance(v, Cru) else json.dumps(v, ensure_ascii=False)}"
        for k, v in campos.items()
    ) + "}"


def bruto(nome, url, texto):
    global SANITIZAR
    r = cliente.post(url, content=texto.encode(), headers={"content-type": "application/json"})
    if r.status_code == 500:
        SANITIZAR = True
        try:
            r = cliente.post(url, content=texto.encode(), headers={"content-type": "application/json"})
        finally:
            SANITIZAR = False
        assert r.status_code == 422, (nome, r.status_code)
        registrar(nome, "POST", url, r, texto, divergencia=True)
        return
    registrar(nome, "POST", url, r, texto)


def decimais(nome, **campos):
    corpo = "{" + ", ".join(
        f"{json.dumps(k)}: {v if isinstance(v, Cru) else json.dumps(v, ensure_ascii=False)}"
        for k, v in campos.items()
    ) + "}"
    bruto(nome, "/decimais", corpo)


def textos(nome, **alteracoes):
    campos = {k: v for k, v in {"curto": "abc", "codigo": "123", **alteracoes}.items() if v is not ...}
    bruto(nome, "/textos", json.dumps(campos, ensure_ascii=False))


def consulta(nome, url):
    registrar(nome, "GET", url, cliente.get(url))


probe_json("aceita corpo válido")
for campo in OK:
    probe_json(f"{campo} ausente", **{campo: ...})
probe_json("nome curto", nome="a")
probe_json("nome longo", nome="x" * 11)
probe_json("nome longo com acento", nome="é" * 11)
probe_json("nome número", nome=5)
probe_json("nome null", nome=None)
probe_json("nome lista", nome=["a"])
probe_json("opcional longo", opcional="abcdef")
probe_json("opcional número", opcional=3)
probe_json("opcional null aceito", opcional=None)
probe_json("curto vazio", curto="")
probe_json("curto longo", curto="ab")
probe_json("quantidade texto", quantidade="abc")
probe_json("quantidade texto numérico aceito", quantidade="12")
probe_json("quantidade fracionária", quantidade=1.5)
probe_json("quantidade null", quantidade=None)
probe_json("quantidade lista", quantidade=[1])
probe_json("quantidade negativa", quantidade=-1)
probe_json("quantidade acima do limite", quantidade=101)
probe_json("posicao zero", posicao=0)
probe_json("posicao acima do limite", posicao=10)
probe_json("preco texto", preco="abc")
probe_json("preco texto numérico aceito", preco="1.5")
probe_json("preco null", preco=None)
probe_json("preco lista", preco=[1])
probe_json("nota abaixo", nota=-1)
probe_json("nota acima", nota=11)
probe_json("valor texto", valor="abc")
probe_json("valor negativo", valor="-1")
probe_json("valor negativo numérico", valor=-1.5)
probe_json("valor casas demais", valor="1.12345")
probe_json("valor dígitos demais", valor="12345678901234567")
probe_json("valor dígitos inteiros demais", valor="1234567890123.5")
probe_json("valor casas e sinal", valor="-1.12345")
probe_json("valor null", valor=None)
probe_json("valor booleano", valor=True)
probe_json("valor numérico aceito", valor=12.5)
probe_json("ativo texto", ativo="talvez")
probe_json("ativo texto verdadeiro aceito", ativo="yes")
probe_json("ativo número fora de 0 e 1", ativo=2)
probe_json("ativo fracionário", ativo=1.5)
probe_json("ativo null", ativo=None)
probe_json("grupo inválido", grupo="x")
probe_json("grupo número", grupo=1)
probe_json("papel inválido", papel="x")
probe_json("fase inválida", fase="x")
probe_json("codigo fora do padrão", codigo="abc")
probe_json("codigo número", codigo=12345678)
probe_json("itens vazio", itens=[])
probe_json("itens demais", itens=[{"campo": "ab"}] * 3)
probe_json("itens texto", itens="x")
probe_json("itens objeto", itens={})
probe_json("itens com elemento inválido e ausente", itens=[{"campo": "a"}, {}])
probe_json("itens com elemento texto", itens=["x"])
probe_json("itens demais e elemento inválido", itens=[{"campo": "a"}, {"campo": "ab"}, {"campo": "ab"}])
probe_json("tags demais", tags=["a", "b"])
probe_json("filho inválido", filho={"campo": "a"})
probe_json("filho texto", filho="x")
probe_json("vários erros", nome="a", quantidade="x", ativo="y", grupo="z")

bruto("corpo objeto vazio", "/probe", "{}")
bruto("corpo lista", "/probe", "[]")
bruto("corpo null", "/probe", "null")
bruto("corpo texto", "/probe", '"x"')
bruto("corpo número", "/probe", "1")
r = cliente.post("/probe")
registrar("corpo vazio sem content-type", "POST", "/probe", r)
r = cliente.post("/probe", content=b"", headers={"content-type": "application/json"})
registrar("corpo vazio com content-type json", "POST", "/probe", r, "")

bruto("membro sem corpo útil", "/membros", "{}")
bruto("membro com e-mail fora do padrão", "/membros", '{"email": "abc", "grupo": "admin"}')
bruto("membro com grupo inválido", "/membros", '{"email": "a@b.co", "grupo": "x"}')
bruto("membro com nome longo", "/membros", json.dumps({"email": "a@b.co", "grupo": "admin", "nome": "n" * 201}))
bruto("membro com e-mail longo", "/membros", json.dumps({"email": "a" * 250 + "@b.co", "grupo": "admin"}))
bruto("empresa sem nome", "/empresas", "{}")
bruto("empresa com nome curto", "/empresas", '{"nome": "a"}')
bruto("empresa com plano longo", "/empresas", json.dumps({"nome": "Empresa", "plano": "p" * 41}))
bruto("empresa com cnpj fora do padrão", "/empresas", '{"nome": "Empresa", "cnpj": "123"}')
bruto("empresa com termos longos", "/empresas", json.dumps({"nome": "Empresa", "termos_versao": "t" * 21}))
bruto("empresa com endereço texto", "/empresas", '{"nome": "Empresa", "endereco": "x"}')
bruto("empresa com endereço incompleto", "/empresas", '{"nome": "Empresa", "endereco": {}}')
bruto("empresa com cep fora do padrão", "/empresas", json.dumps({"nome": "Empresa", "endereco": {**ENDERECO, "cep": "1"}}))
bruto("empresa com logradouro curto", "/empresas", json.dumps({"nome": "Empresa", "endereco": {**ENDERECO, "logradouro": "a"}}))
for uf in ("XX", "x", "mt", 5, None):
    bruto(f"empresa com uf {json.dumps(uf)}", "/empresas",
          json.dumps({"nome": "Empresa", "endereco": {**ENDERECO, "uf": uf}}))
bruto("empresa com endereço válido", "/empresas", json.dumps({"nome": "Empresa", "endereco": ENDERECO}))
bruto("empresa com complemento longo", "/empresas", json.dumps({"nome": "Empresa", "endereco": {**ENDERECO, "complemento": "c" * 101}}))

for texto_literal in ("NaN", "Infinity", "-Infinity"):
    literal = Cru(texto_literal)
    bruto(f"preco {texto_literal} aceito", "/probe", valido_com(preco=literal))
    bruto(f"campo extra {texto_literal} aceito", "/probe", valido_com(extra=literal))
    bruto(f"nota {texto_literal} fora do limite", "/probe", valido_com(nota=literal))
    bruto(f"quantidade {texto_literal}", "/probe", valido_com(quantidade=literal))
    bruto(f"posicao {texto_literal}", "/probe", valido_com(posicao=literal))
    bruto(f"valor {texto_literal}", "/probe", valido_com(valor=literal))
    bruto(f"nome {texto_literal}", "/probe", valido_com(nome=literal))
    bruto(f"ativo {texto_literal}", "/probe", valido_com(ativo=literal))
    bruto(f"grupo {texto_literal}", "/probe", valido_com(grupo=literal))
    bruto(f"itens com elemento {texto_literal}", "/probe", valido_com(itens=Cru(f"[{literal}]")))
    bruto(f"filho {texto_literal}", "/probe", valido_com(filho=literal))
    bruto(f"campo ausente com extra {texto_literal}", "/probe", valido_com(nome=..., extra=literal))
for texto_literal in ("NaN", "Infinity", "-Infinity"):
    literal = Cru(texto_literal)
    bruto(f"vários erros com {texto_literal}", "/probe",
          valido_com(nome="a", quantidade=literal, ativo="y", nota=literal))
    bruto(f"item com campo {texto_literal}", "/probe", valido_com(itens=Cru(f'[{{"campo": {literal}}}]')))
    bruto(f"item sem campo com extra {texto_literal}", "/probe", valido_com(itens=Cru(f'[{{"extra": {literal}}}]')))
    bruto(f"membro com e-mail {texto_literal}", "/membros", f'{{"email": {literal}, "grupo": "admin"}}')
    bruto(f"empresa com cep {texto_literal}", "/empresas",
          json.dumps({"nome": "Empresa", "endereco": {**ENDERECO, "cep": ...}}, default=str).replace('"Ellipsis"', texto_literal))
bruto("corpo lista com NaN", "/probe", "[NaN, 1]")
bruto("NaN com sufixo", "/probe", valido_com(preco=Cru("NaNx")))
bruto("nan minúsculo", "/probe", valido_com(preco=Cru("nan")))
bruto("-NaN", "/probe", valido_com(preco=Cru("-NaN")))
bruto("+Infinity", "/probe", valido_com(preco=Cru("+Infinity")))
bruto("menos separado de Infinity", "/probe", valido_com(preco=Cru("- Infinity")))

EXPOENTES = [
    "1e99999999", "-1e99999999", "1e-99999999", "-1e-99999999", "1e999999999999", "-1e999999999999",
    "1e999999999999999999", "-1e999999999999999999", "1e1000000000000000000", "-1e1000000000000000000",
    "1e-999999999999999999", "1e-1000000000000000000", "1e-1999999999999999997", "1e-1999999999999999998",
    "1.0e-1999999999999999997", "12.5e-1999999999999999996", "1.25e-1999999999999999996",
    "0e999999999999999999", "0e1000000000000000000", "0.0e1000000000000000000", "0.0e1000000000000000001",
    "0.00e1000000000000000001", "0.00e1000000000000000002", "0e-1999999999999999997", "0e-1999999999999999998",
    "0.0e-1999999999999999996", "0.00e-1999999999999999996", "1.00e999999999999999999", "1.00e1000000000000000000",
    "1e9223372036854775807", "1e9223372036854775808", "1e-9223372036854775808", "1e99999999999999999999",
    "1e-99999999999999999999", "1e+0000000000000000000000000000000000000000000000000000000000005",
    "1e-0001999999999999999997", "1" + "0" * 5000 + "e-4990", "1" + "0" * 5000 + "e99999999",
    "0." + "0" * 5000 + "1e5000", "9" * 5000, "-" + "9" * 5000 + ".5",
]
for token in EXPOENTES:
    nome = token if len(token) < 60 else f"{token[:12]}...{token[-12:]} ({len(token)} caracteres)"
    decimais(f"limitado {nome}", limitado=token)
for token in ("1e99999999", "-1e99999999", "1e-99999999", "-1e-99999999", "0e99999999", "1e1000000000000000000"):
    decimais(f"exclusivo {token}", limitado="1", exclusivo=token)
    decimais(f"digitos {token}", limitado="1", digitos=token)
for token in ("1e99999999", "-1e99999999", "1e-99999999", "1e400", "-1e400", "1e308", "0e99999999"):
    decimais(f"limitado número {token}", limitado=Cru(token))
for token in ("1.50000", "1.500000000000000000", "0.00000", "00000000000000000000", "1000000000000000000",
              "1000000000000000.0", "12345678901234567e-4", "1e15", "1e16", "123456789012.00000", "0.1000000",
              "1234567890123.4500", "1.23450", "1.234500001", "-0.00001", "0.00001", "100e-2", "10000e-4"):
    decimais(f"digitos {token}", limitado="1", digitos=token)
for token in ("10", "10.0000", "10.00000000000000000000001", "-10.000000000000000000000000001", "1e1", "100e-1",
              "0.1e2", "10.0e0", "-0", "-0.0e5", "+10", "9.99999999999999999999999999999e0", "10.0000000000000001e0",
              "1_0", "_1", "1__0", "1_", "1_e1", "1e1_0", "1e_1", "1.0_5", "1._5", " 1 ", "\u00a01\u00a0",
              "\u20281\u2029", "\u30001\u3000", "\u001f1\u001f", "\u00851", "\ufeff1", "\u200b1", "\u180e1",
              "1 0", "1,5", "", " ", ".", "+", "-", "+.", ".e1", "e1", "1e", "1e+", "0x10", "1.5.2", "--1", "+-1"):
    decimais(f"limitado {json.dumps(token)}", limitado=token)
for token in ("١٢", "１２", "1٢", "１.５", "１e1", "1e１", "٠.٥", "١_٢", "१२", "𝟏𝟐", "𝟙𝟚", "٣", "-٣", "+１", "１e-１", "٠",
              "①", "²", "½", "一二", "１２３４５６７８９０１２３４５６７８９"):
    decimais(f"limitado {token}", limitado=token)
decimais("digitos unicode", limitado="1", digitos="١٢٣٤٥٦٧٨٩٠١٢٣٤٥٦٧٨٩")
decimais("digitos unicode aceito", limitado="1", digitos="١٢٣٤.٥٦٧٨")
for token in ("sNaN", "-sNaN", "+sNaN", "snan", "SNAN", "sNaN12", "-sNaN12", "sNaN١٢", "NaN", "-NaN", "+nan", "nan12",
              "NaN12", "NaN١٢", "nan_1", "NaN0", "Inf", "-inf", "+Infinity", "infinity", "-INFINITY", "Infinit", "inf1",
              "infinity_", "inf_", "s nan", "sn an", "ınf", "ſnan", "nan.5", "nane1", "snan-1", "sNaN" + "9" * 5000):
    nome = token if len(token) < 60 else f"{token[:12]}...{token[-12:]} ({len(token)} caracteres)"
    decimais(f"limitado {nome}", limitado=token)
for token in ("100.0", "1e3", "-0.0", "-1e3", "1e22", "1.5e-7", "-1e-7"):
    decimais(f"limitado número {token}", limitado=Cru(token))
    bruto(f"nota número {token}", "/probe", valido_com(nota=Cru(token)))
decimais("limitado booleano", limitado=True)
decimais("limitado lista", limitado=[1])
decimais("limitado objeto", limitado={})
decimais("limitado null", limitado=None)
decimais("limitado ausente")
decimais("vários decimais inválidos", limitado="1e99999999", exclusivo="-1", digitos="1.12345")
decimais("decimal válido", limitado="-10", exclusivo="99.99999999999999999999", digitos="1234567890.1234")

textos("textos válido")
textos("texto só espaços", curto="   ")
textos("texto vazio", curto="")
textos("texto aparado curto", curto=" a ")
textos("texto aparado no limite mínimo", curto="  ab  ")
textos("texto aparado no limite máximo", curto="  abcd  ")
textos("texto aparado longo", curto="  abcde  ")
textos("texto espaço sem quebra", curto="\u00a0\u00a0")
textos("texto espaços unicode", curto="\u2003a\u2003")
textos("texto com tabulação e quebra", curto="\t\na\r\n")
textos("texto número", curto=5)
textos("texto null", curto=None)
textos("codigo aparado aceito", codigo=" 123 ")
textos("codigo aparado inválido", codigo=" 12 ")
textos("codigo só espaços", codigo="   ")
textos("codigo longo aparado", codigo=" 1234 ")
textos("opcional só espaços", opcional="   ")
textos("opcional vazio", opcional="")
textos("opcional aparado aceito", opcional=" x ")
textos("opcional null aceito", opcional=None)
textos("vários textos aparados inválidos", curto="  ", codigo=" 12 ", opcional="   ")
textos("codigo ausente", codigo=...)
bruto("texto com unicode fora do plano básico", "/textos", json.dumps({"curto": "\U0001d7d8\U0001d7d8\U0001d7d8\U0001d7d8\U0001d7d8", "codigo": "123"}))

consulta("query aceita", "/q?obrig=1")
consulta("query obrigatória ausente", "/q")
consulta("query inteiro texto", "/q?obrig=1&limite=abc")
consulta("query inteiro vazio", "/q?obrig=1&limite=")
consulta("query inteiro decimal", "/q?obrig=1&limite=1.5")
consulta("query inteiro com ponto zero aceito", "/q?obrig=1&limite=1.0")
consulta("query inteiro abaixo", "/q?obrig=1&limite=0")
consulta("query inteiro acima", "/q?obrig=1&limite=501")
consulta("query inteiro repetido usa o último", "/q?obrig=1&limite=1&limite=abc")
consulta("query texto longo", "/q?obrig=1&busca=abcdef")
consulta("query número texto", "/q?obrig=1&nota=abc")
consulta("query booleano texto", "/q?obrig=1&ativo=talvez")
consulta("query booleano aceito", "/q?obrig=1&ativo=on")
consulta("query literal inválido", "/q?obrig=1&grupo=z")
consulta("path texto", "/p/abc")
consulta("path zero", "/p/0")
consulta("path acima do limite", "/p/2147483648")
consulta("path decimal", "/p/1.5")
consulta("path aceito", "/p/7")
consulta("query de modelo ausente", "/qd")
consulta("query de modelo com erros", "/qd?obrig=x&limite=0")
consulta("query de modelo aceita", "/qd?obrig=1&limite=2")

print("export type Caso = {")
print("  nome: string; metodo: \"GET\" | \"POST\"; url: string; status: number; detail: unknown; corpo?: string;")
print("  divergencia?: string;")
print("};\n")
print("export const casos: Caso[] = [")
for caso in casos:
    print("  " + json.dumps(caso, ensure_ascii=False) + ",")
print("];")
