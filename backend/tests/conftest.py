"""Fixtures dos testes de rota: SQLite em memória e Firebase simulado (sem rede)."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, insert
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models import Empresa, Perfil, Usuario
from app.services import firebase


class FirebaseFalso:
    """tokens: token → claims; contas: e-mail → uid; claims gravadas ficam em `claims`."""

    def __init__(self) -> None:
        self.tokens: dict[str, dict] = {}
        self.contas: dict[str, str] = {}
        self.claims: dict[str, dict] = {}

    def verificar_token(self, token: str) -> dict:
        if token not in self.tokens:
            raise firebase.TokenInvalido("InvalidIdTokenError")
        return self.tokens[token]

    def buscar_uid_por_email(self, email: str) -> str | None:
        return self.contas.get(email)

    def definir_claims(self, uid: str, claims: dict) -> None:
        self.claims[uid] = claims


@pytest.fixture
def fb(monkeypatch) -> FirebaseFalso:
    falso = FirebaseFalso()
    for nome in ("verificar_token", "buscar_uid_por_email", "definir_claims"):
        monkeypatch.setattr(firebase, nome, getattr(falso, nome))
    return falso


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    fabrica = sessionmaker(bind=engine, expire_on_commit=False)
    with fabrica() as s:
        s.execute(
            insert(Perfil),
            [
                {"codigo": "administrador", "nome": "Administrador", "ve_campos_restritos": True},
                {"codigo": "orcamentista", "nome": "Orçamentista", "ve_campos_restritos": False},
                {"codigo": "engenheiro", "nome": "Engenheiro", "ve_campos_restritos": False},
                {"codigo": "gestor", "nome": "Gestor", "ve_campos_restritos": True},
            ],
        )
        s.add_all(
            [Empresa(id=1, nome="Empresa A", slug="a"), Empresa(id=2, nome="Empresa B", slug="b")]
        )
        s.flush()
        s.add_all(
            [
                Usuario(
                    id=1,
                    nome="Admin A",
                    email="admin@a.com",
                    firebase_uid="uid-admin-a",
                    perfil_id=1,
                    empresa_id=1,
                ),
                Usuario(
                    id=2,
                    nome="Orç A",
                    email="orc@a.com",
                    firebase_uid="uid-orc-a",
                    perfil_id=2,
                    empresa_id=1,
                ),
                Usuario(
                    id=3,
                    nome="Admin B",
                    email="admin@b.com",
                    firebase_uid="uid-admin-b",
                    perfil_id=1,
                    empresa_id=2,
                ),
            ]
        )
        s.commit()
    yield fabrica
    engine.dispose()


@pytest.fixture
def client(db, fb):
    def _get_db():
        with db() as s:
            yield s

    app.dependency_overrides[get_db] = _get_db
    fb.tokens.update(
        {
            "tk-admin-a": {"uid": "uid-admin-a", "empresa_id": 1},
            "tk-orc-a": {"uid": "uid-orc-a", "empresa_id": 1},
            "tk-admin-b": {"uid": "uid-admin-b", "empresa_id": 2},
        }
    )
    yield TestClient(app)
    app.dependency_overrides.clear()


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}
