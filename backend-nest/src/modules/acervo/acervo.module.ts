import { Module } from "@nestjs/common";
import { EmpresaModule } from "../empresa/empresa.module";
import { AcervoService } from "./application/acervo.service";
import { FornecedoresService } from "./application/fornecedores.service";
import { PrecosService } from "./application/precos.service";
import { AcervoPostgres } from "./infra/acervo-postgres";
import { FornecedoresPostgres } from "./infra/fornecedores-postgres";
import { PrecosPostgres } from "./infra/precos-postgres";
import { AcervoController } from "./presentation/http/acervo.controller";
import { FornecedoresController } from "./presentation/http/fornecedores.controller";
import { HistoricoController } from "./presentation/http/historico.controller";
import { PrecosController } from "./presentation/http/precos.controller";

@Module({
  imports: [EmpresaModule],
  controllers: [AcervoController, HistoricoController, PrecosController, FornecedoresController],
  providers: [
    AcervoPostgres,
    PrecosPostgres,
    FornecedoresPostgres,
    { provide: AcervoService, inject: [AcervoPostgres], useFactory: (leitura: AcervoPostgres) => new AcervoService(leitura) },
    { provide: PrecosService, inject: [PrecosPostgres], useFactory: (repositorio: PrecosPostgres) => new PrecosService(repositorio) },
    {
      provide: FornecedoresService, inject: [FornecedoresPostgres],
      useFactory: (repositorio: FornecedoresPostgres) => new FornecedoresService(repositorio),
    },
  ],
})
export class AcervoModule {}
