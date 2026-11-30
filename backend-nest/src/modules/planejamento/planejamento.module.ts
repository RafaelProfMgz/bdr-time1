import { Module } from "@nestjs/common";
import { logger } from "../../infra/logging/log";
import { BuscaModule, BuscaPublica } from "../busca/busca.module";
import { EmpresaModule } from "../empresa/empresa.module";
import { PlanejamentoService } from "./application/planejamento.service";
import { CandidatosDaBusca } from "./infra/candidatos-busca";
import { CONFIG_PLANEJAMENTO, lerConfigPlanejamento, type ConfigPlanejamento } from "./infra/config-planejamento";
import { ModeloSemCliente } from "./infra/modelo-linguagem";
import { PlanejamentoPostgres } from "./infra/planejamento-postgres";
import { SimilaridadeHttp } from "./infra/similaridade-http";
import { validarChaves } from "./presentation/http/planejamento.dto";
import { PlanejamentoController } from "./presentation/http/planejamento.controller";

@Module({
  imports: [EmpresaModule, BuscaModule],
  controllers: [PlanejamentoController],
  providers: [
    { provide: CONFIG_PLANEJAMENTO, useFactory: () => lerConfigPlanejamento() },
    PlanejamentoPostgres,
    {
      provide: PlanejamentoService,
      inject: [CONFIG_PLANEJAMENTO, PlanejamentoPostgres, BuscaPublica],
      useFactory: (config: ConfigPlanejamento, dados: PlanejamentoPostgres, busca: BuscaPublica) => new PlanejamentoService({
        dados,
        candidatos: new CandidatosDaBusca(busca),
        ranking: new SimilaridadeHttp(config.similaridade),
        modelo: new ModeloSemCliente(config.bedrock),
        validarChaves,
        nomeDoModelo: config.bedrock.modelo,
        avisar: (mensagem) => logger.warn(mensagem, "Assistente"),
      }),
    },
  ],
})
export class PlanejamentoModule {}
