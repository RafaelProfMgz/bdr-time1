import { Module } from "@nestjs/common";
import { PostgresModule } from "../../infra/database/postgres.module";
import { PostgresService } from "../../infra/database/postgres.service";
import { HealthController } from "./presentation/http/health.controller";
import { HealthService } from "./application/health.service";

@Module({
  imports: [PostgresModule],
  controllers: [HealthController],
  providers: [{
    provide: HealthService,
    inject: [PostgresService],
    useFactory: (postgres: PostgresService) => new HealthService(postgres),
  }],
})
export class HealthModule {}
