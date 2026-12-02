import { Controller, Get, Param, Query, UseFilters, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Ator } from "../../../empresa/application/empresa.service";
import { AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import { AcervoService } from "../../application/acervo.service";
import { ApiLeitura, ID_OBRA } from "./acervo.openapi";
import { OrcamentoDetalheResposta } from "./orcamentos.response";
import {
  ObraDetalheResposta, ObraReferencia, ObraReferenciaDetalheResposta, ObraResumoResposta, OrcamentosRecentesResposta,
  PropostaComercial,
} from "./obras.response";
import { inteiro, invalido, obraId } from "./parametros.http";

const OBRA = [{ name: "obra_id", schema: ID_OBRA }];
const ORCAMENTO = [{ name: "orcamento_id", schema: { type: "string", format: "uuid" } }];

@ApiTags("Acervo")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter)
@UseGuards(FirebaseGuard)
@Controller()
export class AcervoController {
  constructor(private readonly acervo: AcervoService) {}

  @Get("obras")
  @ApiLeitura({ operationId: "listar_obras_obras_get", summary: "Listar Obras", permissao: "obra:ver", resposta: [ObraResumoResposta] })
  obras(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "obras" });
  }

  @Get("obras/:obra_id")
  @ApiLeitura({
    operationId: "detalhar_obra_obras__obra_id__get", summary: "Detalhar Obra", permissao: "obra:ver",
    naoEncontrado: true, caminho: OBRA, resposta: ObraDetalheResposta,
    consulta: [{ name: "offset", schema: { type: "integer", default: 0, minimum: 0, maximum: 2147483647 } }],
  })
  obra(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @Param("obra_id") id: string, @Query("offset") offset?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "obra", id: obraId(id),
      offset: Number(inteiro(offset ?? "0", "query", "offset", 2147483647n, { ge: 0n })) });
  }

  @Get("referencias")
  @ApiLeitura({
    operationId: "listar_referencias_referencias_get", summary: "Listar Referencias", permissao: "obra:ver",
    detalhe: "Obras do acervo com os campos de projeto revisados (nulo = não identificado).",
    resposta: [ObraReferencia],
  })
  referencias(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "referencias" });
  }

  @Get("referencias/:obra_id")
  @ApiLeitura({
    operationId: "detalhar_referencia_referencias__obra_id__get", summary: "Detalhar Referencia", permissao: "obra:ver",
    detalhe: "Obra de referência com os itens revisados, usada no Planejar e na ficha da obra.",
    naoEncontrado: true, caminho: OBRA, resposta: ObraReferenciaDetalheResposta,
  })
  referencia(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("obra_id") id: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "referencia", id: obraId(id) });
  }

  @Get("orcamentos")
  @ApiLeitura({
    operationId: "listar_orcamentos_orcamentos_get", summary: "Listar Orcamentos", permissao: "orcamento:ver",
    consulta: [{ name: "limite", description: "Quantos, dos mais recentes",
      schema: { type: "integer", default: 10, minimum: 1, maximum: 500 } }],
    resposta: OrcamentosRecentesResposta,
  })
  orcamentos(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Query("limite") limite?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "orcamentos", limite: Number(inteiro(limite ?? "10", "query", "limite", 500n, { ge: 1n })) });
  }

  @Get("orcamentos/:orcamento_id")
  @ApiLeitura({
    operationId: "detalhar_orcamento_orcamentos__orcamento_id__get", summary: "Detalhar Orcamento",
    permissao: "orcamento:ver", naoEncontrado: true, caminho: ORCAMENTO, resposta: OrcamentoDetalheResposta,
  })
  orcamento(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("orcamento_id") id: string) {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) {
      return invalido("uuid_parsing", "path", "orcamento_id", id, "Input should be a valid UUID");
    }
    return this.acervo.consultar(ator, empresa, { tipo: "orcamento", id });
  }

  @Get("propostas")
  @ApiLeitura({
    operationId: "listar_propostas_propostas_get", summary: "Listar Propostas", permissao: "orcamento:ver",
    detalhe: "Orçamentos da empresa ativa no formato do painel comercial (dashboard).",
    resposta: [PropostaComercial],
  })
  propostas(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "propostas" });
  }
}
