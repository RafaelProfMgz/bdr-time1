"""Mede o legado com fixtures sintéticos. Execute por stdin dentro do contêiner api."""

import hashlib
import json
import math
import sys
import time
import uuid
from collections import defaultdict
from datetime import date
from decimal import Decimal
from urllib.parse import urlsplit

import httpx
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Documento, ItemPlanilha, Obra, StatusDocumento
from app.services.busca import ids_de_obras_candidatas

VERSAO = "traco-legado-v1"
AMOSTRAS = 30
settings = get_settings()
if (
    settings.app_env != "local"
    or settings.firebase_project_id != "demo-traco"
    or settings.db_host != "postgres"
    or not settings.firebase_auth_emulator_host
    or not settings.s3_endpoint_url
):
    raise SystemExit("Execute apenas no Compose local descartável com Firebase e MinIO locais")

client = httpx.Client(base_url="http://127.0.0.1:8000", timeout=10, trust_env=False)
run_id = uuid.uuid4().hex
samples = defaultdict(list)


def call(method, url, status=200, *, measure=None, **kwargs):
    start = time.perf_counter()
    response = client.request(method, url, **kwargs)
    elapsed = (time.perf_counter() - start) * 1000
    if response.status_code != status:
        raise AssertionError((method, url.split("?")[0], response.status_code, status, response.text))
    if measure:
        samples[measure].append(elapsed)
    return response


def user(label):
    email = f"{label}-{run_id}@example.test"
    host = settings.firebase_auth_emulator_host
    url = f"http://{host}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local"
    auth = call("POST", url, json={
        "email": email, "password": f"Emu-{run_id}", "returnSecureToken": True,
    }).json()
    return {"Authorization": f"Bearer {auth['idToken']}"}, auth["localId"]


def signed(method, url, **kwargs):
    # Mantém o Host assinado ao trocar apenas o destino de transporte para a rede Compose.
    original = urlsplit(url)
    target = original._replace(netloc=urlsplit(settings.s3_endpoint_url).netloc)
    return call(method, target.geturl(), headers={"Host": original.netloc}, **kwargs)


