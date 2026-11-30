import { Body, Controller, Get, HttpCode, Param, Post, Query, UnprocessableEntityException, UseFilters, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Ator } from "../../../empresa/application/empresa.service";
import { AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import { PrecosService } from "../../application/precos.service";
import { ApiLeitura, BUSCA, ID_BIGINT, paginaDaObra } from "./acervo.openapi";
import { escalar, inteiro, invalido, pagina } from "./parametros.http";
import { RevisaoPrecoDto } from "./precos.dto";
import { PaginaPrecos, PrecoDetalhe } from "./precos.response";

const PRECO = [{ name: "preco_id", schema: ID_BIGINT }];
const CATEGORIA = { name: "categoria", schema: { type: "string", maxLength: 40, nullable: true } };
const idDoPreco = (id: string) => inteiro(id, "path", "preco_id", 9223372036854775807n).toString();

@ApiTags("Histórico")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter)
@UseGuards(FirebaseGuard)
@Controller()
export class PrecosController {
  constructor(private readonly precos: PrecosService) {}

  @Get("precos")
  @ApiLeitura({
    operationId: "listar_precos_precos_get", summary: "Listar Precos", permissao: "preco:ver",
    detalhe: "Tabela de preços: referências das planilhas (com origem) e preços por fornecedor.",
    consulta: [BUSCA, CATEGORIA, ...paginaDaObra()], resposta: PaginaPrecos,
  })
  listar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Query("busca") busca?: string | string[],
    @Query("categoria") categoria?: string | string[], @Query("limite") limite?: string | string[],
    @Query("deslocamento") deslocamento?: string | string[]) {
    const categoriaInformada = escalar(categoria);
    if (categoriaInformada !== undefined && [...categoriaInformada].length > 40) {
      invalido("string_too_long", "query", "categoria", categoriaInformada, "String should have at most 40 characters");
    }
    return this.precos.listar(ator, empresa, {
      ...pagina(escalar(limite), escalar(deslocamento), escalar(busca)), categoria: categoriaInformada,
    });
  }

  @Get("precos/:preco_id")
  @ApiLeitura({
    operationId: "detalhar_preco_precos__preco_id__get", summary: "Detalhar Preco", permissao: "preco:ver",
    detalhe: "Preço da planilha com a linha de origem (cabeçalho e valor de cada coluna), a revisão\n"
      + "atual e o histórico de revisões.",
    naoEncontrado: true, caminho: PRECO, resposta: PrecoDetalhe,
  })
  detalhar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("preco_id") id: string) {
    return this.precos.detalhar(ator, empresa, idDoPreco(id));
  }

  @Post("precos/:preco_id/revisao")
  @HttpCode(200)
  @ApiLeitura({
    operationId: "revisar_preco_precos__preco_id__revisao_post", summary: "Revisar Preco", permissao: "insumo:gerenciar",
    detalhe: "Revisão humana do preço: aprovar, corrigir (com os valores novos) ou rejeitar. Corrigir e\n"
      + "rejeitar exigem justificativa. Antes e depois ficam na auditoria.",
    naoEncontrado: true, caminho: PRECO, resposta: PrecoDetalhe,
  })
  async revisar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @Param("preco_id") id: string, @Body() revisao: RevisaoPrecoDto) {
    const resultado = await this.precos.revisar(ator, empresa, idDoPreco(id), revisao);
    if ("invalida" in resultado) throw new UnprocessableEntityException({ detail: resultado.invalida });
    return resultado.preco;
  }
}
