import type { Ator } from "../../empresa/application/empresa.service";
import {
  BUSCAR_ITENS, LIMITE_ITENS, LIMITE_TEXTO_ITENS, LIMITE_TIPOLOGIAS, MAX_RODADAS, MAX_TOKENS_ENTENDIMENTO,
  MAX_TOKENS_RESPOSTA, MONTAR_BUSCA, aparar, chavesDaIa, chavesParaIa, contextoDaEmpresa, ehObjeto,
  floatPython, instrucaoDaResposta, prefixo, resumoDasObras, semPrecos, sistema, textoDaMensagem,
  textoPython, usoDaFerramenta, type Ferramenta, type Json, type Mensagem,
} from "../domain/assistente";
import {
  BuscaIndisponivel, IaErro, PERMISSAO_PLANEJAR, atributosDaObra, atributosDoPedido, chavesJson, medidasDoPedido,
  recompor, type Chaves, type ObrasSemelhantes,
} from "../domain/planejamento";
import type { Acesso, DependenciasPlanejamento } from "./portas";

export interface RespostaDoAssistente extends ObrasSemelhantes {
  entendimento: string;
  chaves: Chaves;
  resposta: string | null;
  modelo: string;
}

export class PlanejamentoService {
  constructor(private readonly d: DependenciasPlanejamento) {}

  acessar(ator: Ator, empresa: string | undefined) {
    return this.d.dados.acessar(ator, empresa, PERMISSAO_PLANEJAR);
  }

  validarChaves(dados: Record<string, unknown>) {
    return this.d.validarChaves(dados);
  }

  /** Candidatos da busca, referências autorizadas do Postgres e ordem do serviço de similaridade. */
  async semelhantes(ator: Ator, acesso: Acesso, chaves: Chaves): Promise<ObrasSemelhantes> {
    const { ids, fatorFaixa } = await this.d.candidatos.selecionar(acesso.empresa, chaves.tipologia, medidasDoPedido(chaves));
    const obras = ids.length ? await this.d.dados.referencias(ator, acesso, ids) : [];
    if (!obras.length) return { semelhantes: [], fator_faixa: fatorFaixa };
    const resultados = await this.d.ranking.ranquear(atributosDoPedido(chaves), obras.map(atributosDaObra));
    return { semelhantes: recompor(resultados, obras), fator_faixa: fatorFaixa };
  }

  /**
   * Pedido livre: a IA monta as chaves, a busca e o ranking acham as obras e a IA comenta.
   * Falha da IA no entendimento lança `IaErro`; falha no comentário deixa `resposta` nula com a lista válida.
   */
  async assistente(ator: Ator, acesso: Acesso, pergunta: string): Promise<RespostaDoAssistente> {
    const tipologias = await this.d.dados.tipologias(ator, acesso, LIMITE_TIPOLOGIAS);
    const instrucoes = sistema(contextoDaEmpresa(tipologias));

    const primeira = await this.d.modelo.conversar(
      instrucoes, [{ role: "user", content: [{ text: pergunta }] }], [MONTAR_BUSCA],
      { forcar: MONTAR_BUSCA.name, maxTokens: MAX_TOKENS_ENTENDIMENTO },
    );
    const uso = usoDaFerramenta(primeira.mensagem, MONTAR_BUSCA.name);
    const entrada = uso && ehObjeto(uso.input) ? uso.input : {};
    const entendimento = aparar(entrada.entendimento ? textoPython(entrada.entendimento) : "") || pergunta;
    const chaves = await chavesDaIa(entrada, pergunta, this.d.validarChaves);

    const resultado = await this.semelhantes(ator, acesso, chaves);

    const ferramentas: Ferramenta[] = acesso.permissoes.includes("projeto:ver") && this.d.itens ? [BUSCAR_ITENS] : [];
    const tecnico = await this.d.dados.contextoTecnico(ator, acesso, resultado.semelhantes.map(({ obra }) => obra.id));
    const dados: Json = {
      pedido: pergunta,
      chaves_da_busca: chavesParaIa(chaves),
      faixa_usada: resultado.fator_faixa,
      obras_semelhantes: resumoDasObras(resultado, tecnico),
    };
    const mensagens: Mensagem[] = [{ role: "user", content: [{ text: instrucaoDaResposta(dados) }] }];
    let resposta: string | null = null;
    try {
      for (let rodada = 0; rodada < MAX_RODADAS; rodada++) {
        const r = await this.d.modelo.conversar(instrucoes, mensagens, ferramentas.length ? ferramentas : undefined,
          { maxTokens: MAX_TOKENS_RESPOSTA });
        mensagens.push(r.mensagem);
        if (r.parada !== "tool_use") {
          resposta = semPrecos(textoDaMensagem(r.mensagem)) || null;
          break;
        }
        const retornos = [];
        for (const bloco of Array.isArray(r.mensagem.content) ? r.mensagem.content : []) {
          const pedido = bloco.toolUse;
          if (!ehObjeto(pedido)) continue;
          const saida = pedido.name === BUSCAR_ITENS.name && ferramentas.length
            ? await this.executarItens(ator, acesso, ehObjeto(pedido.input) ? pedido.input : {})
            : { erro: "ferramenta desconhecida" };
          retornos.push({ toolResult: { toolUseId: pedido.toolUseId, content: [{ json: saida }] } });
        }
        mensagens.push({ role: "user", content: retornos });
      }
    } catch (erro) {
      if (!(erro instanceof IaErro || erro instanceof BuscaIndisponivel)) throw erro;
      this.d.avisar?.(`Assistente sem descrição: ${erro.constructor.name}`);
    }

    return {
      semelhantes: resultado.semelhantes,
      fator_faixa: resultado.fator_faixa,
      entendimento,
      chaves: chavesJson(chaves),
      resposta,
      modelo: this.d.nomeDoModelo,
    };
  }

  private async executarItens(ator: Ator, acesso: Acesso, entrada: Record<string, unknown>) {
    const texto = prefixo(aparar(entrada.texto ? textoPython(entrada.texto) : ""), LIMITE_TEXTO_ITENS);
    if (!texto) return { erro: "informe o texto" };
    const fornecedor = entrada.fornecedor;
    const podeInsumo = acesso.permissoes.includes("insumo:ver");
    if (fornecedor && !podeInsumo) return { erro: "sem permissão para filtrar por fornecedor" };
    const quantidade = entrada.quantidade ? floatPython(entrada.quantidade) : null;
    const r = await (this.d.itens as NonNullable<DependenciasPlanejamento["itens"]>).buscar(ator, acesso, {
      texto,
      limite: LIMITE_ITENS,
      ...(quantidade && quantidade > 0 && Number.isFinite(quantidade) ? { quantidade } : {}),
      ...(fornecedor ? { fornecedor: prefixo(textoPython(fornecedor), LIMITE_TEXTO_ITENS) } : {}),
    });
    return {
      itens: r.itens.map((item) => ({
        descricao: item.descricao,
        unidade: item.unidade,
        quantidade: item.quantidade === null ? null : Number(item.quantidade),
        obra: item.obra_nome,
        arquivo: item.nome_arquivo,
      })),
      faixa_de_quantidade: r.fator_faixa,
      fornecedores_encontrados: r.fornecedores,
    };
  }
}
