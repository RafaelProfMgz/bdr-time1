import {
  Injectable, PayloadTooLargeException, UnprocessableEntityException,
  type CallHandler, type ExecutionContext, type NestInterceptor, type Type,
} from "@nestjs/common";
import { AnyFilesInterceptor } from "@nestjs/platform-express";
import { ArquivoInvalido } from "../../domain/pedido";

export interface ArquivoEnviado {
  fieldname: string;
  originalname: string;
  buffer: Buffer;
}

interface Opcoes {
  campo: string;
  /** Maior arquivo aceito; a leitura vai até um byte além, para a regra de domínio recusar com a mensagem do legado. */
  limite: number;
  mensagemGrande: string;
  /** Recusa antes de receber os bytes, como o legado recusa o formato antes do tamanho. */
  validarNome?: (nome: string) => void;
}

/** Recebe o multipart em memória. Campos e arquivos de outros nomes são ignorados, como no FastAPI. */
export function receberArquivo({ campo, limite, mensagemGrande, validarNome }: Opcoes): Type<NestInterceptor> {
  const Multer = AnyFilesInterceptor({
    defParamCharset: "utf8",
    limits: { fileSize: limite + 1, files: 10, fields: 20, parts: 30 },
    fileFilter: (_req, arquivo, aceitar) => {
      try {
        if (arquivo.fieldname === campo) validarNome?.(arquivo.originalname);
        aceitar(null, true);
      } catch (erro) {
        aceitar(erro as Error, false);
      }
    },
  });

  @Injectable()
  class ReceberArquivo implements NestInterceptor {
    private readonly multer = new Multer();

    async intercept(contexto: ExecutionContext, next: CallHandler) {
      try {
        return await this.multer.intercept(contexto, next);
      } catch (erro) {
        if (erro instanceof PayloadTooLargeException) throw new ArquivoInvalido(mensagemGrande);
        throw erro;
      }
    }
  }
  return ReceberArquivo;
}

/** O arquivo do campo, ou o 422 de campo ausente do FastAPI. */
export function arquivoDoCampo(arquivos: ArquivoEnviado[] | undefined, campo: string): ArquivoEnviado {
  const arquivo = arquivos?.find((item) => item.fieldname === campo);
  if (!arquivo) {
    throw new UnprocessableEntityException({
      detail: [{ type: "missing", loc: ["body", campo], msg: "Field required", input: null }],
    });
  }
  return arquivo;
}
