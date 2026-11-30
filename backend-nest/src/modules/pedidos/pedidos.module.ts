import { Module } from "@nestjs/common";
import { EmpresaModule } from "../empresa/empresa.module";
import { PedidosService } from "./application/pedidos.service";
import type { ConfigProcessamento } from "./application/portas";
import { CONFIG_PROCESSAMENTO, lerConfigProcessamento } from "./infra/config-processamento";
import { ProcessamentoHttp } from "./infra/processamento-http";
import { PedidosController } from "./presentation/http/pedidos.controller";
import { PodeCriarOrcamento } from "./presentation/http/permissao.guard";

@Module({
  imports: [EmpresaModule],
  controllers: [PedidosController],
  providers: [
    PodeCriarOrcamento,
    { provide: CONFIG_PROCESSAMENTO, useFactory: () => lerConfigProcessamento() },
    {
      provide: PedidosService,
      inject: [CONFIG_PROCESSAMENTO],
      useFactory: (config: ConfigProcessamento) => new PedidosService(new ProcessamentoHttp(config)),
    },
  ],
})
export class PedidosModule {}
