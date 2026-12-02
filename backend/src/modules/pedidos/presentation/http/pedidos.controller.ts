import {
  Catch, Controller, HttpCode, Post, UploadedFiles, UseFilters, UseGuards, UseInterceptors,
  type ArgumentsHost, type ExceptionFilter,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import { PedidosService } from "../../application/pedidos.service";
import {
  ArquivoInvalido, DETALHE_INDISPONIVEL, DETALHE_TRANSCRICAO_INDISPONIVEL, MENSAGEM_ARQUIVO_GRANDE, MENSAGEM_AUDIO_GRANDE,
  ProcessamentoIndisponivel, TAMANHO_MAXIMO, TAMANHO_MAXIMO_AUDIO, TranscricaoIndisponivel, validarFormato,
} from "../../domain/pedido";
import { PodeCriarOrcamento } from "./permissao.guard";
import { ApiPedido } from "./pedidos.openapi";
import { arquivoDoCampo, receberArquivo, type ArquivoEnviado } from "./upload";

@Catch(ArquivoInvalido, ProcessamentoIndisponivel)
export class PedidosFilter implements ExceptionFilter<ArquivoInvalido | ProcessamentoIndisponivel> {
  catch(erro: ArquivoInvalido | ProcessamentoIndisponivel, host: ArgumentsHost) {
    const [status, detail] = erro instanceof ArquivoInvalido ? [422, erro.message]
      : [503, erro instanceof TranscricaoIndisponivel ? DETALHE_TRANSCRICAO_INDISPONIVEL : DETALHE_INDISPONIVEL];
    host.switchToHttp().getResponse<Response>().status(status).json({ detail });
  }
}

const receberDocumento = receberArquivo({
  campo: "arquivo", limite: TAMANHO_MAXIMO, mensagemGrande: MENSAGEM_ARQUIVO_GRANDE, validarNome: validarFormato,
});
const receberAudio = receberArquivo({ campo: "audio", limite: TAMANHO_MAXIMO_AUDIO, mensagemGrande: MENSAGEM_AUDIO_GRANDE });

@ApiTags("Pedido")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter, PedidosFilter)
@UseGuards(FirebaseGuard, PodeCriarOrcamento)
@Controller("pedidos")
export class PedidosController {
  constructor(private readonly pedidos: PedidosService) {}

  @Post("arquivo")
  @HttpCode(200)
  @UseInterceptors(receberDocumento)
  @ApiPedido({
    operationId: "ler_arquivo_pedidos_arquivo_post", summary: "Ler Arquivo", campo: "arquivo",
    descricaoCampo: "PDF, XLSX, XLS, XLSB, CSV, TXT ou MD, até 10 MB",
    detalhe: "Extrai o texto do arquivo do pedido. O arquivo não é guardado.",
  })
  lerArquivo(@UploadedFiles() arquivos: ArquivoEnviado[] | undefined) {
    const arquivo = arquivoDoCampo(arquivos, "arquivo");
    return this.pedidos.lerArquivo(arquivo.originalname, arquivo.buffer);
  }

  @Post("transcricao")
  @HttpCode(200)
  @UseInterceptors(receberAudio)
  @ApiPedido({
    operationId: "transcrever_pedidos_transcricao_post", summary: "Transcrever", campo: "audio",
    descricaoCampo: "WAV PCM de 16 kHz, 16 bits e mono, até 5 minutos e 25 MB",
    detalhe: "Transcreve o áudio do pedido (pt-BR) com o Amazon Transcribe Streaming. O áudio não é guardado.",
  })
  transcrever(@UploadedFiles() arquivos: ArquivoEnviado[] | undefined) {
    return this.pedidos.transcrever(arquivoDoCampo(arquivos, "audio").buffer);
  }
}
