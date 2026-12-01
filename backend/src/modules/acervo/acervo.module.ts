import { Module } from "@nestjs/common";
import { EmpresaModule } from "../empresa/empresa.module";
import { AcervoService } from "./application/acervo.service";
import { FornecedoresService } from "./application/fornecedores.service";
import { OrcamentosService } from "./application/orcamentos.service";
import { PrecosService } from "./application/precos.service";
import { RevisaoLoteService } from "./application/revisao-lote.service";
import { AcervoPostgres } from "./infra/acervo-postgres";
import { FornecedoresPostgres } from "./infra/fornecedores-postgres";
import { OrcamentosEscritaPostgres } from "./infra/orcamentos-escrita-postgres";
import { PrecosPostgres } from "./infra/precos-postgres";
import { RevisaoLotePostgres } from "./infra/revisao-lote-postgres";
import { AcervoController } from "./presentation/http/acervo.controller";
import { FornecedoresController } from "./presentation/http/fornecedores.controller";
import { HistoricoController } from "./presentation/http/historico.controller";
import { OrcamentosController } from "./presentation/http/orcamentos.controller";
import { PrecosController } from "./presentation/http/precos.controller";
import { RevisaoLoteController } from "./presentation/http/revisao-lote.controller";

@Module({
  imports: [EmpresaModule],
  controllers: [AcervoController, HistoricoController, PrecosController, FornecedoresController, OrcamentosController, RevisaoLoteController],
  providers: [
    AcervoPostgres,
    PrecosPostgres,
    RevisaoLotePostgres,
    FornecedoresPostgres,
    OrcamentosEscritaPostgres,
    { provide: AcervoService, inject: [AcervoPostgres], useFactory: (leitura: AcervoPostgres) => new AcervoService(leitura) },
    { provide: PrecosService, inject: [PrecosPostgres], useFactory: (repositorio: PrecosPostgres) => new PrecosService(repositorio) },
    {
      provide: RevisaoLoteService, inject: [RevisaoLotePostgres],
      useFactory: (repositorio: RevisaoLotePostgres) => new RevisaoLoteService(repositorio),
    },
    {
      provide: FornecedoresService, inject: [FornecedoresPostgres],
      useFactory: (repositorio: FornecedoresPostgres) => new FornecedoresService(repositorio),
    },
    {
      provide: OrcamentosService, inject: [OrcamentosEscritaPostgres],
      useFactory: (repositorio: OrcamentosEscritaPostgres) => new OrcamentosService(repositorio),
    },
  ],
})
export class AcervoModule {}
