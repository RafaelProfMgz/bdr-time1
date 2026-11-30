import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { GetQueueAttributesCommand, SQSClient } from "@aws-sdk/client-sqs";
import { applicationDefault, cert, deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { CONFIG, type Config } from "../config/config";

@Injectable()
export class IntegrationsService implements OnApplicationShutdown {
  private readonly firebase: App;
  private readonly s3: S3Client;
  private readonly sqs: SQSClient;

  constructor(@Inject(CONFIG) private readonly config: Config) {
    const { aws, firebase } = config;
    let credential;
    try {
      credential = firebase.credentials && !firebase.emulatorHost
        ? cert(JSON.parse(firebase.credentials))
        : applicationDefault();
    } catch {
      throw new Error("FIREBASE_CREDENTIALS_JSON inválido");
    }
    this.firebase = initializeApp({ projectId: firebase.projectId, credential }, "traco-nest");
    this.s3 = new S3Client({
      region: aws.region,
      endpoint: aws.s3Endpoint,
      forcePathStyle: Boolean(aws.s3Endpoint),
      maxAttempts: 1,
    });
    this.sqs = new SQSClient({ region: aws.region, endpoint: aws.sqsEndpoint, maxAttempts: 1 });
  }

  async checkOptional() {
    const { aws, firebase, meiliUrl, timeout } = this.config;
    const probes: Record<string, Promise<unknown>> = {};
    if (meiliUrl) probes.meili = this.checkHttp(new URL("/health", meiliUrl));
    if (firebase.emulatorHost) {
      getAuth(this.firebase);
      probes.firebase = this.checkHttp(new URL(`http://${firebase.emulatorHost}/`));
    }
    if (aws.s3Endpoint) probes.s3 = this.s3.send(new HeadBucketCommand({ Bucket: aws.bucket }),
      { abortSignal: AbortSignal.timeout(timeout) });
    if (aws.queueUrl) probes.sqs = this.sqs.send(new GetQueueAttributesCommand({
      QueueUrl: aws.queueUrl, AttributeNames: ["QueueArn"],
    }), { abortSignal: AbortSignal.timeout(timeout) });
    const names = Object.keys(probes);
    const results = await Promise.allSettled(Object.values(probes));
    return Object.fromEntries(names.map((name, index) => [name, results[index].status]));
  }

  private async checkHttp(url: URL) {
    const response = await fetch(url, { signal: AbortSignal.timeout(this.config.timeout) });
    await response.body?.cancel();
    if (!response.ok) throw new Error("Sonda HTTP indisponível");
  }

  async onApplicationShutdown() {
    this.s3.destroy();
    this.sqs.destroy();
    await deleteApp(this.firebase);
  }
}
