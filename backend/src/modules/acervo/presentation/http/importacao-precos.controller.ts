import {
  Body, ConflictException, Controller, Get, HttpCode, Param, Patch, Post, Query, Res, UnprocessableEntityException, UploadedFiles,
  UseFilters, UseGuards, UseInterceptors,
} from "@nestjs/common";
import { ApiOperation, ApiQuery, ApiResponse, ApiTags, ApiBearerAuth } from "@nestjs/swagger";
import type { Response } from "express";
import { ApiPermissao } from "../../../../infra/http/http";
import { ApiHeaderEmpresa, ApiResposta422 } from "../../../../infra/http/openapi";
import type { Ator } from "../../../empresa/application/empresa.service";
import { AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import {
  ImportacaoPrecosService, PERMISSAO_IMPORTAR_PRECOS, PERMISSAO_VER_PRECOS, type PendenciaDePreco,
} from "../../application/importacao-precos.service";
import { CAMPOS_PRECO, MODOS_PRECO, type CampoPreco, type ModoPreco } from "../../domain/importacao-precos";
import { ApiLeitura, Erro } from "./acervo.openapi";
import {
  ApiCorpoDaPlanilha, ArquivoRecusadoFilter, arquivoEnviado, mapeamentoEnviado, opcoesDeLeitura, PodeImportar, receberPlanilha,
  type ArquivoEnviado,
} from "./importacao.http";
import { EdicaoDaLinhaDePrecoDto, ParametrosDaImportacaoDePrecosDto } from "./importacao-precos.dto";
import { ImportacaoDePrecos, LeituraDeTabelaDePrecos } from "./importacao-precos.response";
import { escalar, inteiro, invalido, uuid } from "./parametros.http";

/** As rotas exigem as duas permissões; o contrato registra a de escrita e a descrição cita a outra. */
const PERMISSAO = PERMISSAO_IMPORTAR_PRECOS;
const AMBAS = `**Também exige:** \`${PERMISSAO_VER_PRECOS}\`.`;
const LOTE = { name: "lote_id", schema: { type: "string", format: "uuid" } };
const NUMERO = { name: "numero", schema: { type: "integer", minimum: 1, maximum: 2147483647 } };
const VALIDACAO = { "application/json": { schema: { $ref: "#/components/schemas/HTTPValidationError" } } };
const MODO = { type: "string" as const, enum: [...MODOS_PRECO], description: "referencia: preço histórico; fornecedor: tabela de um fornecedor" };

const receber = receberPlanilha();
const podeImportar = PodeImportar(PERMISSAO_IMPORTAR_PRECOS);
const podeVer = PodeImportar(PERMISSAO_VER_PRECOS);
const CATEGORIAS_MAX = 200;

function modoEnviado(valor: unknown, origem: "body" | "query"): ModoPreco {
  return (MODOS_PRECO as readonly unknown[]).includes(valor) ? valor as ModoPreco
    : invalido(valor === undefined || valor === "" ? "missing" : "literal_error", origem, "modo", valor ?? null,
      valor === undefined || valor === "" ? "Field required" : "Input should be 'referencia' or 'fornecedor'",
      valor === undefined || valor === "" ? undefined : { expected: "'referencia' or 'fornecedor'" });
}

const modelo = (modo: ModoPreco) => `\uFEFF${CAMPOS_PRECO[modo].map(({ rotulo }) => rotulo).join(";")}\r\n`;

function conflito(pendencias: PendenciaDePreco[]) {
  return new ConflictException({
    detail: pendencias.map(({ numero, campo, mensagem }) => ({
      type: "revisar_linha", loc: numero === null ? ["parametros", ...(campo ? [campo] : [])] : ["linhas", numero, ...(campo ? [campo] : [])],
      msg: mensagem, input: null,
    })),
  });
}

@ApiTags("Histórico")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter, ArquivoRecusadoFilter)
@UseGuards(FirebaseGuard)
@Controller("precos/importacoes")
export class ImportacaoPrecosController {
  constructor(private readonly importacao: ImportacaoPrecosService) {}

