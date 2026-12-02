import { aparar, prefixo } from "./assistente";
import { normalizar } from "./calculos";
import { ErroFerramenta } from "./ferramentas";

export const MAX_ITENS_INFORMADOS = 300;
export const LIMITE_ITEM_INFORMADO = 200;

/** Item de conferência e os termos (já sem acento e em minúsculas) que, achados num item informado, o dão por levantado. */
export interface ItemDeConferencia {
  item: string;
  termos: string[];
}

export interface ListaDeConferencia {
  tipologia: string;
  /** Termos que identificam a tipologia no texto pedido, do mais específico ao mais geral. */
  nomes: string[];
  itens: ItemDeConferencia[];
}

const i = (item: string, ...termos: string[]): ItemDeConferencia => ({ item, termos });

const COMUNS: ItemDeConferencia[] = [
  i("Mobilização e canteiro de obras", "mobilizacao", "canteiro"),
  i("Terraplenagem", "terraplen", "corte e aterro", "aterro"),
  i("Drenagem pluvial", "drenagem", "dreno", "aguas pluviais", "pluvial"),
  i("SPDA (para-raios)", "spda", "para raio", "pararaio", "descarga atmosferica"),
  i("Aterramento", "aterramento"),
  i("Combate a incêndio", "incendio", "hidrante", "extintor", "ppci"),
  i("Entrada de energia e subestação", "entrada de energia", "subestacao", "transformador"),
  i("Iluminação externa", "iluminacao externa"),
  i("Pavimentação externa e acessos", "pavimentacao", "pavimento", "acessos", "via de acesso", "cascalhamento"),
  i("Cercamento e portaria", "cercamento", "cerca", "alambrado", "muro", "portaria"),
];

const ELETRICA = i("Instalações elétricas e painéis (CCM)", "eletric", "painel", "paineis", "ccm", "quadro de comando");
const FUNDACAO = i("Fundação", "fundacao", "sapata", "estaca", "radier", "bloco de coroamento");
const AERACAO = i("Aeração (ventiladores e dutos)", "aeracao", "ventilador", "insuflamento");
const TERMOMETRIA = i("Termometria", "termometria", "termometr");
const ELEVADOR = i("Elevador de canecas", "elevador", "canecas");
const TRANSPORTADORES = i("Transportadores (correia, redler ou rosca)", "transportador", "correia", "redler", "rosca", "fita");
const PASSARELAS = i("Passarelas, escadas e guarda-corpos", "passarela", "escada", "guarda corpo");
const CAPTACAO_PO = i("Captação de pó (ciclone e filtros)", "captacao de po", "ciclone", "filtro de manga", "despoeiramento");
const COBERTURA = i("Cobertura (telhas, calhas e rufos)", "cobertura", "telha", "telhado", "calha", "rufo");

