import { Body, Controller, Get, Post, UseFilters, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { ApiPermissao } from "../../../../infra/http/http";
import { EmpresaService, type Ator } from "../../application/empresa.service";
import { ApiEmpresaAtiva, AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "./acesso.http";
import { EmpresaDto, MembroDto } from "./empresa.dto";
import { EmpresaDetalhe, EmpresaOut, MeOut, MembroOut, PlanoOut } from "./empresa.response";

const erro = { type: "object", required: ["detail"], properties: { detail: { type: "string" } } };
const validacao = { type: "object", required: ["detail"], properties: {
  detail: { type: "array", items: { type: "object", additionalProperties: true } },
} };

@ApiTags("auth")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter)
@UseGuards(FirebaseGuard)
@Controller("auth")
export class AuthController {
  constructor(private readonly empresas: EmpresaService) {}

  @Get("me")
  @ApiOperation({ summary: "Me", operationId: "me_auth_me_get" })
  @ApiResponse({ status: 200, type: MeOut })
  @ApiResponse({ status: 401, schema: erro })
  @ApiResponse({ status: 503, schema: erro })
  me(@AtorAtual() ator: Ator) {
    return this.empresas.perfil(ator);
  }
}

@ApiTags("empresas")
@UseFilters(ErroAcessoFilter)
@Controller()
export class EmpresaController {
  constructor(private readonly empresas: EmpresaService) {}

  @Get("planos")
  @ApiOperation({ summary: "Listar Planos", operationId: "listar_planos_planos_get" })
  @ApiResponse({ status: 200, type: [PlanoOut] })
  @ApiResponse({ status: 503, schema: erro })
  planos() {
    return this.empresas.planos();
  }

  @Post("empresas")
  @ApiOperation({ summary: "Criar Empresa", operationId: "criar_empresa_empresas_post" })
  @ApiResponse({ status: 201, type: EmpresaOut })
  @ApiResponse({ status: 400, schema: erro })
  @ApiResponse({ status: 401, schema: erro })
  @ApiResponse({ status: 422, schema: validacao })
  @ApiResponse({ status: 503, schema: erro })
  @ApiBearerAuth("HTTPBearer")
  @UseGuards(FirebaseGuard)
  cadastrar(@AtorAtual() ator: Ator, @Body() dados: EmpresaDto) {
    return this.empresas.cadastrar(ator, dados);
  }

  @Get("empresas/ativa")
  @ApiOperation({ summary: "Empresa Ativa", operationId: "empresa_ativa_empresas_ativa_get" })
  @ApiResponse({ status: 200, type: EmpresaDetalhe })
  @ApiResponse({ status: 400, schema: erro })
  @ApiResponse({ status: 401, schema: erro })
  @ApiResponse({ status: 403, schema: erro })
  @ApiResponse({ status: 422, schema: validacao })
  @ApiResponse({ status: 503, schema: erro })
  @ApiBearerAuth("HTTPBearer")
  @ApiEmpresaAtiva()
  @UseGuards(FirebaseGuard)
  detalhe(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa?: string) {
    return this.empresas.detalhe(ator, empresa);
  }
}

@ApiTags("empresas")
@ApiBearerAuth("HTTPBearer")
@ApiEmpresaAtiva()
@UseFilters(ErroAcessoFilter)
@UseGuards(FirebaseGuard)
@Controller("membros")
export class MembroController {
  constructor(private readonly empresas: EmpresaService) {}

  @Get()
  @ApiOperation({ summary: "Listar Membros", operationId: "listar_membros_membros_get" })
  @ApiResponse({ status: 200, type: [MembroOut] })
  @ApiResponse({ status: 400, schema: erro })
  @ApiResponse({ status: 401, schema: erro })
  @ApiResponse({ status: 403, schema: erro })
  @ApiResponse({ status: 422, schema: validacao })
  @ApiResponse({ status: 503, schema: erro })
  @ApiPermissao("membro:gerenciar")
  membros(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa?: string) {
    return this.empresas.membros(ator, empresa);
  }

  @Post()
  @ApiOperation({ summary: "Adicionar Membro", operationId: "adicionar_membro_membros_post" })
  @ApiResponse({ status: 201, type: MembroOut })
  @ApiResponse({ status: 400, schema: erro })
  @ApiResponse({ status: 401, schema: erro })
  @ApiResponse({ status: 403, schema: erro })
  @ApiResponse({ status: 409, schema: erro })
  @ApiResponse({ status: 422, schema: validacao })
  @ApiResponse({ status: 503, schema: erro })
  @ApiPermissao("membro:gerenciar")
  adicionar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Body() dados: MembroDto) {
    return this.empresas.adicionarMembro(ator, empresa, dados);
  }
}