  @Get("modelo")
  @UseGuards(podeImportar, podeVer)
  @ApiOperation({
    operationId: "baixar_modelo_importacao_precos_get", summary: "Baixar Modelo da Tabela de Preços",
    description: `**Permissão:** \`${PERMISSAO}\`\n\n${AMBAS}\n\nCSV (UTF-8 com BOM, ponto e vírgula) só com os cabeçalhos do modo escolhido.`,
  })
  @ApiPermissao(PERMISSAO)
  @ApiQuery({ name: "modo", required: true, schema: MODO })
  @ApiHeaderEmpresa()
  @ApiResponse({ status: 200, description: "Successful Response", content: { "text/csv": { schema: { type: "string" } } } })
  @ApiResponse({ status: 400, description: "`X-Empresa-Id` ausente quando o usuário tem várias empresas", type: Erro })
  @ApiResponse({ status: 401, description: "Token ausente, inválido, expirado ou revogado", type: Erro })
  @ApiResponse({ status: 403, description: "Sem vínculo com a empresa ou sem a permissão exigida", type: Erro })
  @ApiResponse({ status: 503, description: "Autenticação não configurada no servidor", type: Erro })
  @ApiResposta422()
  baixarModelo(@Query("modo") modo: string | string[] | undefined, @Res() resposta: Response) {
    const escolhido = modoEnviado(escalar(modo), "query");
    resposta.setHeader("Content-Type", "text/csv; charset=utf-8");
    resposta.setHeader("Content-Disposition", `attachment; filename="modelo-precos-${escolhido}.csv"`);
    resposta.send(modelo(escolhido));
  }

  @Post("leitura")
  @HttpCode(200)
  @UseGuards(podeImportar, podeVer)
  @UseInterceptors(receber)
  @ApiLeitura({
    operationId: "ler_planilha_importacao_precos_post", summary: "Ler Tabela de Preços", permissao: PERMISSAO,
    detalhe: `${AMBAS}\n\nAbas, linha do cabeçalho, separador do CSV, amostra e mapeamento sugerido das colunas para o modo. Nada é guardado.\n\n`
      + "Arquivo recusado (formato, tamanho, codificação, macros num .xlsx, corrompido ou protegido) volta 422 com `detail` em texto.",
    resposta: LeituraDeTabelaDePrecos,
  })
  @ApiCorpoDaPlanilha("ler_planilha_importacao_precos_post", false, { modo: MODO })
  ler(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @UploadedFiles() arquivos: ArquivoEnviado[] | undefined, @Body() corpo: Record<string, unknown> | undefined) {
    const arquivo = arquivoEnviado(arquivos);
    const modo = modoEnviado(corpo?.modo, "body");
    return this.importacao.lerArquivo(ator, empresa, modo, { nome: arquivo.originalname, conteudo: arquivo.buffer }, opcoesDeLeitura(corpo));
  }

