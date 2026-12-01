import { Body, Controller, Get, HttpCode, Param, Post, Query, UnprocessableEntityException, UseFilters, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Ator } from "../../../empresa/application/empresa.service";
import { AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import { RevisaoLoteService } from "../../application/revisao-lote.service";
import { ApiLeitura, BUSCA, paginaDaObra } from "./acervo.openapi";
import { lerTexto } from "../../../../infra/http/pydantic";
import { coletar, escalar, inteiro, invalido, pagina } from "./parametros.http";
import { AprovacaoEmLoteDto } from "./revisao-lote.dto";
import { AprovacaoDaAba, DetalheDaAba, PaginaAbas } from "./revisao-lote.response";

const PERMISSAO = "insumo:gerenciar";
const CAMINHO = [
  { name: "documento_id", schema: { type: "integer", minimum: 1, maximum: 2147483647 } },
  { name: "aba", schema: { type: "string", minLength: 1, maxLength: 120 } },
];

function abaDoCaminho(documento: string, aba: string) {
  const lida = coletar({
    documentoId: () => Number(inteiro(documento, "path", "documento_id", 2147483647n)),
    aba: () => {
      const texto = lerTexto(aba, { minLength: 1, maxLength: 120 });
      return texto.ok ? aba : invalido(texto.type, "path", "aba", aba, texto.msg, texto.ctx);
    },
  });
  return lida;
}

@ApiTags("Histórico")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter)
@UseGuards(FirebaseGuard)
@Controller()
export class RevisaoLoteController {
  constructor(private readonly revisao: RevisaoLoteService) {}

  @Get("revisao/abas")
  @ApiLeitura({
    operationId: "listar_abas_revisao_abas_get", summary: "Listar Abas Pendentes", permissao: PERMISSAO,
    detalhe: "Fila de revisão: abas de planilhas com linhas pendentes, com os totais por situação e as linhas com alerta.",
    consulta: [BUSCA, ...paginaDaObra(50)], resposta: PaginaAbas,
  })
  listar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Query("busca") busca?: string | string[],
    @Query("limite") limite?: string | string[], @Query("deslocamento") deslocamento?: string | string[]) {
    return this.revisao.listar(ator, empresa, pagina(escalar(limite) ?? "50", escalar(deslocamento), escalar(busca)));
  }

  @Get("revisao/documentos/:documento_id/abas/:aba")
  @ApiLeitura({
    operationId: "detalhar_aba_revisao_documentos__documento_id__abas__aba__get", summary: "Detalhar Aba", permissao: PERMISSAO,
    detalhe: "Linhas para conferir antes da aprovação em lote: as pendentes com alerta (unidade desconhecida, valor fora da\n"
      + "faixa, descrição vazia) e uma amostra espaçada das demais.",
    naoEncontrado: true, caminho: CAMINHO, resposta: DetalheDaAba,
  })
  detalhar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @Param("documento_id") documento: string, @Param("aba") aba: string) {
    return this.revisao.detalhar(ator, empresa, abaDoCaminho(documento, aba));
  }

  @Post("revisao/documentos/:documento_id/abas/:aba/aprovacao")
  @HttpCode(200)
  @ApiLeitura({
    operationId: "aprovar_aba_revisao_documentos__documento_id__abas__aba__aprovacao_post", summary: "Aprovar Aba", permissao: PERMISSAO,
    detalhe: "Aprova as linhas pendentes da aba. As linhas com alerta só entram com `incluir_alertas` e justificativa.\n"
      + "Cada linha aprovada gera um registro de auditoria.",
    naoEncontrado: true, caminho: CAMINHO, resposta: AprovacaoDaAba,
  })
  async aprovar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @Param("documento_id") documento: string, @Param("aba") aba: string, @Body() corpo: AprovacaoEmLoteDto) {
    const resultado = await this.revisao.aprovar(ator, empresa, {
      ...abaDoCaminho(documento, aba), incluirAlertas: corpo.incluir_alertas ?? false, justificativa: corpo.justificativa,
    });
    if ("invalida" in resultado) throw new UnprocessableEntityException({ detail: resultado.invalida });
    return resultado.resultado;
  }
}
