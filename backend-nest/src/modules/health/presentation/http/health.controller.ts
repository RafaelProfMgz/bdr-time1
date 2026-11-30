import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { HealthService } from "../../application/health.service";
import { logger } from "../../../../infra/logging/log";

@ApiTags("health")
@Controller()
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get("health")
  @ApiOperation({ summary: "Health", description: "Liveness: usado pelo HEALTHCHECK do Docker e pelo ALB. Não depende do banco." })
  @ApiOkResponse({ schema: { type: "object", additionalProperties: { type: "string" }, title: "Response Health Health Get" } })
  health() {
    return this.healthService.live();
  }

  @Get("health/ready")
  @ApiOperation({ summary: "Ready", description: "Readiness: confirma conexão com o banco." })
  @ApiOkResponse({ schema: { type: "object", additionalProperties: { type: "string" }, title: "Response Ready Health Ready Get" } })
  async ready() {
    if (!(await this.healthService.ready())) {
      logger.warn("Readiness do PostgreSQL falhou");
      throw new ServiceUnavailableException("database unavailable");
    }
    return { status: "ok", database: "ok" };
  }
}
