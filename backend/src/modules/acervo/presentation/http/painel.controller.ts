import { Controller, Get, UseFilters, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Ator } from "../../../empresa/application/empresa.service";
import { AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import { PainelService } from "../../application/painel.service";
import { ApiLeitura } from "./acervo.openapi";
import { Painel } from "./painel.response";

@ApiTags("Histórico")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter)
@UseGuards(FirebaseGuard)
@Controller()
export class PainelController {
  constructor(private readonly painel: PainelService) {}

  @Get("painel")
  @ApiLeitura({
    operationId: "painel_painel_get", summary: "Painel De Metricas", permissao: "obra:ver",
    detalhe: "Cobertura de campos, consistência de unidades, acesso à fonte e situação da revisão, medidos no acervo da\n"
      + "empresa (documentos superados não contam), e as métricas antes × depois da baseline (null = não medido).",
    resposta: Painel,
  })
  consultar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa?: string) {
    return this.painel.consultar(ator, empresa);
  }
}
