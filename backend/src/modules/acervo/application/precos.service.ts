import { ErroAcesso } from "../../empresa/domain/acesso";
import type { Ator } from "../../empresa/application/empresa.service";
import { planejarRevisao, type PlanoRevisao, type PrecoAtual, type Revisao } from "../domain/preco";
import type { FiltroPrecoDeReferencia, PrecosDeReferencia } from "../domain/publico";

export interface FiltroPrecos {
  busca?: string;
  categoria?: string;
  limite: number;
  deslocamento: number;
}

export interface SessaoEmpresa {
  usuarioId: string;
  permissoes: readonly string[];
}

export interface PrecosTransacao {
  listar(filtro: FiltroPrecos): Promise<object>;
  detalhar(id: string): Promise<object | undefined>;
  /** Preços revisados (planilhas aprovadas ou corrigidas e tabela de fornecedores) que casam com todas as palavras da busca. */
  consultarReferencias(filtro: FiltroPrecoDeReferencia): Promise<PrecosDeReferencia>;
  bloquear(id: string): Promise<PrecoAtual | undefined>;
  aplicar(atual: PrecoAtual, plano: PlanoRevisao, usuarioId: string): Promise<void>;
}

export interface PrecosRepositorio {
  transacao<T>(
    ator: Ator, empresa: string | undefined, permissao: string,
    executar: (tx: PrecosTransacao, sessao: SessaoEmpresa) => Promise<T>,
  ): Promise<T>;
}

export type ResultadoRevisao = { preco: object } | { invalida: string };

const NAO_ENCONTRADO = "Preço não encontrado.";

export class PrecosService {
  constructor(private readonly repositorio: PrecosRepositorio) {}

  listar(ator: Ator, empresa: string | undefined, filtro: FiltroPrecos) {
    return this.repositorio.transacao(ator, empresa, "preco:ver", (tx) => tx.listar(filtro));
  }

  consultarReferencias(ator: Ator, empresa: string | undefined, filtro: FiltroPrecoDeReferencia) {
    return this.repositorio.transacao(ator, empresa, "preco:ver", (tx) => tx.consultarReferencias(filtro));
  }

  detalhar(ator: Ator, empresa: string | undefined, id: string) {
    return this.repositorio.transacao(ator, empresa, "preco:ver", async (tx) => {
      const preco = await tx.detalhar(id);
      if (!preco) throw new ErroAcesso(404, NAO_ENCONTRADO);
      return preco;
    });
  }

  revisar(ator: Ator, empresa: string | undefined, id: string, revisao: Revisao): Promise<ResultadoRevisao> {
    return this.repositorio.transacao(ator, empresa, "insumo:gerenciar", async (tx, sessao) => {
      const atual = await tx.bloquear(id);
      if (!atual) throw new ErroAcesso(404, NAO_ENCONTRADO);
      const revisado = planejarRevisao(atual, revisao);
      if ("erro" in revisado) return { invalida: revisado.erro };
      await tx.aplicar(atual, revisado.plano, sessao.usuarioId);
      const preco = await tx.detalhar(id);
      if (!preco) throw new ErroAcesso(404, NAO_ENCONTRADO);
      const enviado = revisado.plano.mudancas.preco_unitario;
      return { preco: enviado === undefined ? preco : { ...preco, preco_unitario: enviado } };
    });
  }
}
