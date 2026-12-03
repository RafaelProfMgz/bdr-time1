"""Valida nome da branch, título e corpo do PR contra as regras do repositório.

Lê PR_BRANCH, PR_AUTHOR, PR_TITLE e PR_BODY do ambiente (definidos pelo workflow).
Teste local:
  PR_BRANCH=feat/x PR_TITLE="feat: x" PR_BODY="$(cat corpo.md)" python3 .github/scripts/check_pr.py
"""

import os
import re
import sys

DONO_DA_MAIN = "RafaelProfMgz"
# O Dependabot cria a branch e o corpo sozinho: dele só se valida o título.
BOT_DE_DEPENDENCIAS = "dependabot[bot]"
TIPOS = "feat|fix|docs|refactor|test|chore|ci|infra|perf"
BRANCH_RE = re.compile(rf"^({TIPOS})/[a-z0-9][a-z0-9._-]*$")
TITLE_RE = re.compile(rf"^({TIPOS})(\([a-z0-9._-]+\))?!?: \S.{{2,}}$")

SECOES_OBRIGATORIAS = [
    "O que foi feito",
    "Causa / motivo",
    "Como foi feito",
    "Como testar",
    "Impacto e riscos",
]


def secoes(body: str) -> dict[str, str]:
    """Mapeia o título de cada seção '## ...' ao seu conteúdo, sem comentários HTML."""
    body = re.sub(r"<!--.*?-->", "", body, flags=re.DOTALL)
    partes = re.split(r"^##\s+(.+?)\s*$", body, flags=re.MULTILINE)
    resultado = {}
    for i in range(1, len(partes) - 1, 2):
        titulo = partes[i].rstrip("*").strip()
        resultado[titulo] = partes[i + 1].strip()
    return resultado


def validar(
    branch: str, title: str, body: str, *, base: str = "", mesmo_repo: bool = False, autor: str = ""
) -> list[str]:
    erros = []
    bot = autor == BOT_DE_DEPENDENCIAS and base != "main"
    if base == "main":
        if branch != "develop" or not mesmo_repo:
            erros.append("A main recebe somente PR de promoção da develop deste repositório.")
        if autor != DONO_DA_MAIN:
            erros.append(f"Só {DONO_DA_MAIN} abre PR para a main.")
    elif not bot and not BRANCH_RE.match(branch):
        erros.append(
            f"Branch '{branch}' fora do padrão <tipo>/<descricao-em-kebab-case>, "
            f"tipos: {TIPOS.replace('|', ', ')}. Ex.: feat/importar-planilhas"
        )
    if not TITLE_RE.match(title):
        erros.append(
            f"Título '{title}' fora do padrão 'tipo(escopo): descrição'. "
            "Ex.: feat(backend): importa planilhas de quantitativos"
        )

    if bot:
        return erros

    encontradas = secoes(body)
    for nome in SECOES_OBRIGATORIAS:
        if nome not in encontradas:
            erros.append(f"Seção obrigatória ausente: '## {nome}'. Use o template do PR.")
        elif len(encontradas[nome]) < 3:
            erros.append(f"Seção '## {nome}' está vazia.")
    return erros


def main() -> int:
    erros = validar(
        os.environ.get("PR_BRANCH", ""),
        os.environ.get("PR_TITLE", ""),
        os.environ.get("PR_BODY", "") or "",
        base=os.environ.get("PR_BASE", ""),
        mesmo_repo=bool(os.environ.get("PR_BASE_REPO"))
        and os.environ.get("PR_BASE_REPO") == os.environ.get("PR_HEAD_REPO"),
        autor=os.environ.get("PR_AUTHOR", ""),
    )
    if erros:
        print("O PR não segue as regras do repositório (ver README.md, seção Como contribuir):\n")
        for e in erros:
            print(f"::error::{e}")
        return 1
    print("PR dentro do padrão.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
