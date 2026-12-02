import type { Ator } from "../../empresa/application/empresa.service";
import { ErroAcesso } from "../../empresa/domain/acesso";
import type { ReferenciaRevisada } from "../domain/exportacao";
import type { Acesso, ExportacaoDados } from "./portas";

export const EMPRESA_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const EMPRESA_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
export const ATOR: Ator = { uid: "uid-teste", usuario: { id: "11111111-1111-4111-8111-111111111111", email: "a@example.test", nome: null }, origem: {} };

/** Postgres em memória: cada item pertence a uma empresa e só volta para ela, como sob o RLS. */
export class DadosFalsos implements ExportacaoDados {
  readonly pedidos: { empresa: string; ids: string[] }[] = [];
  constructor(readonly itens: (ReferenciaRevisada & { empresa: string })[], readonly permissoes: Record<string, string[]>) {}

  async acessar(_: Ator, empresa: string | undefined, permissao: string): Promise<Acesso> {
    if (!empresa || !(empresa in this.permissoes)) throw new ErroAcesso(403, "Você não tem acesso a esta empresa");
    if (!this.permissoes[empresa].includes(permissao)) throw new ErroAcesso(403, "Sem permissão");
    return { empresa, permissoes: this.permissoes[empresa] };
  }

  async itensRevisados(_: Ator, acesso: Acesso, ids: string[]) {
    this.pedidos.push({ empresa: acesso.empresa, ids });
    return new Map(this.itens
      .filter(({ empresa, id }) => empresa === acesso.empresa && ids.includes(id))
      .map(({ id, valor, unidade, obra, arquivo, revisao, aba, linha, status }): [string, ReferenciaRevisada] =>
        [id, { id, valor, unidade, obra, arquivo, revisao, aba, linha, status }]));
  }
}

export const item = (id: string, empresa: string, extra: Partial<ReferenciaRevisada> = {}): ReferenciaRevisada & { empresa: string } => ({
  id, empresa, valor: "1250.5000", unidade: "m³", obra: "Armazém Norte", arquivo: "orcamento.xlsx", revisao: "R02",
  aba: "Orçamento", linha: 12, status: "aprovado", ...extra,
});
