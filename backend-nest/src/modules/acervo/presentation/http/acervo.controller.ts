import { Controller, Get, Param, Query, UnprocessableEntityException, UseFilters, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ApiPermissao } from "../../../../infra/http/http";
import type { Ator } from "../../../empresa/application/empresa.service";
import { ApiEmpresaAtiva, AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import { AcervoService } from "../../application/acervo.service";

function invalido(tipo: string, origem: string, campo: string, input: unknown, msg: string): never {
  throw new UnprocessableEntityException({ detail: [{ type: tipo, loc: [origem, campo], msg, input }] });
}

function inteiro(input: string, origem: "path" | "query", campo: string, maximo: bigint, minimo = 1n) {
  if (!/^[+-]?\d+(?:\.0+)?$/.test(input.trim())) {
    return invalido("int_parsing", origem, campo, input, "Input should be a valid integer, unable to parse string as an integer");
  }
  const valor = BigInt(input.trim().split(".")[0]);
  if (valor < minimo) return invalido("greater_than_equal", origem, campo, input, `Input should be greater than or equal to ${minimo}`);
  if (valor > maximo) return invalido("less_than_equal", origem, campo, input, `Input should be less than or equal to ${maximo}`);
  return valor;
}

function obraId(id: string) {
  return Number(inteiro(id, "path", "obra_id", 2147483647n));
}

function pagina(limite?: string, deslocamento?: string, busca?: string) {
  if (busca !== undefined && [...busca].length > 120) {
    invalido("string_too_long", "query", "busca", busca, "String should have at most 120 characters");
  }
  return { busca, limite: Number(inteiro(limite ?? "100", "query", "limite", 500n)),
    deslocamento: Number(inteiro(deslocamento ?? "0", "query", "deslocamento", 1000000n, 0n)) };
}

@ApiBearerAuth("HTTPBearer")
@ApiEmpresaAtiva()
@UseFilters(ErroAcessoFilter)
@UseGuards(FirebaseGuard)
@Controller()
export class AcervoController {
  constructor(private readonly acervo: AcervoService) {}

  @Get("obras")
  @ApiTags("Acervo")
  @ApiPermissao("obra:ver")
  @ApiOperation({ operationId: "listar_obras_obras_get" })
  obras(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "obras" });
  }

  @Get("obras/:obra_id")
  @ApiTags("Acervo")
  @ApiPermissao("obra:ver")
  @ApiOperation({ operationId: "detalhar_obra_obras__obra_id__get" })
  obra(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @Param("obra_id") id: string, @Query("offset") offset?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "obra", id: obraId(id),
      offset: Number(inteiro(offset ?? "0", "query", "offset", 2147483647n, 0n)) });
  }

  @Get("referencias")
  @ApiTags("Acervo")
  @ApiPermissao("obra:ver")
  @ApiOperation({ operationId: "listar_referencias_referencias_get" })
  referencias(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "referencias" });
  }

  @Get("referencias/:obra_id")
  @ApiTags("Acervo")
  @ApiPermissao("obra:ver")
  @ApiOperation({ operationId: "detalhar_referencia_referencias__obra_id__get" })
  referencia(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("obra_id") id: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "referencia", id: obraId(id) });
  }

  @Get("armazens")
  @ApiTags("Histórico")
  @ApiPermissao("obra:ver")
  @ApiOperation({ operationId: "listar_armazens_armazens_get" })
  armazens(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "armazens" });
  }

  @Get("armazens/:armazem_id")
  @ApiTags("Histórico")
  @ApiPermissao("obra:ver")
  @ApiOperation({ operationId: "detalhar_armazem_armazens__armazem_id__get" })
  armazem(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("armazem_id") id: string) {
    return this.acervo.consultar(ator, empresa, {
      tipo: "armazem", id: inteiro(id, "path", "armazem_id", 9223372036854775807n).toString(),
    });
  }

  @Get("obras/:obra_id/historico")
  @ApiTags("Histórico")
  @ApiPermissao("obra:ver")
  @ApiOperation({ operationId: "historico_da_obra_obras__obra_id__historico_get" })
  historico(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("obra_id") id: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "historico", id: obraId(id) });
  }

  @Get("obras/:obra_id/propostas")
  @ApiTags("Histórico")
  @ApiPermissao("obra:ver")
  @ApiOperation({ operationId: "propostas_da_obra_obras__obra_id__propostas_get" })
  propostasDaObra(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("obra_id") id: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "propostas-da-obra", id: obraId(id) });
  }

  @Get("obras/:obra_id/quantitativos")
  @ApiTags("Histórico")
  @ApiPermissao("obra:ver")
  @ApiOperation({ operationId: "quantitativos_da_obra_obras__obra_id__quantitativos_get" })
  quantitativos(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("obra_id") id: string,
    @Query("busca") busca?: string, @Query("limite") limite?: string, @Query("deslocamento") deslocamento?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "quantitativos", id: obraId(id), ...pagina(limite, deslocamento, busca) });
  }

  @Get("obras/:obra_id/orcamento")
  @ApiTags("Histórico")
  @ApiPermissao("obra:ver")
  @ApiOperation({ operationId: "orcamento_da_obra_obras__obra_id__orcamento_get" })
  planilha(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("obra_id") id: string,
    @Query("fonte") fonte = "orcamento", @Query("busca") busca?: string, @Query("limite") limite?: string,
    @Query("deslocamento") deslocamento?: string) {
    if (fonte !== "orcamento" && fonte !== "mc_total" && fonte !== "custo_sienge") {
      return invalido("literal_error", "query", "fonte", fonte, "Input should be 'orcamento', 'mc_total' or 'custo_sienge'");
    }
    return this.acervo.consultar(ator, empresa, { tipo: "planilha", id: obraId(id), fonte, ...pagina(limite, deslocamento, busca) });
  }

  @Get("orcamentos")
  @ApiTags("Acervo")
  @ApiPermissao("orcamento:ver")
  @ApiOperation({ operationId: "listar_orcamentos_orcamentos_get" })
  orcamentos(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Query("limite") limite?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "orcamentos", limite: Number(inteiro(limite ?? "10", "query", "limite", 500n)) });
  }

  @Get("orcamentos/:orcamento_id")
  @ApiTags("Acervo")
  @ApiPermissao("orcamento:ver")
  @ApiOperation({ operationId: "detalhar_orcamento_orcamentos__orcamento_id__get" })
  orcamento(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("orcamento_id") id: string) {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) {
      return invalido("uuid_parsing", "path", "orcamento_id", id, "Input should be a valid UUID");
    }
    return this.acervo.consultar(ator, empresa, { tipo: "orcamento", id });
  }

  @Get("propostas")
  @ApiTags("Acervo")
  @ApiPermissao("orcamento:ver")
  @ApiOperation({ operationId: "listar_propostas_propostas_get" })
  propostas(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa?: string) {
    return this.acervo.consultar(ator, empresa, { tipo: "propostas" });
  }
}
