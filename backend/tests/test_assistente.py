"""Assistente do Planejar: IA (Bedrock, simulada) + busca livre + ranking aproximado."""

import os
import uuid

from sqlalchemy.orm import Session

from app.models import Obra
from app.services import assistente, ia
from app.services.assistente import _chaves, sem_precos
from app.services.meili import Meili
from tests.test_auth_api import client, criar_empresa, novo_usuario, tokens  # noqa: F401


def _uso(nome: str, entrada: dict, id_: str = "t1") -> dict:
    return {
        "role": "assistant",
        "content": [{"toolUse": {"toolUseId": id_, "name": nome, "input": entrada}}],
    }


def _texto(texto: str) -> dict:
    return {"role": "assistant", "content": [{"text": texto}]}


class BedrockFalso:
    """Devolve as respostas na ordem e guarda o que recebeu."""

    def __init__(self, *respostas):
        self.respostas = list(respostas)
        self.chamadas: list[dict] = []

    def __call__(self, sistema, mensagens, ferramentas=None, *, forcar=None, max_tokens=1500):
        self.chamadas.append(
            {
                "sistema": sistema,
                "mensagens": list(mensagens),
                "ferramentas": ferramentas,
                "forcar": forcar,
            }
        )
        resposta = self.respostas.pop(0)
        if isinstance(resposta, Exception):
            raise resposta
        parada = "tool_use" if any("toolUse" in b for b in resposta["content"]) else "end_turn"
        return {"mensagem": resposta, "parada": parada}


def _empresa_com_obras(client, tokens):  # noqa: F811
    headers, _ = novo_usuario(tokens)
    empresa_id = uuid.UUID(criar_empresa(client, headers))
    return headers, empresa_id


def test_fluxo_completo(client, tokens, banco, monkeypatch):  # noqa: F811
    dono, _ = banco
    headers, empresa_id = _empresa_com_obras(client, tokens)
    ids = {}
    with Session(dono, expire_on_commit=False) as db, db.begin():
        for nome, tipologia, area, uf in [
            ("Barracão A", "Barracão industrial", 5100, "MT"),
            ("Barracão B", "Barracão industrial", 900, "PR"),
            ("Silo C", "Silo metálico", 5000, "MT"),
        ]:
            o = Obra(empresa_id=empresa_id, nome=nome, tipologia=tipologia, uf=uf, area_m2=area)
            db.add(o)
            db.flush()
            ids[nome] = o.id
    monkeypatch.setattr(
        Meili, "requisicao", lambda *a, **k: {"hits": [{"id": i} for i in ids.values()]}
    )
    bedrock = BedrockFalso(
        _uso(
            "montar_busca",
            {
                "entendimento": "Barracão de 5 mil m² em MT.",
                "tipologia": "Barracao industrial",
                "area": 5000,
                "uf": "mt",  # normalizado
                "capacidade": -3,  # inválido: descartado, nunca vira outro valor
            },
        ),
        _uso("buscar_itens_orcados", {"texto": "concreto", "quantidade": 100}, "t2"),
        _texto(
            "### Referências\n- Barracão A\n"
            "- custo ≈ R$ 1.500/m² (estimativa)\n"
            "- altura ≈ 8 m (estimativa)"
        ),
    )
    monkeypatch.setattr(ia, "conversar", bedrock)
    monkeypatch.setattr(ia, "habilidades", lambda: "HABILIDADES")

    resp = client.post(
        "/planejamento/assistente", json={"pergunta": "barracão 5 mil m2 MT"}, headers=headers
    )
    assert resp.status_code == 200, resp.text
    corpo = resp.json()
    assert corpo["entendimento"] == "Barracão de 5 mil m² em MT."
    assert corpo["chaves"] == {
        "tipologia": "Barracao industrial", "area": "5000", "uf": "MT", "capacidade": None,
        "comprimento": None, "largura": None, "altura": None, "fundacao": None,
    }  # fmt: skip
    nomes = [s["obra"]["nome"] for s in corpo["semelhantes"]]
    assert nomes[0] == "Barracão A" and set(nomes) == set(ids)  # busca livre: o Silo também entra
    assert "R$" not in corpo["resposta"] and "altura ≈ 8 m (estimativa)" in corpo["resposta"]

    primeira, segunda, terceira = bedrock.chamadas
    assert primeira["forcar"] == "montar_busca"
    assert "Barracão industrial" in primeira["sistema"]  # tipologias da empresa no contexto
    assert "HABILIDADES" in primeira["sistema"]
    assert "Barracão A" in segunda["mensagens"][0]["content"][0]["text"]
    resultado_da_tool = terceira["mensagens"][-1]["content"][0]["toolResult"]
    assert resultado_da_tool["toolUseId"] == "t2"
    assert "itens" in resultado_da_tool["content"][0]["json"]


