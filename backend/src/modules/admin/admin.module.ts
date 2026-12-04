import { Inject, Module, type OnApplicationShutdown } from "@nestjs/common";
import { CloudWatchClient } from "@aws-sdk/client-cloudwatch";
import { CostExplorerClient } from "@aws-sdk/client-cost-explorer";
import { S3Client } from "@aws-sdk/client-s3";
import { SQSClient } from "@aws-sdk/client-sqs";
import { CONFIG, type Config } from "../../infra/config/config";
import { PostgresModule } from "../../infra/database/postgres.module";
import { PostgresService } from "../../infra/database/postgres.service";
import { EmpresaModule } from "../empresa/empresa.module";
import { AdminService } from "./application/admin.service";
import { filasDaUrl, metricasMonitoradas, SERVICOS_DO_TRACO } from "./domain/admin";
import { CloudWatchMetricas } from "./infra/cloudwatch";
import { CostExplorerCustos } from "./infra/cost-explorer";
import { SondasDeSaude } from "./infra/sondas";
import { AdminController } from "./presentation/http/admin.controller";

const CLIENTES_AWS = Symbol("CLIENTES_AWS_ADMIN");

interface ClientesAws {
  custos: CostExplorerCustos;
  metricas: CloudWatchMetricas;
  s3: S3Client;
  sqs: SQSClient;
}

@Module({
  imports: [EmpresaModule, PostgresModule],
  controllers: [AdminController],
  providers: [
    {
      provide: CLIENTES_AWS,
      inject: [CONFIG],
      useFactory: ({ aws, bedrockRegion, admin }: Config): ClientesAws => {
        // ADMIN_AWS_* ou, sem elas, a chave IAM do Bedrock; sem nenhuma, a cadeia padrão do SDK (role da tarefa no ECS).
        const credentials = admin.credenciais && {
          accessKeyId: admin.credenciais.accessKeyId.revelar(), secretAccessKey: admin.credenciais.secretAccessKey.revelar(),
        };
        const cloudwatch = new CloudWatchClient({ region: aws.region, credentials, maxAttempts: 2 });
        return {
          // O Cost Explorer só tem endpoint em us-east-1, qualquer que seja a região dos recursos.
          custos: new CostExplorerCustos(new CostExplorerClient({ region: "us-east-1", credentials, maxAttempts: 2 })),
          metricas: new CloudWatchMetricas({
            aws: cloudwatch,
            bedrock: bedrockRegion === aws.region ? cloudwatch : new CloudWatchClient({ region: bedrockRegion, credentials, maxAttempts: 2 }),
          }),
          s3: new S3Client({ region: aws.region, endpoint: aws.s3Endpoint, forcePathStyle: Boolean(aws.s3Endpoint), maxAttempts: 1 }),
          sqs: new SQSClient({ region: aws.region, endpoint: aws.sqsEndpoint, maxAttempts: 1 }),
        };
      },
    },
    {
      provide: AdminService,
      inject: [CONFIG, CLIENTES_AWS, PostgresService],
      useFactory: (config: Config, clientes: ClientesAws, postgres: PostgresService) => {
        const filas = filasDaUrl(config.aws.queueUrl);
        const sondas = new SondasDeSaude({
          timeoutMs: config.timeout, meiliUrl: config.meiliUrl, similaridadeUrl: config.similaridadeUrl,
          processamentoUrl: config.processamentoUrl, bucket: config.aws.bucket,
          filaUrl: config.aws.queueUrl, dlqUrl: filas?.dlqUrl,
        }, postgres, clientes.s3, clientes.sqs);
        return new AdminService({ custos: clientes.custos, metricas: clientes.metricas, saude: sondas }, {
          uids: config.admin.uids,
          filtro: {
            servicos: config.admin.servicosDeCusto.length ? config.admin.servicosDeCusto : SERVICOS_DO_TRACO,
            regioes: config.admin.regioesDeCusto.length ? config.admin.regioesDeCusto : [config.aws.region],
            tag: config.admin.tagDeCusto,
          },
          orcamentoMensalUsd: config.admin.orcamentoMensalUsd,
          custoCacheMs: config.admin.custoCacheMinutos * 60_000,
          metricas: metricasMonitoradas({
            instanciaEc2: config.admin.instanciaEc2, fila: filas?.fila, dlq: filas?.dlq,
            bucket: config.aws.bucket, modeloBedrock: config.bedrockModelo,
          }),
        });
      },
    },
  ],
})
export class AdminModule implements OnApplicationShutdown {
  constructor(@Inject(CLIENTES_AWS) private readonly clientes: ClientesAws) {}

  onApplicationShutdown() {
    this.clientes.custos.destroy();
    this.clientes.metricas.destroy();
    this.clientes.s3.destroy();
    this.clientes.sqs.destroy();
  }
}
