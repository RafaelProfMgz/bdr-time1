import {
  applyDecorators, Catch, Injectable, PayloadTooLargeException, UnprocessableEntityException,
  type ArgumentsHost, type CallHandler, type CanActivate, type ExceptionFilter, type ExecutionContext, type NestInterceptor,
  type Type,
} from "@nestjs/common";
import { AnyFilesInterceptor } from "@nestjs/platform-express";
import { ApiBody, ApiConsumes, type SchemaObject } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { EmpresaService, type Ator } from "../../../empresa/application/empresa.service";
import { AcessoPostgres } from "../../../empresa/infra/acesso-postgres";
import type { Mapeamento } from "../../domain/importacao/mapeamento";
import {
  ABA_MAX, ArquivoRecusado, LINHA_CABECALHO_MAXIMA, MENSAGEM_ARQUIVO_GRANDE, SEPARADORES, TAMANHO_MAXIMO,
  type OpcoesLeitura, type Separador,
} from "../../domain/importacao/planilha";
import { lerTexto } from "../../../../infra/http/pydantic";
import { coletar, inteiro, invalido } from "./parametros.http";

export interface ArquivoEnviado {
  fieldname: string;
  originalname: string;
  buffer: Buffer;
}

const CAMPO = "arquivo";
const MAPEAMENTO_MAX = 4000;

@Catch(ArquivoRecusado)
export class ArquivoRecusadoFilter implements ExceptionFilter<ArquivoRecusado> {
  catch(erro: ArquivoRecusado, host: ArgumentsHost) {
    host.switchToHttp().getResponse<Response>().status(422).json({ detail: erro.message });
  }
}

/** Recebe a planilha em memória, só no campo `arquivo`, até um byte além do limite para recusar com mensagem clara. */
export function receberPlanilha(): Type<NestInterceptor> {
  const Multer = AnyFilesInterceptor({
    defParamCharset: "utf8",
    limits: { fileSize: TAMANHO_MAXIMO + 1, files: 1, fields: 10, fieldSize: MAPEAMENTO_MAX * 2, parts: 12 },
    fileFilter: (_req, arquivo, aceitar) => aceitar(null, arquivo.fieldname === CAMPO),
  });

  @Injectable()
  class ReceberPlanilha implements NestInterceptor {
    private readonly multer = new Multer();

    async intercept(contexto: ExecutionContext, next: CallHandler) {
      try {
        return await this.multer.intercept(contexto, next);
      } catch (erro) {
        if (erro instanceof PayloadTooLargeException) throw new ArquivoRecusado(MENSAGEM_ARQUIVO_GRANDE);
        throw erro;
      }
    }
  }
  return ReceberPlanilha;
}

/**
 * Exige a permissão na empresa ativa antes de o multipart ser recebido: quem não a tem não faz o servidor ler até 10 MiB.
 * Roda depois do `FirebaseGuard`; o serviço volta a autorizar na transação.
 */
export function PodeImportar(permissao: string): Type<CanActivate> {
  @Injectable()
  class Guarda implements CanActivate {
    constructor(private readonly empresas: EmpresaService, private readonly acesso: AcessoPostgres) {}

    async canActivate(contexto: ExecutionContext) {
      const requisicao = contexto.switchToHttp().getRequest<Request & { ator: Ator }>();
      const cabecalho = requisicao.get("X-Empresa-Id");
      const empresa = cabecalho === undefined ? undefined : uuidDoCabecalho(cabecalho);
      const resultado = await this.acesso.transacaoComCliente((tx) => this.empresas.autorizar(tx, requisicao.ator, empresa, permissao));
      if ("erro" in resultado) throw resultado.erro;
      return true;
    }
  }
  return Guarda;
}

const UUID = /^(?:urn:uuid:)?\{?([a-f0-9]{8})-?([a-f0-9]{4})-?([a-f0-9]{4})-?([a-f0-9]{4})-?([a-f0-9]{12})\}?$/i;

function uuidDoCabecalho(valor: string) {
  const uuid = UUID.exec(valor);
  if (!uuid) {
    throw new UnprocessableEntityException({
      detail: [{ type: "uuid_parsing", loc: ["header", "x-empresa-id"], msg: "Input should be a valid UUID", input: valor }],
    });
  }
  return uuid.slice(1).join("-").toLowerCase();
}

