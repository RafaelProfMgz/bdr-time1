"""Cria (ou reaproveita) uma empresa e cadastra o primeiro administrador dela.

O usuário precisa já existir no Firebase Auth (login feito ou criado no console).
Exige FIREBASE_PROJECT_ID, GOOGLE_APPLICATION_CREDENTIALS (conta de serviço) e acesso ao banco.

Uso:
  uv run python -m app.scripts.criar_admin --empresa "Empresa Exemplo" --slug exemplo \\
      --nome "Fulana" --email fulana@exemplo.com
"""

import argparse
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_sessionmaker
from app.models import AcaoAuditoria, Auditoria, CodigoPerfil, Empresa, Perfil, Usuario
from app.services import firebase


def criar_admin(db: Session, empresa: str, slug: str, nome: str, email: str) -> Usuario:
    email = email.strip().lower()
    emp = db.scalar(select(Empresa).where(Empresa.slug == slug))
    if emp is None:
        emp = Empresa(nome=empresa, slug=slug)
        db.add(emp)
        db.flush()
        db.add(
            Auditoria(
                empresa_id=emp.id,
                acao=AcaoAuditoria.CRIAR,
                entidade="empresa",
                entidade_id=emp.id,
                dados_depois={"nome": empresa, "slug": slug},
            )
        )
    if db.scalar(select(Usuario.id).where(Usuario.email == email)) is not None:
        raise SystemExit(f"e-mail já cadastrado no Traço: {email}")
    uid = firebase.buscar_uid_por_email(email)
    if uid is None:
        raise SystemExit(f"e-mail não encontrado no Firebase: {email}")
    perfil = db.scalar(select(Perfil).where(Perfil.codigo == CodigoPerfil.ADMINISTRADOR))
    usuario = Usuario(nome=nome, email=email, firebase_uid=uid, perfil=perfil, empresa_id=emp.id)
    db.add(usuario)
    db.flush()
    db.add(
        Auditoria(
            empresa_id=emp.id,
            acao=AcaoAuditoria.CRIAR,
            entidade="usuario",
            entidade_id=usuario.id,
            dados_depois={"nome": nome, "email": email, "perfil": perfil.codigo},
        )
    )
    firebase.definir_claims(uid, {"empresa_id": emp.id, "perfil": perfil.codigo})
    db.commit()
    return usuario


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--empresa", required=True)
    p.add_argument("--slug", required=True)
    p.add_argument("--nome", required=True)
    p.add_argument("--email", required=True)
    a = p.parse_args(argv)
    with get_sessionmaker()() as db:
        u = criar_admin(db, a.empresa, a.slug, a.nome, a.email)
        print(f"administrador {u.email} cadastrado na empresa {a.slug} (id {u.empresa_id})")


if __name__ == "__main__":
    main(sys.argv[1:])
