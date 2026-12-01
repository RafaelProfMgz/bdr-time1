import { Module } from "@nestjs/common";
import { CONFIG, type Config } from "../../infra/config/config";
import { EmpresaModule } from "../empresa/empresa.module";
import { PedidosService } from "./application/pedidos.service";
import { ProcessamentoHttp } from "./infra/processamento-http";
import { TranscribeStreaming } from "./infra/transcribe-streaming";
import { PedidosController } from "./presentation/http/pedidos.controller";
import { PodeCriarOrcamento } from "./presentation/http/permissao.guard";

@Module({
  imports: [EmpresaModule],
  controllers: [PedidosController],
  providers: [
    PodeCriarOrcamento,
    {
      provide: PedidosService,
      inject: [CONFIG],
      useFactory: (config: Config) => new PedidosService(
        new ProcessamentoHttp({ url: config.processamentoUrl, timeoutTextoMs: config.processamentoTimeoutMs }),
        new TranscribeStreaming({ region: config.transcribeRegion, timeoutMs: config.transcribeTimeoutMs }),
      ),
    },
  ],
})
export class PedidosModule {}