def test_falha_na_descricao_mantem_a_lista(client, tokens, monkeypatch):  # noqa: F811
    headers, _ = _empresa_com_obras(client, tokens)
    monkeypatch.setattr(Meili, "requisicao", lambda *a, **k: {"hits": []})
    monkeypatch.setattr(
        ia,
        "conversar",
        BedrockFalso(
            _uso("montar_busca", {"entendimento": "x", "tipologia": "Silo"}), ia.IaErro("fora")
        ),
    )
    resp = client.post("/planejamento/assistente", json={"pergunta": "um silo"}, headers=headers)
    assert resp.status_code == 200
    assert resp.json()["resposta"] is None and resp.json()["semelhantes"] == []


def test_bedrock_fora_do_ar_e_entrada_invalida(client, tokens, monkeypatch):  # noqa: F811
    headers, _ = _empresa_com_obras(client, tokens)
    assert client.post("/planejamento/assistente", json={"pergunta": "silo"}).status_code == 401
    monkeypatch.setattr(ia, "conversar", BedrockFalso(ia.IaErro("fora")))
    resp = client.post("/planejamento/assistente", json={"pergunta": "um silo"}, headers=headers)
    assert resp.status_code == 503
    for invalido in ({}, {"pergunta": "a"}, {"pergunta": "x" * 2001}):
        assert (
            client.post("/planejamento/assistente", json=invalido, headers=headers).status_code
            == 422
        )


def test_sem_chave_do_bedrock_o_assistente_fica_desligado(monkeypatch):
    vazio = {
        "aws_bedrock_key": "",
        "bedrock_aws_access_key_id": "",
        "bedrock_aws_secret_access_key": "",
    }
    monkeypatch.setattr(ia, "get_settings", lambda: type("S", (), vazio)())
    try:
        ia.conversar("s", [])
    except ia.IaErro as exc:
        assert "desligado" in str(exc)
    else:
        raise AssertionError("devia recusar sem chave")


def test_chaves_invalidas_sao_descartadas():
    c = _chaves(
        {"tipologia": "", "area": "abc", "uf": "Mato Grosso", "altura": 12}, "galpão grande"
    )
    assert (c.tipologia, c.area, c.uf, float(c.altura)) == ("galpão grande", None, None, 12.0)


def test_trava_de_precos():
    assert sem_precos("a\nR$ 10\nb") == "a\n" + assistente.AVISO_PRECO + "\nb"
    assert sem_precos("altura 8 m") == "altura 8 m"


def test_credencial_iam_tem_prioridade_sobre_o_token(monkeypatch):
    monkeypatch.setenv("AWS_BEARER_TOKEN_BEDROCK", "token-antigo")
    ia._cliente.cache_clear()
    try:
        cliente = ia._cliente("us-east-1", "AKIATESTE", "segredo-teste", "")
        credenciais = cliente._request_signer._credentials
        assert credenciais.access_key == "AKIATESTE"
        assert "AWS_BEARER_TOKEN_BEDROCK" not in os.environ
    finally:
        ia._cliente.cache_clear()
