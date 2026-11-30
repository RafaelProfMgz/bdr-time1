export interface Usuario {
  id: string;
  email: string;
  nome: string | null;
}

export interface Vinculo {
  id: string;
  nome: string;
  grupo: string;
  permissoes: string[];
}

export interface Conta {
  uid: string;
  email: string;
  nome: string | null;
}

export interface Sessao extends Conta {
  authTime: number;
  metodo: string;
}

export type Endereco = Record<"cep" | "logradouro" | "numero" | "complemento" | "bairro" | "cidade" | "uf", string | null>;
export interface NovaEmpresa {
  nome: string;
  plano: string;
  cnpj?: string | null;
  termos_versao?: string | null;
  endereco?: Endereco | null;
}

export interface Empresa {
  id: string;
  nome: string;
  cnpj: string | null;
}

export interface Plano {
  codigo: string;
  nome: string;
  max_usuarios: number | null;
}

export interface Membro extends Omit<Usuario, "id"> {
  id: string;
  usuario_id: string;
  grupo: string;
  ativo: boolean;
}

export class ErroAcesso extends Error {
  constructor(readonly status: 400 | 401 | 403 | 404 | 409 | 503, message: string) {
    super(message);
  }
}

export const TERMOS_VERSAO = "2026-11-28";
export const GRUPOS = ["admin", "comercial", "engenheiro"] as const;
