import { Module } from "@nestjs/common";
import { CONFIG, type Config } from "../../infra/config/config";
import { logger } from "../../infra/logging/log";
import { BuscaModule, BuscaPublica } from "../busca/busca.module";
import { EmpresaModule } from "../empresa/empresa.module";
import { PlanejamentoService } from "./application/planejamento.service";
import { CandidatosDaBusca } from "./infra/candidatos-busca";
import { ItensDaBusca } from "./infra/itens-busca";
import { ModeloBedrock } from "./infra/modelo-linguagem";
import { PlanejamentoPostgres } from "./infra/planejamento-postgres";
import { SimilaridadeHttp } from "./infra/similaridade-http";
import { validarChaves } from "./presentation/http/planejamento.dto";
import { PlanejamentoController } from "./presentation/http/planejamento.controller";

@Module({
  imports: [EmpresaModule, BuscaModule],
  controllers: [PlanejamentoController],
  providers: [
    PlanejamentoPostgres,
    {
      provide: PlanejamentoService,
      inject: [CONFIG, PlanejamentoPostgres, BuscaPublica],
      useFactory: (config: Config, dados: PlanejamentoPostgres, busca: BuscaPublica) => new PlanejamentoService({
        dados,
        candidatos: new CandidatosDaBusca(busca),
        itens: new ItensDaBusca(busca),
        ranking: new SimilaridadeHttp({
          url: config.similaridadeUrl,
          timeoutMs: config.similaridadeTimeoutMs,
          maxCorpoBytes: config.similaridadeMaxCorpoBytes,
          maxRespostaBytes: config.similaridadeMaxRespostaBytes,
        }),
        modelo: new ModeloBedrock(config),
        validarChaves,
        nomeDoModelo: config.bedrockModelo,
        avisar: (mensagem) => logger.warn(mensagem, "Assistente"),
      }),
    },
  ],
})
export class PlanejamentoModule {}
