import { Module, type DynamicModule } from "@nestjs/common";
import { ConfigModule } from "./infra/config/config.module";
import type { Config } from "./infra/config/config";
import { HealthModule } from "./modules/health/health.module";
import { EmpresaModule } from "./modules/empresa/empresa.module";
import { AcervoModule } from "./modules/acervo/acervo.module";

@Module({ imports: [HealthModule, EmpresaModule, AcervoModule] })
export class AppModule {
  static register(config: Config): DynamicModule {
    return { module: AppModule, imports: [ConfigModule.register(config)] };
  }
}
