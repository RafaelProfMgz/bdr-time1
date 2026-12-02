import { Body, Controller, Get, Param, Post, UnprocessableEntityException, UseFilters, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Ator } from "../../../empresa/application/empresa.service";
import { AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import { FornecedoresService } from "../../application/fornecedores.service";
import { ApiLeitura } from "./acervo.openapi";
import { NovoFornecedorDto } from "./fornecedores.dto";
import { FornecedorDetalhe, FornecedorResumo } from "./fornecedores.response";
import { uuid } from "./parametros.http";

@ApiTags("Histórico")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter)
@UseGuards(FirebaseGuard)
@Controller("fornecedores")
export class FornecedoresController {
  constructor(private readonly fornecedores: FornecedoresService) {}

  @Get()
  @ApiLeitura({
    operationId: "listar_fornecedores_fornecedores_get", summary: "Listar Fornecedores", permissao: "fornecedor:ver",
    resposta: [FornecedorResumo],
  })
  listar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa?: string) {
    return this.fornecedores.listar(ator, empresa);
  }

  @Post()
  @ApiLeitura({
    operationId: "criar_fornecedor_fornecedores_post", summary: "Criar Fornecedor", permissao: "fornecedor:gerenciar",
    detalhe: "Cadastra um fornecedor. CNPJ (opcional) com dígitos verificadores; único na empresa.",
    status: 201, resposta: FornecedorResumo,
  })
  async criar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Body() novo: NovoFornecedorDto) {
    const resultado = await this.fornecedores.criar(ator, empresa, novo);
    if ("invalido" in resultado) throw new UnprocessableEntityException({ detail: resultado.invalido });
    return resultado.fornecedor;
  }

  @Get(":fornecedor_id")
  @ApiLeitura({
    operationId: "detalhar_fornecedor_fornecedores__fornecedor_id__get", summary: "Detalhar Fornecedor",
    permissao: "fornecedor:ver", detalhe: "Fornecedor com os insumos que fornece; preço só com `preco:ver`.",
    naoEncontrado: true, caminho: [{ name: "fornecedor_id", schema: { type: "string", format: "uuid" } }],
    resposta: FornecedorDetalhe,
  })
  detalhar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("fornecedor_id") id: string) {
    return this.fornecedores.detalhar(ator, empresa, uuid(id, "fornecedor_id"));
  }
}
