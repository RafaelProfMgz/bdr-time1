import { Module, type DynamicModule, type OnApplicationShutdown } from "@nestjs/common";
import { SQSClient } from "@aws-sdk/client-sqs";
import type { Config } from "../infra/config/config";
import { ConfigModule } from "../infra/config/config.module";
import { FILA, FilaSqs, type Fila } from "./fila";
import { WorkerService } from "./worker.service";

const SQS = Symbol("SQS");

class EncerraSqs implements OnApplicationShutdown {
  constructor(private readonly sqs: SQSClient) {}
  onApplicationShutdown() {
    this.sqs.destroy();
  }
}

@Module({})
export class WorkerModule {
  static register(config: Config): DynamicModule {
    const { aws } = config;
    if (!aws.queueUrl) throw new Error("SQS_QUEUE_URL é obrigatório para o worker");
    const queueUrl = aws.queueUrl;
    return {
      module: WorkerModule,
      imports: [ConfigModule.register(config)],
      providers: [
        { provide: SQS, useFactory: () => new SQSClient({ region: aws.region, endpoint: aws.sqsEndpoint }) },
        { provide: FILA, inject: [SQS], useFactory: (sqs: SQSClient) => new FilaSqs(sqs, queueUrl) },
        { provide: EncerraSqs, inject: [SQS], useFactory: (sqs: SQSClient) => new EncerraSqs(sqs) },
        { provide: WorkerService, inject: [FILA], useFactory: (fila: Fila) => new WorkerService(fila) },
      ],
    };
  }
}
