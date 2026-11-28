"""Obras FICTÍCIAS para demonstrar e testar o ranking de similaridade. Nenhum dado da BDR."""

PEDIDO = {
    "descricao": "Armazém graneleiro para soja, ~5.000 t, Sorriso/MT",
    "tipologia": "armazem_graneleiro",
    "uf": "MT",
    "parametros": {"area_m2": 2400, "capacidade_t": 5000, "comprimento_m": 60, "largura_m": 40},
}

OBRAS = [
    {
        "id": 1,
        "nome": "Armazém Alfa",
        "tipologia": "armazem_graneleiro",
        "uf": "MT",
        "ano": 2023,
        "parametros": {
            "area_m2": 2500,
            "capacidade_t": 5200,
            "comprimento_m": 62,
            "largura_m": 40,
            "estacas_qtd": 96,
        },
    },
    {
        "id": 2,
        "nome": "Armazém Beta",
        "tipologia": "armazem_graneleiro",
        "uf": "GO",
        "ano": 2021,
        "parametros": {"area_m2": 2300, "capacidade_t": 4800, "comprimento_m": 58, "largura_m": 40},
    },
    {
        "id": 3,
        "nome": "Armazém Gama",
        "tipologia": "armazem_graneleiro",
        "uf": "MT",
        "ano": 2019,
        "parametros": {
            "area_m2": 2450,
            "capacidade_t": None,
            "comprimento_m": 61,
            "largura_m": None,
        },
    },
    {
        "id": 4,
        "nome": "Armazém Delta",
        "tipologia": "armazem_graneleiro",
        "uf": "PR",
        "ano": 2022,
        "parametros": {
            "area_m2": 4800,
            "capacidade_t": 10000,
            "comprimento_m": 100,
            "largura_m": 48,
        },
    },
    {
        "id": 5,
        "nome": "Armazém Épsilon",
        "tipologia": "armazem_graneleiro",
        "uf": "MS",
        "ano": 2018,
        "parametros": {"area_m2": 1200, "capacidade_t": 2500, "comprimento_m": 40, "largura_m": 30},
    },
    {
        "id": 6,
        "nome": "Armazém Zeta",
        "tipologia": "armazem_graneleiro",
        "uf": "MT",
        "ano": 2024,
        "parametros": {"area_m2": 3000, "capacidade_t": 6500, "comprimento_m": 75, "largura_m": 40},
    },
    {
        "id": 7,
        "nome": "Armazém Eta (sem medidas)",
        "tipologia": "armazem_graneleiro",
        "uf": "MT",
        "ano": 2017,
        "parametros": {"area_m2": None, "capacidade_t": None},
    },
    {
        "id": 8,
        "nome": "Silo Teta",
        "tipologia": "silo",
        "uf": "MT",
        "ano": 2024,
        "parametros": {"area_m2": 2400, "capacidade_t": 5000},
    },
    {
        "id": 9,
        "nome": "Barracão Iota",
        "tipologia": "barracao",
        "uf": "MT",
        "ano": 2020,
        "parametros": {"area_m2": 2400, "comprimento_m": 60, "largura_m": 40},
    },
]
