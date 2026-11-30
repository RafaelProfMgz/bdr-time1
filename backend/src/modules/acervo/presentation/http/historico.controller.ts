import { Controller, Get, Param, Query, UseFilters, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Ator } from "../../../empresa/application/empresa.service";
import { AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import { AcervoService } from "../../application/acervo.service";
import { ApiLeitura, BUSCA, ID_BIGINT, ID_OBRA, paginaDaObra } from "./acervo.openapi";
import {
  ArmazemDetalheResposta, ArmazemResumoResposta, HistoricoObraResposta, PaginaOrcamentoResposta,
  PaginaQuantitativosResposta, PropostaDaObra,
} from "./historico.response";
import { inteiro, invalido, obraId, pagina } from "./parametros.http";

const OBRA = [{ name: "obra_id", schema: ID_OBRA }];

@ApiTags("Histórico")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter)
@UseGuards(FirebaseGuard)
@Controller()
export class HistoricoController {
  constructor(private readonly acervo: AcervoService) {}

  @Get("armazens")
  @ApiLeitura({
    operationId: "listar_armazens_armazens_get", summary: "Listar Armazens", permissao: "obra:ver",
    detalhe: "Armazéns graneleiros do histórico técnico, com origem e status de revisão.",
    resposta: [ArmazemResumoResposta],
  })
  armazens(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "armazens" });
  }

  @Get("armazens/:armazem_id")
  @ApiLeitura({
    operationId: "detalhar_armazem_armazens__armazem_id__get", summary: "Detalhar Armazem", permissao: "obra:ver",
    detalhe: "Armazém com todos os parâmetros da planilha (estacas, blocos, pilares, placas...).",
    naoEncontrado: true, resposta: ArmazemDetalheResposta,
    caminho: [{ name: "armazem_id", schema: ID_BIGINT }],
  })
  armazem(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("armazem_id") id: string) {
    return this.acervo.consultar(ator, empresa, {
      tipo: "armazem", id: inteiro(id, "path", "armazem_id", 9223372036854775807n).toString(),
    });
  }

  @Get("obras/:obra_id/historico")
  @ApiLeitura({
    operationId: "historico_da_obra_obras__obra_id__historico_get", summary: "Historico Da Obra", permissao: "obra:ver",
    detalhe: "Indicadores históricos da obra e, com `preco:ver`, custos por centro de custo.",
    naoEncontrado: true, caminho: OBRA, resposta: HistoricoObraResposta,
  })
  historico(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("obra_id") id: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "historico", id: obraId(id) });
  }

  @Get("obras/:obra_id/propostas")
  @ApiLeitura({
    operationId: "propostas_da_obra_obras__obra_id__propostas_get", summary: "Propostas Da Obra", permissao: "obra:ver",
    detalhe: "Propostas do Controle de Orçamentos vinculadas à obra (Nº Sienge). Valores com preco:ver.",
    naoEncontrado: true, caminho: OBRA, resposta: [PropostaDaObra],
  })
  propostasDaObra(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("obra_id") id: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "propostas-da-obra", id: obraId(id) });
  }

  @Get("obras/:obra_id/quantitativos")
  @ApiLeitura({
    operationId: "quantitativos_da_obra_obras__obra_id__quantitativos_get", summary: "Quantitativos Da Obra",
    permissao: "obra:ver", naoEncontrado: true, caminho: OBRA, consulta: [BUSCA, ...paginaDaObra()],
    resposta: PaginaQuantitativosResposta,
    detalhe: "Quantitativos orçado x projeto da obra (paginado). Valores em R$ só com `preco:ver`.",
  })
  quantitativos(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("obra_id") id: string,
    @Query("busca") busca?: string, @Query("limite") limite?: string, @Query("deslocamento") deslocamento?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "quantitativos", id: obraId(id), ...pagina(limite, deslocamento, busca) });
  }

  @Get("obras/:obra_id/orcamento")
  @ApiLeitura({
    operationId: "orcamento_da_obra_obras__obra_id__orcamento_get", summary: "Orcamento Da Obra", permissao: "obra:ver",
    detalhe: "Planilha orçamentária da obra, na ordem da planilha: Orçamento (com memorial de cálculo e\n"
      + "composição do preço), MC TOTAL ou Custo Sienge. Custos e venda só com `preco:ver`.",
    naoEncontrado: true, caminho: OBRA, resposta: PaginaOrcamentoResposta,
    consulta: [
      { name: "fonte", schema: { type: "string", default: "orcamento", enum: ["orcamento", "mc_total", "custo_sienge"] } },
      BUSCA, ...paginaDaObra(),
    ],
  })
  planilha(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("obra_id") id: string,
    @Query("fonte") fonteInformada?: string, @Query("busca") busca?: string, @Query("limite") limite?: string,
    @Query("deslocamento") deslocamento?: string) {
    const fonte = fonteInformada ?? "orcamento";
    if (fonte !== "orcamento" && fonte !== "mc_total" && fonte !== "custo_sienge") {
      return invalido("literal_error", "query", "fonte", fonte, "Input should be 'orcamento', 'mc_total' or 'custo_sienge'");
    }
    return this.acervo.consultar(ator, empresa, { tipo: "planilha", id: obraId(id), fonte, ...pagina(limite, deslocamento, busca) });
  }
}
