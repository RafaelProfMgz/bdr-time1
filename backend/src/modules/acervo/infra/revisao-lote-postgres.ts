import { Injectable } from "@nestjs/common";
import type { PoolClient } from "pg";
import type { SessaoEmpresa } from "../application/precos.service";
import type {
  AbaDoDocumento, AprovacaoDaAba, FiltroAbas, RevisaoLoteRepositorio, RevisaoLoteTransacao,
} from "../application/revisao-lote.service";
import { LIMITE_LINHAS_COM_ALERTA, TAMANHO_AMOSTRA } from "../domain/revisao-lote";
import { EmpresaService, type Ator } from "../../empresa/application/empresa.service";
import { AcessoPostgres } from "../../empresa/infra/acesso-postgres";
import { inteiroJson } from "./inteiro-json";
import { amostraSemAlerta, aprovarAba, contarAbas, linhasComAlerta, listarAbas, parametrosDaBase, resumirAba } from "./revisao-lote.sql";
import { naEmpresa } from "./transacao-empresa";

interface ResumoBruto {
  documento_id: number; nome_arquivo: string; aba: string; total: number; pendentes: number;
  aprovados: number; corrigidos: number; rejeitados: number; com_alerta: number;
}

interface LinhaBruta {
  tabela: string; id: string; linha: number; descricao: string; unidade: string | null; valor: string | null;
  quantidade: string | null; total: string | null; status: string; alertas: string[];
}

const linhaDaApi = ({ id, ...resto }: LinhaBruta) => ({ id: inteiroJson(id), ...resto });

@Injectable()
export class RevisaoLotePostgres implements RevisaoLoteRepositorio {
  constructor(private readonly acesso: AcessoPostgres, private readonly empresas: EmpresaService) {}

  transacao<T>(ator: Ator, empresa: string | undefined, permissao: string,
    executar: (tx: RevisaoLoteTransacao, sessao: SessaoEmpresa) => Promise<T>) {
    return naEmpresa(this.acesso, this.empresas, ator, empresa, permissao, (client, vinculo) =>
      executar(new RevisaoLoteTx(client, vinculo.id), { usuarioId: ator.usuario.id, permissoes: vinculo.permissoes }));
  }
}

export class RevisaoLoteTx implements RevisaoLoteTransacao {
  constructor(private readonly client: PoolClient, private readonly empresa: string) {}

  async listar({ busca, limite, deslocamento }: FiltroAbas) {
    const termo = busca?.trim();
    const filtro = [...parametrosDaBase(this.empresa, null, null), termo ? `%${termo}%` : null];
    const { rows: [{ total }] } = await this.client.query<{ total: number }>(contarAbas, filtro);
    const { rows: itens } = await this.client.query<ResumoBruto>(listarAbas, [...filtro, limite, deslocamento]);
    return { total, itens };
  }

  async detalhar({ documentoId, aba }: AbaDoDocumento) {
    const base = parametrosDaBase(this.empresa, documentoId, aba);
    const { rows: [resumo] } = await this.client.query<ResumoBruto>(resumirAba, base);
    if (!resumo) return undefined;
    const { rows: comAlerta } = await this.client.query<LinhaBruta>(linhasComAlerta, [...base, LIMITE_LINHAS_COM_ALERTA]);
    const { rows: amostra } = await this.client.query<LinhaBruta>(amostraSemAlerta, [...base, TAMANHO_AMOSTRA]);
    return { resumo, linhas_com_alerta: comAlerta.map(linhaDaApi), amostra: amostra.map(linhaDaApi) };
  }

  async aprovar({ documentoId, aba, incluirAlertas, justificativa }: AprovacaoDaAba, usuarioId: string) {
    const depois = {
      revisao: "aprovar", justificativa: justificativa || null, status: "aprovado", lote: true, incluiu_alertas: incluirAlertas,
    };
    const { rows: [resultado] } = await this.client.query<{ existentes: number; aprovadas: number; ignoradas_com_alerta: number }>(
      aprovarAba,
      [...parametrosDaBase(this.empresa, documentoId, aba), incluirAlertas, usuarioId,
        JSON.stringify({ status: "pendente" }), JSON.stringify(depois)],
    );
    if (resultado.existentes === 0) return undefined;
    return { documento_id: documentoId, aba, aprovadas: resultado.aprovadas, ignoradas_com_alerta: resultado.ignoradas_com_alerta };
  }
}
