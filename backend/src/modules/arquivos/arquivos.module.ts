import { Module } from "@nestjs/common";
import { CONFIG, type Config } from "../../infra/config/config";
import { EmpresaModule } from "../empresa/empresa.module";
import { ArquivosService } from "./application/arquivos.service";
import { ArmazenamentoS3 } from "./infra/armazenamento-s3";
import { ArquivosPostgres } from "./infra/arquivos-postgres";
import { ArquivosController } from "./presentation/http/arquivos.controller";

@Module({
  imports: [EmpresaModule],
  controllers: [ArquivosController],
  providers: [
    ArquivosPostgres,
    { provide: ArmazenamentoS3, inject: [CONFIG], useFactory: (config: Config) => new ArmazenamentoS3(config.aws, config.timeout, config.s3EndpointPublico) },
    {
      provide: ArquivosService, inject: [ArquivosPostgres, ArmazenamentoS3],
      useFactory: (repositorio: ArquivosPostgres, armazenamento: ArmazenamentoS3) => new ArquivosService(repositorio, armazenamento),
    },
  ],
})
export class ArquivosModule {}
