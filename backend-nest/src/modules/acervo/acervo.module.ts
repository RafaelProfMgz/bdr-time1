import { Module } from "@nestjs/common";
import { EmpresaModule } from "../empresa/empresa.module";
import { AcervoService } from "./application/acervo.service";
import { AcervoPostgres } from "./infra/acervo-postgres";
import { AcervoController } from "./presentation/http/acervo.controller";

@Module({
  imports: [EmpresaModule],
  controllers: [AcervoController],
  providers: [
    AcervoPostgres,
    { provide: AcervoService, inject: [AcervoPostgres], useFactory: (leitura: AcervoPostgres) => new AcervoService(leitura) },
  ],
})
export class AcervoModule {}
