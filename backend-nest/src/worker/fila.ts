import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  type SQSClient,
} from "@aws-sdk/client-sqs";

export interface MensagemFila {
  id?: string;
  corpo: string;
  recibo: string;
}

export interface Fila {
  receber(): Promise<MensagemFila[]>;
  apagar(recibo: string): Promise<void>;
}

export const FILA = Symbol("FILA");

export class FilaSqs implements Fila {
  constructor(
    private readonly sqs: SQSClient,
    private readonly queueUrl: string,
    private readonly esperaSegundos = 20,
  ) {}

  async receber() {
    const resposta = await this.sqs.send(new ReceiveMessageCommand({
      QueueUrl: this.queueUrl,
      MaxNumberOfMessages: 1,
      WaitTimeSeconds: this.esperaSegundos,
    }));
    return (resposta.Messages ?? []).flatMap((mensagem) => mensagem.ReceiptHandle
      ? [{ id: mensagem.MessageId, corpo: mensagem.Body ?? "", recibo: mensagem.ReceiptHandle }]
      : []);
  }

  async apagar(recibo: string) {
    await this.sqs.send(new DeleteMessageCommand({ QueueUrl: this.queueUrl, ReceiptHandle: recibo }));
  }
}