def main():
    a, _ = user("admin-a")
    b, _ = user("admin-b")
    leitor, uid = user("engenheiro")
    for headers in (a, b, leitor):
        call("GET", "/auth/me", headers=headers)
    for headers, label in ((a, "A"), (b, "B")):
        company = call("POST", "/empresas", 201, headers=headers, json={"nome": f"Fixture {label}"}).json()
        headers["X-Empresa-Id"] = company["id"]
    leitor["X-Empresa-Id"] = a["X-Empresa-Id"]
    company_a = uuid.UUID(a["X-Empresa-Id"])
    company_b = uuid.UUID(b["X-Empresa-Id"])
    with Session(create_engine(settings.migration_url)) as db, db.begin():
        db.execute(text("""
            INSERT INTO membro (empresa_id, usuario_id, grupo_id)
            SELECT :empresa, u.id, g.id FROM usuario u, grupo g
            WHERE u.firebase_uid = :uid AND g.codigo = 'engenheiro' AND g.empresa_id IS NULL
        """), {"empresa": company_a, "uid": uid})
        obras = [
            Obra(empresa_id=company, nome=f"Galpão {label}{i:02d}", tipologia="Galpão",
                 area_m2=1000 + i * 8, inicio=date(2024, 1, 1))
            for company, label, count in ((company_a, "A", 12), (company_b, "B", 2))
            for i in range(count)
        ]
        db.add_all(obras)
        db.flush()
        obra_id = obras[0].id
        doc = Documento(empresa_id=company_a, obra_id=obra_id, nome_arquivo="fixture.csv",
                        s3_key=f"fixture/{run_id}", sha256=hashlib.sha256(run_id.encode()).hexdigest(),
                        status=StatusDocumento.CONCLUIDO)
        db.add(doc)
        db.flush()
        db.add(ItemPlanilha(empresa_id=company_a, obra_id=obra_id, documento_id=doc.id,
                           aba="Materiais", linha=1, descricao="Argamassa fixture",
                           quantidade=Decimal("2.1250"), unidade="kg", status="aprovado"))

    call("GET", f"/obras/{obra_id}", 404, headers=b)
    call("GET", "/membros", 403, headers=leitor)
    assert call("GET", "/auth/me", 401).headers["WWW-Authenticate"] == "Bearer"
    assert call("GET", "/obras/invalido", 422, headers=a).json()["detail"][0]["loc"] == ["path", "obra_id"]
    search = "/busca/itens?q=argamassa"
    keys = {"tipologia": "Galpão", "area": 1000}
    for _ in range(30):
        results = call("GET", search, headers=a).json()["itens"]
        candidates, _ = ids_de_obras_candidatas(company_a, "Galpão", {"area": 1000})
        if results and len(candidates) == 12:
            break
        time.sleep(1)
    else:
        raise AssertionError("O indexador não publicou os fixtures")

    assert call("GET", search, headers=b).json()["itens"] == []
    draft = {"titulo": "Orçamento fixture", "pedido_texto": "Galpão",
             "itens": [{"descricao": "Argamassa", "unidade": "kg", "quantidade": "2.1250",
                        "custo_unitario": "10.0000", "estatistica_quantidade": "media",
                        "estatistica_custo": "media", "n_obras": 1}]}
    budget_id = call("POST", "/orcamentos", 201, headers=a, json=draft).json()["id"]
    budget_path = f"/orcamentos/{budget_id}"
    call("GET", budget_path, 404, headers=b)
    budget = call("PATCH", budget_path, headers=a, json={"titulo": "Orçamento editado"}).json()
    assert budget["total"] == "21.25" and budget["itens"][0]["quantidade"] == "2.1250"
    item_id = budget["itens"][0]["id"]
    assert not call("DELETE", f"{budget_path}/itens/{item_id}", 204, headers=a).content

    text_upload = call("POST", "/pedidos/arquivo", headers=a, files={
        "arquivo": ("pedido.txt", b"Galpao de 1000 m2", "text/plain"),
    })
    assert text_upload.json() == {"texto": "Galpao de 1000 m2"}

    file_bytes = f"Documento fixture {run_id}\n".encode()
    attachment = call("POST", "/arquivos", 201, headers=a, json={
        "nome_arquivo": "fixture.txt", "entidade": "obra", "entidade_id": str(obra_id),
        "tamanho_bytes": len(file_bytes), "sha256": hashlib.sha256(file_bytes).hexdigest(),
    }).json()
    file_id = attachment["arquivo"]["id"]
    confirm = f"/arquivos/{file_id}/confirmar"
    call("POST", confirm, 409, headers=a, json={})
    signed("PUT", attachment["upload_url"], content=file_bytes)
    call("POST", confirm, headers=a, json={})
    download = f"/arquivos/{file_id}/url"
    call("GET", download, 404, headers=b)
    url = call("GET", download, headers=a).json()
    assert signed("GET", url["url"]).content == file_bytes

    ranking = []
    for i in range(AMOSTRAS + 1):
        for method, path, label, kwargs in [
            ("GET", "/auth/me", "login", {}),
            ("GET", search, "busca_itens", {}),
            ("POST", "/planejamento/semelhantes", "ranking", {"json": keys}),
            ("GET", budget_path, "orcamento", {}),
            ("GET", download, "url_assinada", {}),
        ]:
            result = call(method, path, headers=a, measure=label if i else None, **kwargs).json()
            if label == "ranking":
                order = [(row["obra"]["nome"], row["similaridade"]) for row in result["semelhantes"]]
                if ranking:
                    assert order == ranking
                ranking = order
    expected = [100, 81, 66, 54, 44, 36, 29, 24]
    assert ranking == [(f"Galpão A{i:02d}", score) for i, score in enumerate(expected)]
    print(json.dumps({
        "fixture": VERSAO, "amostras": AMOSTRAS, "candidatas": len(candidates),
        "ranking": ranking, "expiracao_url_segundos": url["expira_em_segundos"],
        "latencia_ms": {name: {
            f"p{p}": round(sorted(values)[math.ceil(p / 100 * len(values)) - 1], 2)
            for p in (50, 95)
        } for name, values in samples.items()},
    }, ensure_ascii=False, indent=2))


def meili_offline():
    headers, _ = user("admin-meili-offline")
    call("GET", "/auth/me", headers=headers)
    company = call("POST", "/empresas", 201, headers=headers, json={"nome": "Fixture falha Meili"})
    headers["X-Empresa-Id"] = company.json()["id"]
    call("GET", "/obras", headers=headers)
    for method, path, kwargs in [
        ("GET", "/busca/itens?q=argamassa", {}),
        ("POST", "/planejamento/semelhantes", {"json": {"tipologia": "Galpão"}}),
    ]:
        assert call(method, path, 503, headers=headers, **kwargs).json()["detail"]
    print("Meili indisponível: login, cadastro e obras responderam; busca e ranking retornaram 503.")


if __name__ == "__main__":
    if sys.argv[1:] == ["--meili-offline"]:
        meili_offline()
    else:
        main()
