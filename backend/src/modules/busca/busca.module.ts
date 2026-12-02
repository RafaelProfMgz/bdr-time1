import { Module } from "@nestjs/common";
import { CONFIG, type Config } from "../../infra/config/config";
import { EmpresaModule } from "../empresa/empresa.module";
import { BuscaService } from "./application/busca.service";
import type { Acesso, Medidas, ParametrosItensOrcados, ResultadoItensOrcados } from "./domain/busca";
import type { Ator } from "../empresa/application/empresa.service";
import { BuscaPostgres } from "./infra/busca-postgres";
import { criarMeiliHttp } from "./infra/meili-http";
import { BuscaController } from "./presentation/http/busca.controller";

export { BuscaIndisponivel } from "./domain/busca";
export type {
  Acesso, CampoFaixa, ItemOrcado, Medidas, ParametrosItensOrcados, ResultadoItensOrcados,
} from "./domain/busca";

/** Áreas do acervo cujas consultas o cache de busca guarda por empresa. */
export type DominioBusca = "itens" | "textos" | "obras" | "orcamentos" | "historico";

/**
 * Interface pública do módulo de busca para os outros módulos (injete `BuscaPublica`).
 * Quem chama já autorizou o ator e a empresa; esta interface não revalida acesso.
 */
export abstract class BuscaPublica {
  /**
   * Ids das obras candidatas da empresa para o ranking do Planejar (pré-filtro no Meilisearch).
   * Carregue o que a pessoa pode ver a partir dos ids no Postgres. Com o Meilisearch fora do ar
   * lança `BuscaIndisponivel`; nunca devolve lista vazia no lugar da falha.
   */
  abstract selecionarCandidatos(
    empresaId: string, tipologia: string, medidas?: Medidas,
  ): Promise<{ ids: number[]; fatorFaixa: number | null }>;

  /**
   * Itens revisados das planilhas da empresa do `acesso`, pelo mesmo caminho de `GET /busca/itens`: filtro de
   * empresa no Meilisearch e confirmação no Postgres sob o RLS do `ator`. Só devolve o que o Postgres confirma.
   * Com o Meilisearch fora do ar lança `BuscaIndisponivel`; nunca devolve lista vazia no lugar da falha.
   * `fornecedor` exige `insumo:ver` em `acesso.permissoes`; sem ela lança `ErroAcesso` 403.
   */
  abstract buscarItens(ator: Ator, acesso: Acesso, parametros: ParametrosItensOrcados): Promise<ResultadoItensOrcados>;

  /**
   * Descarta o que o cache de busca guarda da empresa no domínio. Escritores chamam depois do commit.
   * Ainda não há cache de busca: a chamada não faz nada e existe para que os escritores já a usem.
   * Quando o cache entrar, a falha da invalidação não pode derrubar a escrita já confirmada.
   */
  abstract invalidar(empresaId: string, dominio: DominioBusca): Promise<void>;
}

class BuscaPublicaImpl extends BuscaPublica {
  constructor(private readonly busca: BuscaService) {
    super();
  }

  selecionarCandidatos(empresaId: string, tipologia: string, medidas?: Medidas) {
    return this.busca.selecionarCandidatos(empresaId, tipologia, medidas);
  }

  buscarItens(ator: Ator, acesso: Acesso, parametros: ParametrosItensOrcados) {
    return this.busca.itensOrcados(ator, acesso, parametros);
  }

  async invalidar(): Promise<void> {
    // Sem cache de busca ainda: nada a invalidar.
  }
}

@Module({
  imports: [EmpresaModule],
  controllers: [BuscaController],
  exports: [BuscaPublica],
  providers: [
    BuscaPostgres,
    {
      provide: BuscaService,
      inject: [CONFIG, BuscaPostgres],
      useFactory: (config: Config, dados: BuscaPostgres) =>
        new BuscaService(criarMeiliHttp(config), dados),
    },
    { provide: BuscaPublica, inject: [BuscaService], useFactory: (busca: BuscaService) => new BuscaPublicaImpl(busca) },
  ],
})
export class BuscaModule {}
