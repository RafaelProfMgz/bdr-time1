import { UnprocessableEntityException } from "@nestjs/common";
import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";
import {
  erro, faltando, lerLista, lerLiteral, lerTexto, type Falha, type Loc, type Resultado,
} from "../../../../infra/http/pydantic";
import { FORMATOS, ID_ITEM, MAXIMO_ITENS, MAXIMO_JUSTIFICATIVA, type ItemSolicitado } from "../../domain/exportacao";
import type { PedidoExportacao } from "../../application/exportacao.service";

const MODELO_ESPERADO: Falha = {
  type: "model_attributes_type",
  msg: "Input should be a valid dictionary or object to extract fields from",
};

@ApiSchema({ name: "ItemParaExportar" })
export class ItemParaExportarDto {
  @ApiProperty({ type: String, pattern: ID_ITEM.source, description: "Id do item da planilha (`ItemEncontrado.id`)" }) id!: string;
  @ApiPropertyOptional({ anyOf: [{ type: "string", maxLength: MAXIMO_JUSTIFICATIVA }, { type: "null" }], description: "Justificativa ou ajuste do orçamentista" })
  justificativa?: string | null;
}

@ApiSchema({ name: "ExportarReferencias" })
export class ExportarReferenciasDto {
  @ApiProperty({ type: String, enum: FORMATOS }) formato!: string;
  @ApiProperty({ type: () => [ItemParaExportarDto], minItems: 1, maxItems: MAXIMO_ITENS }) itens!: ItemParaExportarDto[];
}

const registro = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor);

function campo<T>(
  entrada: Record<string, unknown>, loc: Loc, nome: string, falhas: object[], ler: (valor: unknown) => Resultado<T>,
): T | undefined {
  if (!Object.hasOwn(entrada, nome)) {
    falhas.push(faltando([...loc, nome], entrada));
    return undefined;
  }
  const lido = ler(entrada[nome]);
  if (lido.ok) return lido.value;
  falhas.push(erro([...loc, nome], entrada[nome], lido));
  return undefined;
}

function lerItem(entrada: unknown, loc: Loc, falhas: object[]): ItemSolicitado | undefined {
  if (!registro(entrada)) {
    falhas.push(erro(loc, entrada, MODELO_ESPERADO));
    return undefined;
  }
  const id = campo(entrada, loc, "id", falhas, (valor) => lerTexto(valor, { pattern: ID_ITEM }));
  let justificativa: string | null = null;
  if (entrada.justificativa !== undefined && entrada.justificativa !== null) {
    const lida = lerTexto(entrada.justificativa, { maxLength: MAXIMO_JUSTIFICATIVA });
    if (lida.ok) justificativa = lida.value.trim() || null;
    else falhas.push(erro([...loc, "justificativa"], entrada.justificativa, lida));
  }
  return id === undefined ? undefined : { id, justificativa };
}

/** Valida o corpo de `POST /exportacao/referencias`. Inválido lança 422 no formato do FastAPI. */
export function lerPedidoDeExportacao(corpo: unknown): PedidoExportacao {
  const falhas: object[] = [];
  if (!registro(corpo)) {
    throw new UnprocessableEntityException({ detail: [corpo === undefined ? faltando(["body"]) : erro(["body"], corpo, MODELO_ESPERADO)] });
  }
  const formato = campo(corpo, ["body"], "formato", falhas, (valor) => lerLiteral(valor, FORMATOS)) as PedidoExportacao["formato"] | undefined;
  const lista = campo(corpo, ["body"], "itens", falhas, (valor) => lerLista(valor, { minLength: 1, maxLength: MAXIMO_ITENS }));
  const itens = lista?.map((item, indice) => lerItem(item, ["body", "itens", indice], falhas));
  if (falhas.length || formato === undefined || itens === undefined) throw new UnprocessableEntityException({ detail: falhas });
  return { formato, itens: itens as ItemSolicitado[] };
}
