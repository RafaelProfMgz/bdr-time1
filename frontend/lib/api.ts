const URL_API = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
const CHAVE_FIREBASE = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
const EMULADOR_FIREBASE = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL?.replace(/\/$/, "");

export const TOKEN_SESSAO = "traco:id-token";
export const firebaseConfigurado = Boolean(CHAVE_FIREBASE || EMULADOR_FIREBASE);
export const firebaseLocal = Boolean(EMULADOR_FIREBASE);

export type EmpresaDaBusca = { id: string; nome: string };

export type Perfil = {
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
  if ([400, 409, 422].includes(resposta.status)) {
    const corpo = (await resposta.json().catch(() => null)) as { detail?: unknown } | null;
    throw new ApiErro(
      resposta.status,
      typeof corpo?.detail === "string" ? corpo.detail : "Dados inválidos. Confira e tente de novo.",
    );
  }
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

const ERROS_CADASTRO: Record<string, string> = {
  EMAIL_EXISTS: "Já existe uma conta com este e-mail. Volte e entre com a sua senha.",
  INVALID_EMAIL: "E-mail inválido.",
  WEAK_PASSWORD: "Senha fraca. Use pelo menos 8 caracteres, com letras e números.",
  OPERATION_NOT_ALLOWED: "O cadastro por e-mail e senha não está habilitado no Firebase.",
  TOO_MANY_ATTEMPTS_TRY_LATER: "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
};

/** Cria a conta no Firebase (e-mail e senha), grava o nome e valida a sessão na API. */
export async function cadastrarComSenha(nome: string, email: string, senha: string): Promise<Perfil> {
  if (!firebaseConfigurado) throw new Error("O acesso por Firebase precisa ser configurado.");
  const base = `${EMULADOR_FIREBASE ? `${EMULADOR_FIREBASE}/identitytoolkit.googleapis.com` : "https://identitytoolkit.googleapis.com"}/v1/accounts`;
  const chave = encodeURIComponent(CHAVE_FIREBASE || "emulator");
  const chamar = async (operacao: string, corpo: object, exigeToken = true) => {
    const resposta = await fetch(`${base}:${operacao}?key=${chave}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...corpo, returnSecureToken: true }),
    });
    const dados = (await resposta.json().catch(() => ({}))) as { idToken?: string; error?: { message?: string } };
    if (!resposta.ok || (exigeToken && !dados.idToken)) {
      const codigo = (dados.error?.message ?? "").split(" ")[0].split(":")[0];
      throw new Error(ERROS_CADASTRO[codigo] ?? "Não foi possível criar a conta. Tente novamente.");
    }
    return dados.idToken ?? "";
  };
  const tokenInicial = await chamar("signUp", { email, password: senha });
  // O nome vai para o perfil do Firebase. A atualização nem sempre devolve token novo,
  // então entra de novo para receber um token que já traz o nome para a API.
  await chamar("update", { idToken: tokenInicial, displayName: nome }, false);
  const idToken = await chamar("signInWithPassword", { email, password: senha });
  const perfil = await api<Perfil>("/auth/me", {}, idToken);
  sessionStorage.setItem(TOKEN_SESSAO, idToken);
  return perfil;
}

const CHAVE_CADASTRO_PENDENTE = "traco:cadastro-pendente";
export type CadastroPendente = { nome: string | null; email: string; via: "senha" | Provedor };

/** Quem entrou mas ainda não tem empresa vai completar o cadastro em /cadastro. */
export function guardarCadastroPendente(dados: CadastroPendente) {
  sessionStorage.setItem(CHAVE_CADASTRO_PENDENTE, JSON.stringify(dados));
}

export function lerCadastroPendente(): CadastroPendente | null {
  try {
    const bruto = sessionStorage.getItem(CHAVE_CADASTRO_PENDENTE);
    return bruto && sessionStorage.getItem(TOKEN_SESSAO) ? (JSON.parse(bruto) as CadastroPendente) : null;
  } catch {
    return null;
  }
}

export function limparCadastroPendente() {
  sessionStorage.removeItem(CHAVE_CADASTRO_PENDENTE);
}

export type Provedor = "google" | "microsoft";

const PROJETO_FIREBASE = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const DOMINIO_AUTH_FIREBASE =
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || (PROJETO_FIREBASE ? `${PROJETO_FIREBASE}.firebaseapp.com` : undefined);

export async function autenticarComProvedor(provedor: Provedor): Promise<Perfil> {
  if (!CHAVE_FIREBASE || !DOMINIO_AUTH_FIREBASE) {
    throw new Error("O acesso por Google ou Microsoft precisa ser configurado.");
  }
  const { getApps, initializeApp } = await import("firebase/app");
  const { GoogleAuthProvider, OAuthProvider, connectAuthEmulator, getAuth, signInWithPopup } = await import("firebase/auth");

  const app = getApps()[0] ?? initializeApp({ apiKey: CHAVE_FIREBASE, authDomain: DOMINIO_AUTH_FIREBASE, projectId: PROJETO_FIREBASE });
  const auth = getAuth(app);
  if (EMULADOR_FIREBASE && !auth.emulatorConfig) connectAuthEmulator(auth, EMULADOR_FIREBASE, { disableWarnings: true });

  let idToken: string;
  try {
    const credencial = await signInWithPopup(
      auth,
      provedor === "google" ? new GoogleAuthProvider() : new OAuthProvider("microsoft.com"),
    );
    idToken = await credencial.user.getIdToken();
  } catch (erro) {
    const codigo = (erro as { code?: string }).code ?? "";
    if (codigo === "auth/popup-closed-by-user" || codigo === "auth/cancelled-popup-request") {
      throw new Error("Login cancelado.");
    }
    if (codigo === "auth/operation-not-allowed") {
      throw new Error(`O login com ${provedor === "google" ? "Google" : "Microsoft"} não está habilitado no Firebase.`);
    }
    if (codigo === "auth/popup-blocked") throw new Error("O navegador bloqueou a janela de login. Permita pop-ups e tente de novo.");
    throw new Error("Não foi possível entrar. Tente novamente.");
  }
  const perfil = await api<Perfil>("/auth/me", {}, idToken);
  sessionStorage.setItem(TOKEN_SESSAO, idToken);
  return perfil;
}

export type EnderecoDaEmpresa = {
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string | null;
  bairro: string;
  cidade: string;
  uf: string;
};

export type NovaEmpresa = { nome: string; cnpj?: string; endereco?: EnderecoDaEmpresa; termos_versao?: string };

export function criarEmpresa(dados: NovaEmpresa | string): Promise<EmpresaDaBusca> {
  const corpo = typeof dados === "string" ? { nome: dados } : dados;
  return api("/empresas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
}

/** Chamada à API na empresa ativa: JSON (objeto) ou upload (FormData). */
export function chamarApi<T>(empresa: string, caminho: string, metodo: "POST", corpo: object | FormData): Promise<T> {
  const headers: Record<string, string> = { "X-Empresa-Id": empresa };
  let body: BodyInit;
  if (corpo instanceof FormData) body = corpo;
  else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(corpo);
  }
  return api(caminho, { method: metodo, headers, body });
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
