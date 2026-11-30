// Dados de apoio do seed fictício. Tudo aqui é inventado: nada vem de documento, cliente,
// fornecedor ou preço reais da empresa.

export const NOME_EMPRESA_DEMO = "Demo (dados fictícios)";
export const PREFIXO_OBRA = "[Demo]";
export const GRUPO_ADMIN = "admin";

export type Categoria = "material" | "equipamento" | "servico";

// [descrição, unidade, categoria, preço base fictício em R$]
export const CATALOGO: readonly (readonly [string, string, Categoria, number])[] = [
  ["Concreto usinado fck 25 MPa", "m³", "material", 620.0],
  ["Concreto usinado fck 30 MPa", "m³", "material", 670.0],
  ["Aço CA-50 10,0 mm", "kg", "material", 7.2],
  ["Aço CA-60 5,0 mm", "kg", "material", 7.8],
  ["Cimento CP II F 40", "sc", "material", 49.0],
  ["Areia média lavada", "m³", "material", 115.0],
  ["Brita 1", "m³", "material", 130.0],
  ["Brita 0", "m³", "material", 135.0],
  ["Tijolo cerâmico 9x19x19", "un", "material", 1.1],
  ["Bloco de concreto 14x19x39", "un", "material", 4.9],
  ["Forma de madeira compensada 12 mm", "m²", "material", 38.0],
  ["Madeira serrada 5x5 cm", "m", "material", 9.5],
  ["Tela soldada Q92", "m²", "material", 9.8],
  ["Telha trapezoidal galvalume 0,50 mm", "m²", "material", 61.0],
  ["Telha termoacústica 30 mm", "m²", "material", 128.0],
  ["Perfil U enrijecido 127x60x20 #2,25", "kg", "material", 9.4],
  ["Chapa de aço ASTM A36 4,75 mm", "kg", "material", 7.1],
  ["Parafuso sextavado 3/8 galvanizado", "un", "material", 1.6],
  ["Tinta acrílica fosca 18 L", "un", "material", 389.0],
  ["Eletroduto PVC 3/4", "m", "material", 4.2],
  ["Cabo flexível 10 mm²", "m", "material", 11.5],
  ["Disjuntor tripolar 63 A", "un", "material", 118.0],
  ["Luminária LED industrial 150 W", "un", "material", 420.0],
  ["Tubo PVC esgoto 100 mm", "m", "material", 24.0],
  ["Manta asfáltica 4 mm", "m²", "material", 52.0],
  ["Diesel S10", "l", "material", 5.99],
  ["Locação de retroescavadeira", "mês", "equipamento", 22000.0],
  ["Locação de guindaste 30 t", "mês", "equipamento", 40000.0],
  ["Locação de caminhão munck", "mês", "equipamento", 27000.0],
  ["Locação de pá carregadeira", "mês", "equipamento", 25000.0],
  ["Betoneira 400 L", "mês", "equipamento", 1800.0],
  ["Gerador 100 kVA", "mês", "equipamento", 9500.0],
  ["Estaca hélice contínua Ø40 cm", "m", "servico", 118.0],
  ["Serviço de armação de aço", "kg", "servico", 3.9],
  ["Serviço de fabricação de formas", "m²", "servico", 21.5],
  ["Montagem de estrutura metálica", "kg", "servico", 4.0],
  ["Montagem de cobertura", "m²", "servico", 32.0],
  ["Terraplanagem e compactação", "m³", "servico", 14.0],
  ["Instalação elétrica de força", "pt", "servico", 190.0],
  ["Pintura de estrutura metálica", "m²", "servico", 27.0],
];

// [nome, custo/hora fictício]
export const CARGOS: readonly (readonly [string, number])[] = [
  ["Servente", 9.6],
  ["Pedreiro", 13.5],
  ["Carpinteiro", 13.5],
  ["Armador", 14.2],
  ["Soldador", 19.0],
  ["Montador de estrutura metálica", 18.0],
  ["Eletricista", 17.5],
  ["Encarregado de obras", 22.7],
  ["Técnico de segurança do trabalho", 24.0],
  ["Engenheiro civil", 85.0],
];

export const TIPOLOGIAS = [
  "Armazém graneleiro",
  "Silo metálico",
  "Casa de máquinas",
  "Barracão industrial",
  "Unidade de beneficiamento de grãos",
  "Galpão de classificação",
] as const;
export const UFS = ["MT", "GO", "MS", "PR", "RS", "BA", "MG", "SP"] as const;
export const STATUS_OBRA = ["concluida", "concluida", "concluida", "em_andamento", "planejada"] as const;
// Pesos da revisão simulada (status do item, peso)
export const REVISAO_ITEM = [
  ["aprovado", 70],
  ["corrigido", 10],
  ["rejeitado", 5],
  ["pendente", 15],
] as const;
export const STATUS_ORCAMENTO = ["rascunho", "validado", "enviado", "enviado", "aprovado", "aprovado", "recusado"] as const;

// Palavras para nomes inventados (sem relação com pessoas ou empresas reais).
export const PRIMEIROS_NOMES = [
  "Ana", "Bruno", "Carla", "Diego", "Elisa", "Fábio", "Giovana", "Heitor", "Irene", "Jorge", "Karina", "Lucas",
  "Marina", "Nelson", "Olívia", "Paulo", "Quitéria", "Rafael", "Sabrina", "Tiago", "Úrsula", "Vítor", "Wanda",
  "Xavier", "Yara", "Zeca",
];
export const SOBRENOMES = [
  "Almeida", "Barros", "Cardoso", "Duarte", "Esteves", "Farias", "Guedes", "Holanda", "Ibarra", "Junqueira",
  "Klein", "Lacerda", "Moraes", "Nogueira", "Ornelas", "Pacheco", "Queiroz", "Rangel", "Siqueira", "Tavares",
  "Uchoa", "Valadares", "Werneck", "Ximenes", "Yamada", "Zanetti",
];
export const NUCLEOS_EMPRESA = [
  "Aurora", "Boreal", "Cerrado", "Delta", "Esmeralda", "Fronteira", "Granito", "Horizonte", "Imperial", "Jacarandá",
  "Kappa", "Litoral", "Mirante", "Nascente", "Oásis", "Planalto", "Quartzo", "Raízes", "Safira", "Topázio",
];
export const RAMOS_EMPRESA = [
  "Construções", "Engenharia", "Materiais", "Estruturas", "Locações", "Serviços", "Agroindustrial", "Metálicas",
];
export const CIDADES = [
  "Vila Nova do Cerrado", "Santa Alvorada", "Porto da Serra", "Campo Verde do Sul", "Rio Claro do Norte",
  "Boa Esperança do Oeste", "São Tomé das Águas", "Ponte Alta", "Lagoa Dourada", "Monte Belo",
];
export const PALAVRAS = [
  "obra", "estrutura", "prazo", "entrega", "fundação", "cobertura", "material", "orçamento", "pedido", "revisão",
  "projeto", "armazém", "medição", "serviço", "contrato", "cronograma", "equipe", "canteiro", "fornecimento",
];
export const SEGMENTOS_BS = [
  "Soluções Integradas", "Obras Rápidas", "Estruturas Sob Medida", "Cobertura e Fechamento", "Fundações Profundas",
  "Montagem Industrial",
];
