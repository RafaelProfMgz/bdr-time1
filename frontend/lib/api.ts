const URL_API = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
const CHAVE_FIREBASE = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
const EMULADOR_FIREBASE = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL?.replace(/\/$/, "");

export const TOKEN_SESSAO = "traco:id-token";
export const firebaseConfigurado = Boolean(CHAVE_FIREBASE || EMULADOR_FIREBASE);
export const firebaseLocal = Boolean(EMULADOR_FIREBASE);

export type EmpresaDaBusca = { id: string; nome: string };

type Perfil = {
  usuario: { nome: string | null; email: string };
  empresas: EmpresaDaBusca[];
};

export type ItemDaBusca = {
  id: string;
  obra_id: number;
  obra_nome: string;
  nome_arquivo: string;
  revisao: string | null;
  aba: string;
  linha: number;
  descricao: string;
  unidade: string | null;
  quantidade: string | null;
  insumo_codigo: string | null;
  insumo_nome: string | null;
};

export type ResultadoDaBusca = { itens: ItemDaBusca[]; proximo_offset: number | null };

export class ApiErro extends Error {
  constructor(public readonly status: number, mensagem: string) {
    super(mensagem);
  }
}

async function api<T>(caminho: string, opcoes: RequestInit = {}, token?: string): Promise<T> {
  if (!URL_API) throw new Error("O endereço da API do Traço precisa ser configurado.");
  const idToken = token ?? sessionStorage.getItem(TOKEN_SESSAO);
  if (!idToken) throw new Error("Entre com a sua conta do Traço para consultar o acervo.");

  const headers = new Headers(opcoes.headers);
  headers.set("Authorization", `Bearer ${idToken}`);
  let resposta: Response;
  try {
    resposta = await fetch(`${URL_API}${caminho}`, { ...opcoes, headers, cache: "no-store" });
  } catch {
    throw new Error("Não foi possível conectar à API do Traço.");
  }
  if (resposta.status === 401) throw new Error("Sessão expirada. Saia e entre novamente.");
  if (resposta.status === 403) throw new Error("Você não tem acesso a esta empresa ou acervo.");
  if (resposta.status === 404) throw new ApiErro(404, "Registro não encontrado nesta empresa.");
  if (resposta.status === 503) throw new Error("Busca temporariamente indisponível.");
  if (!resposta.ok) throw new Error("Não foi possível concluir a operação.");
  return (await resposta.json()) as T;
}

export async function autenticar(email: string, senha: string, criarContaLocal = false): Promise<Perfil> {
  if (!firebaseConfigurado) throw new Error("O acesso por Firebase precisa ser configurado.");
  const endpoint = EMULADOR_FIREBASE
    ? `${EMULADOR_FIREBASE}/identitytoolkit.googleapis.com`
    : "https://identitytoolkit.googleapis.com";
  const chave = CHAVE_FIREBASE || "emulator";
  const cadastrar = criarContaLocal && firebaseLocal;
  const operacao = cadastrar ? "signUp" : "signInWithPassword";
  const resposta = await fetch(
    `${endpoint}/v1/accounts:${operacao}?key=${encodeURIComponent(chave)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: senha, returnSecureToken: true }),
    },
  );
  if (!resposta.ok) {
    throw new Error(cadastrar
      ? "Não foi possível criar a conta local. Se ela já existir, entre com sua senha."
      : "Não foi possível entrar. Confira o e-mail e a senha.");
  }
  const { idToken } = (await resposta.json()) as { idToken: string };
  const perfil = await api<Perfil>("/auth/me", {}, idToken);
  sessionStorage.setItem(TOKEN_SESSAO, idToken);
  return perfil;
}

export function criarEmpresa(nome: string): Promise<EmpresaDaBusca> {
  return api("/empresas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nome }),
  });
}

export function consultarAcervo<T>(empresa: string, caminho: string, signal?: AbortSignal): Promise<T> {
  return api(caminho, { headers: { "X-Empresa-Id": empresa }, signal });
}

export function buscarItens(
  empresa: string,
  termo: string,
  obra: string,
  offset: number,
): Promise<ResultadoDaBusca> {
  const parametros = new URLSearchParams({ q: termo, offset: String(offset) });
  if (obra) parametros.set("obra_id", obra);
  return api(`/busca/itens?${parametros}`, { headers: { "X-Empresa-Id": empresa } });
}
