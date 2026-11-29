export type PlanoDaEmpresa = {
  codigo: string;
  nome: string;
  max_usuarios: number | null;
};

export type EmpresaDetalhe = {
  id: string;
  nome: string;
  cnpj: string | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  plano: string;
  grupo: string;
  max_usuarios: number | null;
  pode_gerenciar_membros: boolean;
};

export type MembroDaEmpresa = {
  id: string;
  usuario_id: string;
  email: string;
  nome: string | null;
  grupo: string;
  ativo: boolean;
};

export const GRUPOS_DA_EMPRESA: Record<string, string> = {
  admin: "Administrador",
  comercial: "Comercial",
  engenheiro: "Engenharia",
};

export function formatarCnpj(cnpj: string) {
  return cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}
