import { Module } from "@nestjs/common";
import { EmpresaModule } from "../empresa/empresa.module";
import { ExportacaoService } from "./application/exportacao.service";
import { ExportacaoPostgres } from "./infra/exportacao-postgres";
import { gerarXlsx } from "./infra/xlsx";
import { ExportacaoController } from "./presentation/http/exportacao.controller";

@Module({
  imports: [EmpresaModule],
  controllers: [ExportacaoController],
  providers: [
    ExportacaoPostgres,
    {
      provide: ExportacaoService,
      inject: [ExportacaoPostgres],
      useFactory: (dados: ExportacaoPostgres) => new ExportacaoService(dados, gerarXlsx),
    },
  ],
})
export class ExportacaoModule {}