  @Post()
  @UseGuards(podeImportar, podeVer)
  @UseInterceptors(receber)
  @ApiLeitura({
    operationId: "criar_importacao_precos_post", summary: "Criar Importação da Tabela de Preços", permissao: PERMISSAO,
    detalhe: `${AMBAS}\n\nGuarda o arquivo e as linhas num lote em revisão; nenhum preço aparece em \`/precos\` antes da confirmação.\n\n`
      + "O mesmo arquivo (hash) com o mesmo modo, a mesma leitura e o mesmo mapeamento devolve o lote que já existe, com 200.",
    status: 201, resposta: ImportacaoDePrecos,
  })
  @ApiResponse({ status: 200, description: "Lote já existente para o mesmo arquivo, modo e mapeamento", type: ImportacaoDePrecos })
  @ApiCorpoDaPlanilha("criar_importacao_precos_post", true, { modo: MODO })
  async criar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @UploadedFiles() arquivos: ArquivoEnviado[] | undefined, @Body() corpo: Record<string, unknown> | undefined,
    @Res({ passthrough: true }) resposta: Response) {
    const arquivo = arquivoEnviado(arquivos);
    const modo = modoEnviado(corpo?.modo, "body");
    const opcoes = opcoesDeLeitura(corpo);
    const mapeamento = mapeamentoEnviado(corpo);
    const resultado = await this.importacao.criar(ator, empresa, modo, { nome: arquivo.originalname, conteudo: arquivo.buffer },
      opcoes, mapeamento);
    if ("mapeamentoInvalido" in resultado) {
      throw new UnprocessableEntityException({
        detail: resultado.mapeamentoInvalido.map(({ campo, mensagem }) => ({
          type: "mapeamento_invalido", loc: ["body", "mapeamento", campo], msg: mensagem, input: mapeamento?.[campo] ?? null,
        })),
      });
    }
    resposta.status(resultado.criado ? 201 : 200);
    return resultado.lote;
  }

  @Get(":lote_id")
  @ApiLeitura({
    operationId: "detalhar_importacao_precos__lote_id__get", summary: "Detalhar Importação da Tabela de Preços", permissao: PERMISSAO,
    detalhe: `${AMBAS}\n\nLote com a prévia por linha (valor original e interpretado, destino, situação e mensagens), `
      + "revalidada contra o catálogo e os preços atuais.",
    naoEncontrado: true, caminho: [LOTE], resposta: ImportacaoDePrecos,
  })
  detalhar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("lote_id") lote: string) {
    return this.importacao.detalhar(ator, empresa, uuid(lote, "lote_id"));
  }

  @Patch(":lote_id")
  @ApiLeitura({
    operationId: "definir_parametros_importacao_precos__lote_id__patch", summary: "Definir Parâmetros da Importação de Preços",
    permissao: PERMISSAO,
    detalhe: `${AMBAS}\n\nConvenção decimal, confirmação da moeda (BRL), fornecedor e vigência do lote e associação das categorias.`,
    naoEncontrado: true, caminho: [LOTE], resposta: ImportacaoDePrecos,
  })
  @ApiResponse({ status: 409, description: "Lote já confirmado", type: Erro })
  async definirParametros(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("lote_id") lote: string,
    @Body() pedido: ParametrosDaImportacaoDePrecosDto) {
    const id = uuid(lote, "lote_id");
    const categorias = pedido.categorias;
    if (categorias !== undefined) {
      const entradas = Object.entries(categorias);
      if (entradas.length > CATEGORIAS_MAX || entradas.some(([chave, valor]) => chave.length > 120 || (valor !== null && typeof valor !== "string"))) {
        invalido("dict_type", "body", "categorias", categorias,
          `Envie até ${CATEGORIAS_MAX} categorias, cada uma de chave (até 120 caracteres) para o nome da categoria do destino ou null.`);
      }
    }
    const resultado = await this.importacao.definirParametros(ator, empresa, id, pedido);
    if ("invalido" in resultado) throw new UnprocessableEntityException({ detail: resultado.invalido });
    return resultado.lote;
  }

  @Patch(":lote_id/linhas/:numero")
  @ApiLeitura({
    operationId: "editar_linha_importacao_precos__lote_id__linhas__numero__patch", summary: "Editar Linha da Importação de Preços",
    permissao: PERMISSAO,
    detalhe: `${AMBAS}\n\nCorrige valores, exclui ou devolve a linha, marca a conferência de zero ou valor ambíguo, associa o insumo `
      + "(ou aprova um insumo novo) e o fornecedor, e decide entre manter ou substituir um preço já cadastrado na mesma vigência.",
    naoEncontrado: true, caminho: [LOTE, NUMERO], resposta: ImportacaoDePrecos,
  })
  @ApiResponse({ status: 409, description: "Lote já confirmado", type: Erro })
  async editar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("lote_id") lote: string,
    @Param("numero") numero: string, @Body() edicao: EdicaoDaLinhaDePrecoDto) {
    const id = uuid(lote, "lote_id");
    const linha = Number(inteiro(numero, "path", "numero", 2147483647n));
    const campos = new Set<string>(MODOS_PRECO.flatMap((modo) => CAMPOS_PRECO[modo].map(({ campo }) => campo)));
    const valores = edicao.valores && Object.fromEntries(Object.entries(edicao.valores)
      .filter(([campo, valor]) => campos.has(campo) && valor !== undefined)) as Partial<Record<CampoPreco, string | null>>;
    const resultado = await this.importacao.editarLinha(ator, empresa, id, linha, {
      valores, excluida: edicao.excluida, conferido: edicao.conferido, insumo: edicao.insumo?.toLowerCase() ?? edicao.insumo,
      fornecedor_id: edicao.fornecedor_id?.toLowerCase() ?? edicao.fornecedor_id, acao: edicao.acao, justificativa: edicao.justificativa,
    });
    if ("invalido" in resultado) throw new UnprocessableEntityException({ detail: resultado.invalido });
    return resultado.lote;
  }

  @Post(":lote_id/confirmar")
  @HttpCode(200)
  @ApiLeitura({
    operationId: "confirmar_importacao_precos__lote_id__confirmar_post", summary: "Confirmar Importação da Tabela de Preços",
    permissao: PERMISSAO,
    detalhe: `${AMBAS}\n\nRevalida o lote contra o catálogo e os preços atuais e grava tudo numa transação. No histórico, cada linha vira\n`
      + "um preço aprovado com a origem do lote; no fornecedor, cada linha vira uma vigência nova (a anterior fica no histórico),\n"
      + "o mesmo preço na mesma vigência é ignorado e o preço diferente só é substituído com justificativa. Nada recalcula\n"
      + "orçamentos nem muda o custo de referência do insumo. Confirmar de novo devolve o mesmo resultado.\n\n"
      + "Linha pendente, parâmetro do lote faltando ou preço alterado por outra pessoa: 409 com as pendências\n"
      + "(`loc` = `[\"linhas\", numero, campo]` ou `[\"parametros\", campo]`) e nada é gravado.",
    naoEncontrado: true, caminho: [LOTE], resposta: ImportacaoDePrecos,
  })
  @ApiResponse({ status: 409, description: "Pendências que precisam de revisão antes de confirmar", content: VALIDACAO })
  async confirmar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("lote_id") lote: string) {
    const resultado = await this.importacao.confirmar(ator, empresa, uuid(lote, "lote_id"));
    if ("pendencias" in resultado) throw conflito(resultado.pendencias);
    return resultado.lote;
  }
}
