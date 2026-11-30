import { Module } from "@nestjs/common";
import { EmpresaModule } from "../empresa/empresa.module";
import { AcervoService } from "./application/acervo.service";
import { AcervoPostgres } from "./infra/acervo-postgres";
import { AcervoController } from "./presentation/http/acervo.controller";
import { HistoricoController } from "./presentation/http/historico.controller";

@Module({
  imports: [EmpresaModule],
  controllers: [AcervoController, HistoricoController],
  providers: [
    AcervoPostgres,
    { provide: AcervoService, inject: [AcervoPostgres], useFactory: (leitura: AcervoPostgres) => new AcervoService(leitura) },
  ],
})
export class AcervoModule {}
