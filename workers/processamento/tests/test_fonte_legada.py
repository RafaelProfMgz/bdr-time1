import ast
from pathlib import Path

import pytest

from tests.legado import extracao_legada, pedido_legado

ORIGINAL = Path(__file__).resolve().parents[3] / "backend/app/services/pedido.py"


@pytest.mark.skipif(not ORIGINAL.exists(), reason="backend legado já removido")
def test_copia_congelada_igual_ao_legado():
    trocas = {
        "from app.core.config import get_settings": "<config>",
        "from processamento.config import configuracao as get_settings": "<config>",
        "from app.core.erros import ErroDeNegocio": "<erros>",
        "from tests.legado.erros import ErroDeNegocio": "<erros>",
    }

    def normalizar(texto: str) -> str:
        for original, marcador in trocas.items():
            texto = texto.replace(original, marcador)
        return texto

    copia = Path(pedido_legado.__file__).read_text(encoding="utf-8")
    assert normalizar(copia) == normalizar(ORIGINAL.read_text(encoding="utf-8"))


RAIZ_LEGADO = Path(__file__).resolve().parents[3] / "backend/app"
ORIGINAIS_DA_EXTRACAO = {
    "extrair_textos.py": [
        "PAGINAS_MAX",
        "PAGINAS_TABELAS_MAX",
        "BLOCO",
        "TEXTO_MAX",
        "ABA_MAX",
        "LINHAS_TABELA_MAX",
        "Tabela",
        "Leitura",
        "_limpar",
        "_blocos",
        "_NUMERO_BR",
        "celula_br",
        "_linhas_de_tabela",
        "ler_pdf",
        "_CABECALHO_ITENS",
        "_decodificar",
        "ler_texto_simples",
    ],
    "importar_obra.py": ["LINHAS_VAZIAS_MAX", "_linhas_openpyxl"],
}


def _definicoes(caminho: Path) -> dict[str, str]:
    """Nome -> AST da definição de topo. Comparar o AST ignora formatação e comentários."""
    definicoes = {}
    for no in ast.parse(caminho.read_text(encoding="utf-8")).body:
        if isinstance(no, ast.FunctionDef | ast.ClassDef):
            definicoes[no.name] = ast.dump(no)
        elif isinstance(no, ast.Assign) and isinstance(no.targets[0], ast.Name):
            definicoes[no.targets[0].id] = ast.dump(no)
        elif isinstance(no, ast.AnnAssign) and isinstance(no.target, ast.Name):
            definicoes[no.target.id] = ast.dump(no)
    return definicoes


@pytest.mark.skipif(not RAIZ_LEGADO.exists(), reason="backend legado já removido")
@pytest.mark.parametrize(
    ("arquivo", "nome"),
    [(a, n) for a, nomes in ORIGINAIS_DA_EXTRACAO.items() for n in nomes],
)
def test_oraculo_da_extracao_igual_ao_legado(arquivo, nome):
    copia = _definicoes(Path(extracao_legada.__file__))
    original = _definicoes(RAIZ_LEGADO / arquivo)
    assert nome in original, f"{nome} sumiu de {arquivo}"
    assert copia[nome] == original[nome]
