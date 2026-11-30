import {
  Body, Controller, Get, HttpCode, Param, Post, Query, UnprocessableEntityException, UseFilters, UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import type { Ator } from "../../../empresa/application/empresa.service";
import { AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import { ArquivosService, type Resposta } from "../../application/arquivos.service";
import { NovoArquivoDto } from "./arquivos.dto";
import { ApiArquivos, CONSULTA, DOCUMENTO_ID } from "./arquivos.openapi";
import { Arquivo, ArquivoCriado, arquivo, arquivoCriado, urlArquivo, UrlArquivo } from "./arquivos.response";
import { lerConsulta, lerDocumentoId, lerNovoArquivo } from "./arquivos.schema";

function resposta<T>(resultado: Resposta<T>): T {
  if ("invalido" in resultado) throw new UnprocessableEntityException({ detail: resultado.invalido });
  return resultado.ok;
}

@ApiTags("Histórico")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter)
@UseGuards(FirebaseGuard)
@Controller("arquivos")
export class ArquivosController {
  constructor(private readonly arquivos: ArquivosService) {}

  @Post()
  @ApiArquivos({
    operationId: "registrar_arquivo_arquivos_post", summary: "Registrar Arquivo", permissao: "projeto:importar",
    detalhe: "Registra um arquivo para uma entidade e devolve a URL assinada de envio ao S3.",
    status: 201, resposta: ArquivoCriado,
  })
  @ApiBody({ type: NovoArquivoDto })
  async registrar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Body() corpo: unknown) {
    return arquivoCriado(resposta(await this.arquivos.registrar(ator, empresa, () => lerNovoArquivo(corpo))));
  }

  @Get()
  @ApiArquivos({
    operationId: "listar_arquivos_arquivos_get", summary: "Listar Arquivos", permissao: "projeto:ver",
    detalhe: "Arquivos vinculados a uma obra, fornecedor, orçamento, proposta ou armazém.",
    consulta: CONSULTA, resposta: [Arquivo],
  })
  async listar(
    @AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Query() query: Record<string, unknown>,
  ) {
    return resposta(await this.arquivos.listar(ator, empresa, () => lerConsulta(query))).map(arquivo);
  }

  @Post(":documento_id/confirmar")
  @HttpCode(200)
  @ApiArquivos({
    operationId: "confirmar_arquivo_arquivos__documento_id__confirmar_post", summary: "Confirmar Arquivo",
    permissao: "projeto:importar", detalhe: "Confere no S3 que o envio terminou e libera o arquivo para leitura.",
    naoEncontrado: true, caminho: [DOCUMENTO_ID], resposta: Arquivo,
  })
  async confirmar(
    @AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("documento_id") id: string,
  ) {
    return arquivo(resposta(await this.arquivos.confirmar(ator, empresa, () => lerDocumentoId(id))));
  }

  @Get(":documento_id/url")
  @ApiArquivos({
    operationId: "url_do_arquivo_arquivos__documento_id__url_get", summary: "Url Do Arquivo", permissao: "projeto:ver",
    detalhe: "URL assinada e temporária para abrir o arquivo (o bucket é privado).",
    naoEncontrado: true, caminho: [DOCUMENTO_ID], resposta: UrlArquivo,
  })
  async url(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Param("documento_id") id: string) {
    return urlArquivo(resposta(await this.arquivos.urlDeLeitura(ator, empresa, () => lerDocumentoId(id))));
  }
}
