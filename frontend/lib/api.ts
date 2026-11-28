import { getFirebaseAuth } from "@/lib/firebase";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Chama a API com o ID token do Firebase (o SDK renova o token sozinho).
 * Nunca registrar o token em log.
 */
export async function apiFetch<T>(caminho: string, init: RequestInit = {}): Promise<T> {
  const usuario = getFirebaseAuth().currentUser;
  if (!usuario) throw new ApiError(401, "sessão encerrada");
  const token = await usuario.getIdToken();

  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  const resp = await fetch(`${API_URL}${caminho}`, { ...init, headers });
  if (!resp.ok) {
    let detalhe = resp.statusText;
    try {
      const corpo = (await resp.json()) as { detail?: unknown };
      if (typeof corpo.detail === "string") detalhe = corpo.detail;
    } catch {
      // corpo sem JSON: fica o statusText
    }
    throw new ApiError(resp.status, detalhe);
  }
  return (await resp.json()) as T;
}

// Contrato de GET /auth/me conforme docs/migrations/README.md (fluxo de login, passo 8).
export type EmpresaDoUsuario = {
  id: string;
  nome: string;
  grupo: string;
  permissoes: string[];
};

export type UsuarioAtual = {
  id: string;
  email: string;
  nome: string | null;
  empresas: EmpresaDoUsuario[];
};

export function buscarUsuarioAtual(): Promise<UsuarioAtual> {
  return apiFetch<UsuarioAtual>("/auth/me");
}
