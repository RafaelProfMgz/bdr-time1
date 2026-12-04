import { applyDecorators, Controller, Get, Header, UseFilters, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { Ator } from "../../../empresa/application/empresa.service";
import { AtorAtual, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import { AdminService } from "../../application/admin.service";
import { CustosDaPlataforma, SaudeDaPlataforma, UsoDaPlataforma } from "./admin.response";

class ErroAdmin {
  @ApiProperty({ example: "A central administrativa é restrita à equipe da plataforma" }) detail!: string;
}

const ACESSO = "**Acesso:** UIDs do Firebase em `ADMIN_PLATAFORMA_UIDS` (equipe da plataforma, não as empresas).\n\n";

const ApiAdmin = (operationId: string, summary: string, descricao: string, resposta: new () => unknown) => applyDecorators(
  ApiOperation({ operationId, summary, description: ACESSO + descricao }),
  ApiResponse({ status: 200, description: "Successful Response", type: resposta }),
  ApiResponse({ status: 401, description: "Token ausente, inválido, expirado ou revogado", type: ErroAdmin }),
  ApiResponse({ status: 403, description: "Usuário fora de ADMIN_PLATAFORMA_UIDS", type: ErroAdmin }),
  ApiResponse({ status: 503, description: "Autenticação não configurada no servidor", type: ErroAdmin }),
  Header("Cache-Control", "no-store"),
);

@ApiTags("Administração")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter)
@UseGuards(FirebaseGuard)
@Controller("admin")
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get("custos")
  @ApiAdmin("custos_admin_custos_get", "Custos Da Aws",
    "Custo de uso da AWS no mês (total, por serviço, por dia e previsão de fechamento), lido do Cost Explorer.\n"
      + "Uso bruto, antes dos créditos: créditos, assinaturas e impostos ficam de fora.\n"
      + "A AWS atualiza o custo algumas vezes por dia; a central guarda o resultado por `CUSTO_CACHE_MINUTOS`.",
    CustosDaPlataforma)
  custos(@AtorAtual() ator: Ator) {
    return this.admin.custos(ator);
  }

  @Get("uso")
  @ApiAdmin("uso_admin_uso_get", "Uso Da Infraestrutura",
    "Métricas do CloudWatch: servidor, fila, armazenamento e modelo de IA. Cache de 1 minuto.", UsoDaPlataforma)
  uso(@AtorAtual() ator: Ator) {
    return this.admin.uso(ator);
  }

  @Get("saude")
  @ApiAdmin("saude_admin_saude_get", "Saude Do Sistema",
    "Sondas das dependências e estado da fila de extração agora. Cache de 10 segundos.", SaudeDaPlataforma)
  saude(@AtorAtual() ator: Ator) {
    return this.admin.saude(ator);
  }
}