/** O arquivo do campo `arquivo`, ou o 422 de campo ausente. */
export function arquivoEnviado(arquivos: ArquivoEnviado[] | undefined): ArquivoEnviado {
  const arquivo = arquivos?.find((item) => item.fieldname === CAMPO);
  if (!arquivo) {
    throw new UnprocessableEntityException({ detail: [{ type: "missing", loc: ["body", CAMPO], msg: "Field required", input: null }] });
  }
  return arquivo;
}

const textoDoCorpo = (valor: unknown) => typeof valor === "string" && valor.trim() !== "" ? valor : undefined;

/** Aba, linha do cabeçalho e separador enviados como campos do multipart. Ausentes ficam com a escolha automática. */
export function opcoesDeLeitura(corpo: Record<string, unknown> | undefined): OpcoesLeitura {
  const lidas = coletar({
    aba: () => {
      const aba = textoDoCorpo(corpo?.aba);
      if (aba === undefined) return undefined;
      const texto = lerTexto(aba, { maxLength: ABA_MAX });
      return texto.ok ? aba : invalido(texto.type, "body", "aba", aba, texto.msg, texto.ctx);
    },
    linha_cabecalho: () => {
      const linha = textoDoCorpo(corpo?.linha_cabecalho);
      return linha === undefined ? undefined : Number(inteiro(linha, "body", "linha_cabecalho", BigInt(LINHA_CABECALHO_MAXIMA)));
    },
    separador: () => {
      const separador = corpo?.separador;
      if (separador === undefined || separador === "") return undefined;
      return (SEPARADORES as readonly unknown[]).includes(separador) ? separador as Separador
        : invalido("literal_error", "body", "separador", separador, "Input should be ',' or ';'", { expected: "',' or ';'" });
    },
  });
  return Object.fromEntries(Object.entries(lidas).filter(([, valor]) => valor !== undefined)) as OpcoesLeitura;
}

/** Mapeamento enviado como JSON no campo `mapeamento`: campo -> índice da coluna (a partir de 0) ou `null`. */
export function mapeamentoEnviado(corpo: Record<string, unknown> | undefined): Mapeamento | undefined {
  const bruto = textoDoCorpo(corpo?.mapeamento);
  if (bruto === undefined) return undefined;
  const falhar = (): never => invalido("json_invalid", "body", "mapeamento", bruto,
    "Envie o mapeamento como um objeto JSON de campo para o número da coluna (a partir de 0) ou null.");
  if (bruto.length > MAPEAMENTO_MAX) falhar();
  let valor: unknown;
  try {
    valor = JSON.parse(bruto);
  } catch {
    falhar();
  }
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) falhar();
  const entradas = Object.entries(valor as Record<string, unknown>);
  if (entradas.some(([, coluna]) => coluna !== null && !(Number.isInteger(coluna) && (coluna as number) >= 0))) falhar();
  return Object.fromEntries(entradas) as Mapeamento;
}

const CAMPOS_DE_LEITURA: Record<string, SchemaObject> = {
  aba: { type: "string", maxLength: ABA_MAX, description: "Aba do Excel. Ausente: a primeira com dados." },
  linha_cabecalho: {
    type: "integer", minimum: 1, maximum: LINHA_CABECALHO_MAXIMA,
    description: "Linha do cabeçalho na planilha (a partir de 1). Ausente: a primeira linha preenchida.",
  },
  separador: { type: "string", enum: [...SEPARADORES], description: "Separador do CSV. Ausente: detectado pela primeira linha." },
};

/** Corpo multipart das rotas que recebem a planilha. `extras`: campos obrigatórios próprios do tipo (como o modo). */
export function ApiCorpoDaPlanilha(operationId: string, comMapeamento: boolean, extras: Record<string, SchemaObject> = {}) {
  const schema: SchemaObject = {
    title: `Body_${operationId}`,
    type: "object",
    required: [CAMPO, ...Object.keys(extras)],
    properties: {
      ...extras,
      [CAMPO]: {
        title: "Arquivo", type: "string", format: "binary",
        description: "Planilha .csv (UTF-8, vírgula ou ponto e vírgula), .xlsx ou .xlsm, até 10 MiB e 5.000 linhas de dados",
      },
      ...CAMPOS_DE_LEITURA,
      ...(comMapeamento && {
        mapeamento: {
          type: "string", maxLength: MAPEAMENTO_MAX,
          description: "JSON de campo para o índice da coluna (a partir de 0) ou null. Ausente: o mapeamento sugerido pelos cabeçalhos.",
        },
      }),
    },
  };
  return applyDecorators(ApiConsumes("multipart/form-data"), ApiBody({ required: true, schema }));
}
