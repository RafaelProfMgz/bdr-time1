import {
  Body, ConflictException, Controller, Get, Header, HttpCode, Param, Patch, Post, Res, UnprocessableEntityException, UploadedFiles,
  UseFilters, UseGuards, UseInterceptors,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { ApiPermissao } from "../../../../infra/http/http";
import { ApiHeaderEmpresa, ApiResposta422 } from "../../../../infra/http/openapi";
import type { Response } from "express";
import type { Ator } from "../../../empresa/application/empresa.service";
import { AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import {
  ImportacaoFornecedoresService, PERMISSAO_IMPORTAR_FORNECEDORES,
} from "../../application/importacao-fornecedores.service";
import { CAMPOS_FORNECEDOR, type CampoFornecedor } from "../../domain/importacao-fornecedores";
import { ApiLeitura, Erro } from "./acervo.openapi";
import { EdicaoDaLinhaDto } from "./importacao-fornecedores.dto";
import { ImportacaoDeFornecedores, LeituraDePlanilha } from "./importacao-fornecedores.response";
import {
  ApiCorpoDaPlanilha, ArquivoRecusadoFilter, arquivoEnviado, mapeamentoEnviado, opcoesDeLeitura, PodeImportar, receberPlanilha,
  type ArquivoEnviado,
} from "./importacao.http";
import { inteiro, uuid } from "./parametros.http";

const PERMISSAO = PERMISSAO_IMPORTAR_FORNECEDORES;
const LOTE = { name: "lote_id", schema: { type: "string", format: "uuid" } };
const NUMERO = { name: "numero", schema: { type: "integer", minimum: 1, maximum: 2147483647 } };
const MODELO = `\uFEFF${CAMPOS_FORNECEDOR.map(({ rotulo }) => rotulo).join(";")}\r\n`;
const VALIDACAO = { "application/json": { schema: { $ref: "#/components/schemas/HTTPValidationError" } } };

const receber = receberPlanilha();
const podeImportar = PodeImportar(PERMISSAO);
const CAMPOS = new Set<string>(CAMPOS_FORNECEDOR.map(({ campo }) => campo));

@ApiTags("Histórico")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter, ArquivoRecusadoFilter)
@UseGuards(FirebaseGuard)
@Controller("fornecedores/importacoes")
export class ImportacaoFornecedoresController {
  constructor(private readonly importacao: ImportacaoFornecedoresService) {}

  @Get("modelo")
  @UseGuards(podeImportar)
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", "attachment; filename=\"modelo-fornecedores.csv\"")
  @ApiOperation({
    operationId: "baixar_modelo_importacao_fornecedores_get", summary: "Baixar Modelo de Importação",
    description: `**Permissão:** \`${PERMISSAO}\`\n\nCSV (UTF-8 com BOM, ponto e vírgula) só com os cabeçalhos esperados pela importação.`,
  })
  @ApiPermissao(PERMISSAO)
  @ApiHeaderEmpresa()
  @ApiResponse({ status: 200, description: "Successful Response", content: { "text/csv": { schema: { type: "string" } } } })
  @ApiResponse({ status: 400, description: "`X-Empresa-Id` ausente quando o usuário tem várias empresas", type: Erro })
  @ApiResponse({ status: 401, description: "Token ausente, inválido, expirado ou revogado", type: Erro })
  @ApiResponse({ status: 403, description: "Sem vínculo com a empresa ou sem a permissão exigida", type: Erro })
  @ApiResponse({ status: 503, description: "Autenticação não configurada no servidor", type: Erro })
  @ApiResposta422()
  modelo(@Res() resposta: Response) {
    resposta.send(MODELO);
  }

  @Post("leitura")
  @HttpCode(200)
  @UseGuards(podeImportar)
  @UseInterceptors(receber)
  @ApiLeitura({
    operationId: "ler_planilha_importacao_fornecedores_post", summary: "Ler Planilha de Fornecedores", permissao: PERMISSAO,
    detalhe: "Abas, linha do cabeçalho, separador do CSV, amostra e mapeamento sugerido das colunas. Nada é guardado.\n\n"
      + "Arquivo recusado (formato, tamanho, codificação, macros num .xlsx, corrompido ou protegido) volta 422 com `detail` em texto.",
    resposta: LeituraDePlanilha,
  })
  @ApiCorpoDaPlanilha("ler_planilha_importacao_fornecedores_post", false)
  ler(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @UploadedFiles() arquivos: ArquivoEnviado[] | undefined, @Body() corpo: Record<string, unknown> | undefined) {
    const arquivo = arquivoEnviado(arquivos);
    return this.importacao.lerArquivo(ator, empresa, { nome: arquivo.originalname, conteudo: arquivo.buffer }, opcoesDeLeitura(corpo));
  }

  @Post()
  @UseGuards(podeImportar)
  @UseInterceptors(receber)
  @ApiLeitura({
    operationId: "criar_importacao_fornecedores_post", summary: "Criar Importação de Fornecedores", permissao: PERMISSAO,
    detalhe: "Guarda o arquivo e as linhas num lote em revisão; nada entra no cadastro antes da confirmação.\n\n"
      + "O mesmo arquivo (hash) com a mesma leitura e o mesmo mapeamento devolve o lote que já existe, com 200.",
    status: 201, resposta: ImportacaoDeFornecedores,
  })
  @ApiResponse({ status: 200, description: "Lote já existente para o mesmo arquivo e mapeamento", type: ImportacaoDeFornecedores })
  @ApiCorpoDaPlanilha("criar_importacao_fornecedores_post", true)
  async criar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @UploadedFiles() arquivos: ArquivoEnviado[] | undefined, @Body() corpo: Record<string, unknown> | undefined,
    @Res({ passthrough: true }) resposta: Response) {
    const arquivo = arquivoEnviado(arquivos);
    const opcoes = opcoesDeLeitura(corpo);
    const mapeamento = mapeamentoEnviado(corpo);
    const resultado = await this.importacao.criar(ator, empresa, { nome: arquivo.originalname, conteudo: arquivo.buffer }, opcoes, mapeamento);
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
    operationId: "detalhar_importacao_fornecedores__lote_id__get", summary: "Detalhar Importação de Fornecedores", permissao: PERMISSAO,
    detalhe: "Lote com a prévia por linha: valor original e interpretado, situação e mensagens, revalidada contra o cadastro atual.",
    naoEncontrado: true, caminho: [LOTE], resposta: ImportacaoDeFornecedores,
  })
  detalhar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("lote_id") lote: string) {
    return this.importacao.detalhar(ator, empresa, uuid(lote, "lote_id"));
  }

  @Patch(":lote_id/linhas/:numero")
  @ApiLeitura({
    operationId: "editar_linha_importacao_fornecedores__lote_id__linhas__numero__patch", summary: "Editar Linha da Importação",
    permissao: PERMISSAO,
    detalhe: "Corrige valores, exclui ou devolve a linha e escolhe entre ignorar ou atualizar quando o CNPJ já está cadastrado.",
    naoEncontrado: true, caminho: [LOTE, NUMERO], resposta: ImportacaoDeFornecedores,
  })
  @ApiResponse({ status: 409, description: "Lote já confirmado", type: Erro })
  async editar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("lote_id") lote: string,
    @Param("numero") numero: string, @Body() edicao: EdicaoDaLinhaDto) {
    const id = uuid(lote, "lote_id");
    const linha = Number(inteiro(numero, "path", "numero", 2147483647n));
    const valores = edicao.valores && Object.fromEntries(Object.entries(edicao.valores)
      .filter(([campo, valor]) => CAMPOS.has(campo) && valor !== undefined)) as Partial<Record<CampoFornecedor, string | null>>;
    const resultado = await this.importacao.editarLinha(ator, empresa, id, linha, { valores, excluida: edicao.excluida, acao: edicao.acao });
    if ("invalido" in resultado) throw new UnprocessableEntityException({ detail: resultado.invalido });
    return resultado.lote;
  }

  @Post(":lote_id/confirmar")
  @HttpCode(200)
  @ApiLeitura({
    operationId: "confirmar_importacao_fornecedores__lote_id__confirmar_post", summary: "Confirmar Importação de Fornecedores",
    permissao: PERMISSAO,
    detalhe: "Revalida o lote contra o cadastro atual e grava tudo numa transação: cria os novos, atualiza só os campos\n"
      + "preenchidos dos duplicados marcados para atualizar e ignora o resto. Confirmar de novo devolve o mesmo resultado.\n\n"
      + "Linha com erro, duplicado sem escolha ou cadastro alterado por outra pessoa: 409 com as linhas a revisar\n"
      + "(`loc` = `[\"linhas\", numero, campo]`) e nada é gravado.",
    naoEncontrado: true, caminho: [LOTE], resposta: ImportacaoDeFornecedores,
  })
  @ApiResponse({ status: 409, description: "Linhas que precisam de revisão antes de confirmar", content: VALIDACAO })
  async confirmar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("lote_id") lote: string) {
    const resultado = await this.importacao.confirmar(ator, empresa, uuid(lote, "lote_id"));
    if ("pendencias" in resultado) {
      throw new ConflictException({
        detail: resultado.pendencias.map(({ numero, campo, mensagem }) => ({
          type: "revisar_linha", loc: ["linhas", numero, ...(campo ? [campo] : [])], msg: mensagem, input: null,
        })),
      });
    }
    return resultado.lote;
  }
}
