import { ErroAcesso } from "../../empresa/domain/acesso";
import type { Ator } from "../../empresa/application/empresa.service";
import { validarAprovacao, type PedidoAprovacao } from "../domain/revisao-lote";
import type { SessaoEmpresa } from "./precos.service";

export interface FiltroAbas {
  busca?: string;
  limite: number;
  deslocamento: number;
}

export interface AbaDoDocumento {
  documentoId: number;
  aba: string;
}

export interface AprovacaoDaAba extends PedidoAprovacao, AbaDoDocumento {}

export interface ResultadoAprovacao {
  documento_id: number;
  aba: string;
  aprovadas: number;
  ignoradas_com_alerta: number;
}

export interface RevisaoLoteTransacao {
  listar(filtro: FiltroAbas): Promise<object>;
  detalhar(aba: AbaDoDocumento): Promise<object | undefined>;
  aprovar(pedido: AprovacaoDaAba, usuarioId: string): Promise<ResultadoAprovacao | undefined>;
}

export interface RevisaoLoteRepositorio {
  transacao<T>(
    ator: Ator, empresa: string | undefined, permissao: string,
    executar: (tx: RevisaoLoteTransacao, sessao: SessaoEmpresa) => Promise<T>,
  ): Promise<T>;
}

export type ResultadoAprovacaoEmLote = { resultado: ResultadoAprovacao } | { invalida: string };

const PERMISSAO = "insumo:gerenciar";
const NAO_ENCONTRADA = "Aba não encontrada.";

export class RevisaoLoteService {
  constructor(private readonly repositorio: RevisaoLoteRepositorio) {}

  listar(ator: Ator, empresa: string | undefined, filtro: FiltroAbas) {
    return this.repositorio.transacao(ator, empresa, PERMISSAO, (tx) => tx.listar(filtro));
  }

  detalhar(ator: Ator, empresa: string | undefined, aba: AbaDoDocumento) {
    return this.repositorio.transacao(ator, empresa, PERMISSAO, async (tx) => {
      const detalhe = await tx.detalhar(aba);
      if (!detalhe) throw new ErroAcesso(404, NAO_ENCONTRADA);
      return detalhe;
    });
  }

  aprovar(ator: Ator, empresa: string | undefined, pedido: AprovacaoDaAba): Promise<ResultadoAprovacaoEmLote> {
    return this.repositorio.transacao(ator, empresa, PERMISSAO, async (tx, sessao) => {
      const erro = validarAprovacao(pedido);
      if (erro) return { invalida: erro };
      const resultado = await tx.aprovar(pedido, sessao.usuarioId);
      if (!resultado) throw new ErroAcesso(404, NAO_ENCONTRADA);
      return { resultado };
    });
  }
}
