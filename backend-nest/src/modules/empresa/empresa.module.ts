import { Module } from "@nestjs/common";
import { PostgresModule } from "../../infra/database/postgres.module";
import { EmpresaService } from "./application/empresa.service";
import { AcessoPostgres } from "./infra/acesso-postgres";
import { FirebaseIdentidade } from "./infra/firebase-identidade";
import { FirebaseGuard } from "./presentation/http/acesso.http";
import { AuthController, EmpresaController, MembroController } from "./presentation/http/empresa.controller";

@Module({
  imports: [PostgresModule],
  controllers: [AuthController, EmpresaController, MembroController],
  exports: [EmpresaService, AcessoPostgres, FirebaseGuard],
  providers: [
    AcessoPostgres,
    FirebaseIdentidade,
    FirebaseGuard,
    {
      provide: EmpresaService,
      inject: [FirebaseIdentidade, AcessoPostgres],
      useFactory: (identidade: FirebaseIdentidade, repositorio: AcessoPostgres) => new EmpresaService(identidade, repositorio),
    },
  ],
})
export class EmpresaModule {}
