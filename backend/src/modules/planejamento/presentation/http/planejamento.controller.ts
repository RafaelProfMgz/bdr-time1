import {
  Body, Catch, Controller, HttpCode, Post, UnprocessableEntityException, UseFilters, UseGuards, applyDecorators,
  type ArgumentsHost, type ExceptionFilter, type Type,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { ApiPermissao } from "../../../../infra/http/http";
import { ApiHeaderEmpresa, ApiResposta422 } from "../../../../infra/http/openapi";
import { serializavel } from "../../../../infra/http/pydantic";
import type { Ator } from "../../../empresa/application/empresa.service";
import { AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import { PlanejamentoService } from "../../application/planejamento.service";
import {
  BuscaIndisponivel, DETALHE_ASSISTENTE_INDISPONIVEL, DETALHE_BUSCA_INDISPONIVEL, DETALHE_RANKING_INDISPONIVEL, IaErro,
  PERMISSAO_PLANEJAR, RankingIndisponivel, RankingNaoFinito,
} from "../../domain/planejamento";
import { ChavesDoPedidoDto, PerguntaAoAssistenteDto, chavesDoDto, validarCorpo } from "./planejamento.dto";
import { ErroPlanejamento, ObrasSemelhantesResposta, RespostaDoAssistenteResposta } from "./planejamento.response";

type Indisponivel = BuscaIndisponivel | RankingIndisponivel | IaErro;

@Catch(BuscaIndisponivel, RankingIndisponivel, IaErro)
export class DependenciaIndisponivelFilter implements ExceptionFilter<Indisponivel> {
  catch(erro: Indisponivel, host: ArgumentsHost) {
    const detail = erro instanceof BuscaIndisponivel ? DETALHE_BUSCA_INDISPONIVEL
      : erro instanceof RankingIndisponivel ? DETALHE_RANKING_INDISPONIVEL : DETALHE_ASSISTENTE_INDISPONIVEL;
    host.switchToHttp().getResponse<Response>().status(503).json({ detail });
  }
}

const DESCRICAO_ERRO: Record<number, string> = {
  400: "`X-Empresa-Id` ausente quando o usuário tem várias empresas",
  401: "Token ausente, inválido, expirado ou revogado",
  403: "Sem vínculo com a empresa ou sem a permissão exigida",
  503: "Autenticação não configurada no servidor",
};

function ApiPlanejamento(operationId: string, summary: string, detalhe: string, corpo: Type<unknown>, resposta: Type<unknown>) {
  return applyDecorators(
    ApiOperation({ operationId, summary, description: `**Permissão:** \`${PERMISSAO_PLANEJAR}\`\n\n${detalhe}` }),
    ApiPermissao(PERMISSAO_PLANEJAR),
    ApiHeaderEmpresa(),
    ApiBody({ type: corpo, required: true }),
    ApiResponse({ status: 200, description: "Successful Response", type: resposta }),
    ...[400, 401, 403, 503].map((status) => ApiResponse({ status, description: DESCRICAO_ERRO[status], type: ErroPlanejamento })),
    ApiResposta422(),
  );
}

/** O 422 do serviço de similaridade para entrada sem saída finita vira o erro de validação público, sobre o corpo recebido. */
function naoFinito(corpo: unknown) {
  return new UnprocessableEntityException({
    detail: [{ type: "value_error", loc: ["body"], msg: new RankingNaoFinito().message, input: serializavel(corpo), ctx: { error: {} } }],
  });
}

@ApiTags("Planejamento")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter, DependenciaIndisponivelFilter)
@UseGuards(FirebaseGuard)
@Controller("planejamento")
export class PlanejamentoController {
  constructor(private readonly planejamento: PlanejamentoService) {}

  @Post("semelhantes")
  @HttpCode(200)
  @ApiPlanejamento(
    "obras_semelhantes_planejamento_semelhantes_post", "Obras Semelhantes",
    "Obras ordenadas por semelhança aproximada ao pedido.\n\n"
      + "O Meilisearch faz uma busca livre (tipologia por texto + faixa em volta das medidas, aberta\n"
      + "até juntar ao menos 5 obras) e devolve só os ids; os campos revisados vêm\n"
      + "do Postgres (com RLS) e o scikit-learn ranqueia. Compara só os campos presentes no pedido e\n"
      + "na obra; campo ausente vai em `ausentes` e não entra na distância.",
    ChavesDoPedidoDto, ObrasSemelhantesResposta,
  )
  async semelhantes(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Body() corpo: unknown) {
    const acesso = await this.planejamento.acessar(ator, empresa);
    const chaves = chavesDoDto(await validarCorpo(ChavesDoPedidoDto, corpo));
    try {
      return await this.planejamento.semelhantes(ator, acesso, chaves);
    } catch (erro) {
      if (erro instanceof RankingNaoFinito) throw naoFinito(corpo);
      throw erro;
    }
  }

  @Post("assistente")
  @HttpCode(200)
  @ApiPlanejamento(
    "perguntar_ao_assistente_planejamento_assistente_post", "Perguntar Ao Assistente",
    "Pedido em texto livre → IA (Bedrock) monta as chaves → busca + ranking → IA comenta.\n\n"
      + "Devolve o entendimento, as chaves, a lista de obras semelhantes (a mesma de\n"
      + "`/planejamento/semelhantes`) e um texto com referências e dicas. O que não veio da base vem\n"
      + "marcado como (estimativa).",
    PerguntaAoAssistenteDto, RespostaDoAssistenteResposta,
  )
  async assistente(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Body() corpo: unknown) {
    const acesso = await this.planejamento.acessar(ator, empresa);
    const { pergunta } = await validarCorpo(PerguntaAoAssistenteDto, corpo);
    try {
      return await this.planejamento.assistente(ator, acesso, pergunta);
    } catch (erro) {
      if (erro instanceof RankingNaoFinito) throw naoFinito(corpo);
      throw erro;
    }
  }
}
