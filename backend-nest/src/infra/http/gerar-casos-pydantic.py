"""Gera pydantic.casos.ts a partir das respostas 422 do backend legado (FastAPI + Pydantic).

Uso, na raiz do repositório:
  cd backend && PYTHONPATH=. uv run python ../backend-nest/src/infra/http/gerar-casos-pydantic.py \
    > ../backend-nest/src/infra/http/pydantic.casos.ts

Os modelos `Probe`, `Filho` e as rotas `/q` e `/p/{obra_id}` espelham as classes de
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
from pydantic import BaseModel, Field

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
