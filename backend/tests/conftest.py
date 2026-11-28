"""Fixtures dos testes de rota: SQLite em memória e Firebase simulado (sem rede).

O seed de planos, grupos e permissões vem da própria migração 0006, para não divergir.
"""

import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, insert, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models import Empresa, Grupo, Membro, Permissao, Plano, Usuario, grupo_permissao
from app.services import firebase

BACKEND = Path(__file__).resolve().parent.parent
SEED = ScriptDirectory.from_config(Config(str(BACKEND / "alembic.ini"))).get_revision("0006").module

AUTH_TIME = 1_764_000_000  # fixo: uma sessão do Firebase


class FirebaseFalso:
    """tokens: token → claims; contas: e-mail → (uid, nome); `criadas` guarda contas novas."""

    def __init__(self) -> None:
        self.tokens: dict[str, dict] = {}
        self.contas: dict[str, tuple[str, str | None]] = {}
        self.criadas: list[str] = []

    def verificar_token(self, token: str) -> dict:
        if token not in self.tokens:
            raise firebase.TokenInvalido("InvalidIdTokenError")
        return self.tokens[token]

    def buscar_ou_criar_conta(self, email: str) -> firebase.ContaFirebase:
        criada = email not in self.contas
        if criada:
            self.contas[email] = (f"uid-{email}", None)
            self.criadas.append(email)
        uid, nome = self.contas[email]
        return firebase.ContaFirebase(uid=uid, email=email, nome=nome, criada=criada)

    def token(self, nome: str, uid: str, email: str, **extra) -> str:
        claims = {
            "uid": uid,
            "email": email,
            "name": extra.pop("name", None),
            "auth_time": extra.pop("auth_time", AUTH_TIME),
            "firebase": {"sign_in_provider": extra.pop("provider", "password")},
            **extra,
        }
        self.tokens[nome] = claims
        return nome


@pytest.fixture
def fb(monkeypatch) -> FirebaseFalso:
    falso = FirebaseFalso()
    for nome in ("verificar_token", "buscar_ou_criar_conta"):
        monkeypatch.setattr(firebase, nome, getattr(falso, nome))
    return falso


def _semear(s) -> None:
    s.execute(
        insert(Plano),
        [
            {"codigo": c, "nome": n, "max_usuarios": u, "max_buscas_mes": b}
            for c, n, u, b in SEED.PLANOS
        ],
    )
    s.execute(insert(Grupo), [{"codigo": c, "nome": n, "descricao": d} for c, n, d in SEED.GRUPOS])
    s.execute(insert(Permissao), [{"codigo": c, "descricao": d} for c, d in SEED.PERMISSOES])
    grupos = {g.codigo: g.id for g in s.scalars(select(Grupo))}
    perms = {p.codigo: p.id for p in s.scalars(select(Permissao))}
    s.execute(
        insert(grupo_permissao),
        [
            {"grupo_id": grupos[g], "permissao_id": perms[p]}
            for g, lista in SEED.MATRIZ.items()
            for p in lista
        ],
    )


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    fabrica = sessionmaker(bind=engine, expire_on_commit=False)
    with fabrica() as s:
        _semear(s)
        s.commit()
    yield fabrica
    engine.dispose()


@pytest.fixture
def cenario(db, fb) -> SimpleNamespace:
    """Empresa A (admin, comercial, engenheiro) e empresa B (admin), todas no plano free."""
    ids = SimpleNamespace(empresa_a=uuid.uuid4(), empresa_b=uuid.uuid4())
    pessoas = {
        # chave: (empresa, grupo)
        "admin_a": ("a", "admin"),
        "comercial_a": ("a", "comercial"),
        "engenheiro_a": ("a", "engenheiro"),
        "admin_b": ("b", "admin"),
    }
    with db() as s:
        free = s.scalar(select(Plano.id).where(Plano.codigo == "free"))
        grupos = {g.codigo: g.id for g in s.scalars(select(Grupo))}
        s.add_all(
            [
                Empresa(id=ids.empresa_a, nome="Empresa A", plano_id=free),
                Empresa(id=ids.empresa_b, nome="Empresa B", plano_id=free),
            ]
        )
        for chave, (emp, grupo) in pessoas.items():
            usuario = Usuario(firebase_uid=f"uid-{chave}", email=f"{chave}@teste.com")
            s.add(usuario)
            s.flush()
            membro = Membro(
                empresa_id=getattr(ids, f"empresa_{emp}"),
                usuario_id=usuario.id,
                grupo_id=grupos[grupo],
            )
            s.add(membro)
            s.flush()
            setattr(ids, chave, usuario.id)
            setattr(ids, f"membro_{chave}", membro.id)
            fb.token(f"tk-{chave}", f"uid-{chave}", f"{chave}@teste.com")
            fb.contas[f"{chave}@teste.com"] = (f"uid-{chave}", None)
        s.commit()
    return ids


@pytest.fixture
def client(db, fb):
    def _get_db():
        with db() as s:
            yield s

    app.dependency_overrides[get_db] = _get_db
    yield TestClient(app)
    app.dependency_overrides.clear()


def auth(token: str, empresa: uuid.UUID | None = None) -> dict[str, str]:
    h = {"Authorization": f"Bearer {token}"}
    if empresa is not None:
        h["X-Empresa-Id"] = str(empresa)
    return h