export const LISTAS: ListaDeConferencia[] = [
  {
    tipologia: "UBG (unidade de beneficiamento de grãos)",
    nomes: ["ubg", "unidade de beneficiamento", "beneficiamento de graos"],
    itens: [
      FUNDACAO, i("Moega de recepção", "moega"), i("Tombador", "tombador"), i("Máquina de pré-limpeza e limpeza", "limpeza"),
      i("Secador", "secador"), i("Silos pulmão e de armazenagem", "silo"), ELEVADOR, TRANSPORTADORES, CAPTACAO_PO,
      i("Balança rodoviária", "balanca"), i("Classificação e laboratório", "classificacao", "laboratorio"),
      ELETRICA, PASSARELAS,
    ],
  },
  {
    tipologia: "armazém graneleiro",
    nomes: ["armazem graneleiro", "graneleiro", "armazem", "armazens"],
    itens: [
      FUNDACAO, i("Estrutura e fechamento lateral", "estrutura", "fechamento", "pilar"), COBERTURA,
      i("Piso e impermeabilização", "piso", "impermeabiliza"), i("Túnel de recalque (fundo em V)", "tunel", "fundo em v", "recalque"),
      AERACAO, TERMOMETRIA, TRANSPORTADORES, ELEVADOR, PASSARELAS, ELETRICA,
    ],
  },
  {
    tipologia: "silo metálico",
    nomes: ["silo metalico", "silo"],
    itens: [
      i("Fundação (anel ou laje)", "fundacao", "anel", "laje", "radier", "estaca"), AERACAO, TERMOMETRIA,
      i("Rosca varredora", "varredora"), i("Transportador de descarga", "transportador", "descarga", "redler", "rosca"),
      ELEVADOR, PASSARELAS, ELETRICA,
    ],
  },
  {
    tipologia: "moega",
    nomes: ["moega"],
    itens: [
      i("Escavação e contenção", "escavacao", "contencao"), i("Estrutura de concreto da moega", "concreto", "estrutura"),
      i("Impermeabilização", "impermeabiliza"), i("Grelha", "grelha"), i("Poço de drenagem e bombeamento", "poco", "bomba"),
      i("Transportador de saída", "transportador", "correia", "redler", "rosca"), i("Rampa de acesso", "rampa"), COBERTURA,
    ],
  },
  {
    tipologia: "tombador",
    nomes: ["tombador"],
    itens: [
      FUNDACAO, i("Plataforma do tombador", "plataforma"), i("Sistema hidráulico", "hidraulic", "cilindro"),
      i("Casa de comando", "casa de comando", "comando"), i("Moega de recepção", "moega"), i("Rampa de acesso", "rampa"),
      COBERTURA, ELETRICA,
    ],
  },
  {
    tipologia: "secador",
    nomes: ["secador"],
    itens: [
      i("Base e fundação", "base", "fundacao"), i("Fornalha", "fornalha", "queimador"),
      i("Depósito de lenha ou biomassa", "lenha", "biomassa", "cavaco"), CAPTACAO_PO, ELEVADOR, PASSARELAS, ELETRICA,
    ],
  },
  {
    tipologia: "galpão/barracão",
    nomes: ["galpao", "galpoes", "barracao", "barracoes"],
    itens: [
      FUNDACAO, i("Estrutura (pilares e tesouras)", "estrutura", "pilar", "tesoura", "pre moldad", "metalica"), COBERTURA,
      i("Fechamento lateral", "fechamento", "alvenaria", "tapamento"), i("Piso industrial", "piso"),
      i("Portões e esquadrias", "portao", "portoes", "esquadria", "janela"), i("Ventilação (lanternim ou exaustores)", "ventilacao", "lanternim", "exaustor"),
      ELETRICA,
    ],
  },
];

export const TIPOLOGIAS_COM_LISTA = LISTAS.map(({ tipologia }) => tipologia);

export function listaDaTipologia(texto: string): ListaDeConferencia | undefined {
  const alvo = ` ${normalizar(texto)} `;
  return LISTAS.find(({ nomes }) => nomes.some((nome) => alvo.includes(` ${nome} `) || alvo.includes(` ${nome}s `)));
}

/** Itens da lista fixa da tipologia (mais os comuns a toda obra) que não aparecem entre os itens já levantados. */
export function itensFaltantes(entrada: Record<string, unknown>) {
  const pedida = typeof entrada.tipologia === "string" ? aparar(entrada.tipologia) : "";
  if (!pedida) throw new ErroFerramenta("informe a tipologia");
  const lista = listaDaTipologia(pedida);
  if (!lista) throw new ErroFerramenta(`tipologia sem lista de conferência; use uma de: ${TIPOLOGIAS_COM_LISTA.join("; ")}`);
  const bruto = entrada.itens;
  if (!Array.isArray(bruto) || bruto.some((item) => typeof item !== "string")) {
    throw new ErroFerramenta("itens deve ser uma lista de textos (pode ser vazia)");
  }
  if (bruto.length > MAX_ITENS_INFORMADOS) throw new ErroFerramenta(`informe no máximo ${MAX_ITENS_INFORMADOS} itens`);
  const informados = (bruto as string[]).map((item) => ` ${normalizar(prefixo(item, LIMITE_ITEM_INFORMADO))} `);
  const conferidos = [...lista.itens, ...COMUNS];
  const presente = ({ termos }: ItemDeConferencia) => termos.some((termo) => informados.some((item) => item.includes(` ${termo}`)));
  return {
    tipologia: lista.tipologia,
    itens_conferidos: conferidos.length,
    faltantes: conferidos.filter((item) => !presente(item)).map(({ item }) => item),
    ja_levantados: conferidos.filter(presente).map(({ item }) => item),
    aviso: "lista de referência para conferência; não substitui o projeto",
  };
}
