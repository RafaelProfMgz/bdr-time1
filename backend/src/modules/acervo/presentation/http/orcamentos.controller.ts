import {
  Body, Controller, Delete, HttpCode, InternalServerErrorException, Param, Patch, Post, UnprocessableEntityException,
  UseFilters, UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import type { Ator } from "../../../empresa/application/empresa.service";
import { AtorAtual, EmpresaAtiva, ErroAcessoFilter, FirebaseGuard } from "../../../empresa/presentation/http/acesso.http";
import { OrcamentosService, type Leitura, type Resposta } from "../../application/orcamentos.service";
import { ApiLeitura } from "./acervo.openapi";
import { ItemEdicaoDto, ItemManualDto, OrcamentoEdicaoDto, OrcamentoNovoDto } from "./orcamentos.dto";
import { OrcamentoCriadoResposta, OrcamentoDetalheResposta } from "./orcamentos.response";
import { lerItemEdicao, lerItemManual, lerOrcamentoEdicao, lerOrcamentoNovo } from "./orcamentos.schema";
import { coletar, uuid } from "./parametros.http";

const ORCAMENTO = { name: "orcamento_id", schema: { type: "string", format: "uuid" } };
const ITEM = { name: "item_id", schema: { type: "string", format: "uuid" } };

type Caminho = { orcamento_id: string; item_id?: string };

/** Valida o caminho e o corpo juntos e devolve os 422 numa lista só, como o FastAPI. */
function ler<T>(caminho: Caminho, corpo: unknown, lerCorpo: (corpo: unknown) => Leitura<T>) {
  return (): Leitura<{ id: string; item: string; dados: T }> => {
    const falhas: object[] = [];
    const ids = { id: "", item: "" };
    try {
      const lidos = coletar({
        id: () => uuid(caminho.orcamento_id, "orcamento_id"),
        ...(caminho.item_id !== undefined && { item: () => uuid(caminho.item_id as string, "item_id") }),
      });
      ids.id = lidos.id;
      ids.item = (lidos as { item?: string }).item ?? "";
    } catch (erro) {
      if (!(erro instanceof UnprocessableEntityException)) throw erro;
      falhas.push(...(erro.getResponse() as { detail: object[] }).detail);
    }
    const dados = lerCorpo(corpo);
    if (!dados.ok) falhas.push(...dados.detail);
    return falhas.length || !dados.ok ? { ok: false, detail: falhas } : { ok: true, valor: { ...ids, dados: dados.valor } };
  };
}

function resposta<T>(resultado: Resposta<T>): T {
  if ("invalido" in resultado) throw new UnprocessableEntityException({ detail: resultado.invalido });
  if ("interno" in resultado) throw new InternalServerErrorException();
  return resultado.ok;
}

@ApiTags("Acervo")
@ApiBearerAuth("HTTPBearer")
@UseFilters(ErroAcessoFilter)
@UseGuards(FirebaseGuard)
@Controller("orcamentos")
export class OrcamentosController {
  constructor(private readonly orcamentos: OrcamentosService) {}

  @Post()
  @ApiLeitura({
    operationId: "criar_orcamento_orcamentos_post", summary: "Criar Orcamento", permissao: "orcamento:criar",
    detalhe: "Salva o rascunho montado no Planejar, com itens, origens e obras de referência.",
    status: 201, resposta: OrcamentoCriadoResposta,
  })
  @ApiBody({ type: OrcamentoNovoDto })
  async criar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined, @Body() corpo: unknown) {
    return resposta(await this.orcamentos.criar(ator, empresa, () => lerOrcamentoNovo(corpo)));
  }

  @Patch(":orcamento_id")
  @ApiLeitura({
    operationId: "editar_orcamento_orcamentos__orcamento_id__patch", summary: "Editar Orcamento", permissao: "orcamento:criar",
    detalhe: "Altera título, pedido, observação e situação (rascunho, validado, enviado, aprovado,\n"
      + "recusado). Sair do rascunho registra quem validou; voltar a ele limpa a validação.",
    naoEncontrado: true, caminho: [ORCAMENTO], resposta: OrcamentoDetalheResposta,
  })
  @ApiBody({ type: OrcamentoEdicaoDto })
  async editar(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @Param("orcamento_id") id: string, @Body() corpo: unknown) {
    const lido = ler({ orcamento_id: id }, corpo, lerOrcamentoEdicao);
    return resposta(await this.orcamentos.editar(ator, empresa, lido));
  }

  @Post(":orcamento_id/itens")
  @ApiLeitura({
    operationId: "adicionar_item_orcamentos__orcamento_id__itens_post", summary: "Adicionar Item", permissao: "orcamento:criar",
    detalhe: "Adiciona um item manual (sem obra de origem) e recalcula o total.",
    naoEncontrado: true, caminho: [ORCAMENTO], status: 201, resposta: OrcamentoDetalheResposta,
  })
  @ApiBody({ type: ItemManualDto })
  async adicionarItem(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @Param("orcamento_id") id: string, @Body() corpo: unknown) {
    const lido = ler({ orcamento_id: id }, corpo, lerItemManual);
    return resposta(await this.orcamentos.adicionarItem(ator, empresa, lido));
  }

  @Patch(":orcamento_id/itens/:item_id")
  @ApiLeitura({
    operationId: "editar_item_orcamentos__orcamento_id__itens__item_id__patch", summary: "Editar Item", permissao: "orcamento:criar",
    detalhe: "Altera um item; mudar quantidade ou custo marca o item como ajustado e recalcula o total.\n"
      + "Alterar custo exige `preco:ver`.",
    naoEncontrado: true, caminho: [ORCAMENTO, ITEM], resposta: OrcamentoDetalheResposta,
  })
  @ApiBody({ type: ItemEdicaoDto })
  async editarItem(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @Param("orcamento_id") id: string, @Param("item_id") item: string, @Body() corpo: unknown) {
    const lido = ler({ orcamento_id: id, item_id: item }, corpo, lerItemEdicao);
    return resposta(await this.orcamentos.editarItem(ator, empresa, lido));
  }

  @Delete(":orcamento_id/itens/:item_id")
  @HttpCode(204)
  @ApiLeitura({
    operationId: "remover_item_orcamentos__orcamento_id__itens__item_id__delete", summary: "Remover Item",
    permissao: "orcamento:criar", detalhe: "Remove um item e recalcula o total.",
    naoEncontrado: true, caminho: [ORCAMENTO, ITEM], status: 204,
  })
  async removerItem(@AtorAtual() ator: Ator, @EmpresaAtiva() empresa: string | undefined,
    @Param("orcamento_id") id: string, @Param("item_id") item: string) {
    const lido = ler({ orcamento_id: id, item_id: item }, {}, () => ({ ok: true, valor: {} }));
    resposta(await this.orcamentos.removerItem(ator, empresa, lido));
  }
}
