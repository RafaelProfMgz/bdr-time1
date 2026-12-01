import type { ReactNode } from "react";
import { AvisoHistorico, card, Fonte, NaoIdentificado, Texto, Valor } from "@/components/ui";
import { casasDaUnidade, formatarMoeda, formatarPct } from "@/lib/formato";
import type { Obra, ObraSemelhante, Origem } from "@/lib/tipos";
import { TabelaRolavel } from "@/components/TabelaRolavel";

/** Dados da obra e itens de planilha com origem. Usada no dialog e na página imprimível. */
export function FichaObra({ obra, semelhante }: { obra: Obra; semelhante?: ObraSemelhante }) {
  const campos: { rotulo: string; valor: ReactNode }[] = [
    { rotulo: "Tipologia", valor: obra.tipologia },
    { rotulo: "Localização", valor: obra.cidade ? `${obra.cidade}/${obra.uf}` : <Texto valor={obra.uf} /> },
    { rotulo: "Ano", valor: obra.ano === null ? <NaoIdentificado /> : <span className="tabular-nums">{obra.ano}</span> },
    { rotulo: "Comprimento", valor: <Valor valor={obra.comprimento} unidade="m" /> },
    { rotulo: "Largura", valor: <Valor valor={obra.largura} unidade="m" /> },
    { rotulo: "Altura", valor: <Valor valor={obra.altura} unidade="m" /> },
    { rotulo: "Área construída", valor: <Valor valor={obra.area} unidade="m²" /> },
    { rotulo: "Capacidade", valor: <Valor valor={obra.capacidade} unidade="t" casas={0} /> },
    { rotulo: "Fundação", valor: <Texto valor={obra.fundacao} /> },
  ];

  const chaveOrigem = (o: Origem) => `${o.obra}\u0000${o.arquivo}\u0000${o.aba}`;
  const frequencia = new Map<string, number>();
  for (const i of obra.itens) frequencia.set(chaveOrigem(i.origem), (frequencia.get(chaveOrigem(i.origem)) ?? 0) + 1);
  const chaveComum = [...frequencia.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const origemComum = obra.itens.find((i) => chaveOrigem(i.origem) === chaveComum)?.origem;

  return (
    <div className="flex flex-col gap-6">
      <AvisoHistorico compacto />

      {semelhante ? (
        <section aria-labelledby="por-que" className="flex flex-col gap-2">
          <h3 id="por-que" className="text-base font-semibold">
            Por que esta obra?
          </h3>
          <ul className="flex flex-wrap gap-2">
            {semelhante.comparados.map((c) => (
              <li key={c.campo} className="rounded-full bg-surface-muted px-3 py-1 text-xs">
                {c.campo}: {c.diferencaPct === 0 ? "igual" : `${c.diferencaPct > 0 ? "+" : ""}${formatarPct(c.diferencaPct)}`}
              </li>
            ))}
            {semelhante.ausentes.map((a) => (
              <li
                key={a}
                className="rounded-full border border-dashed border-border-input px-3 py-1 text-xs text-muted italic"
              >
                {a}: não identificado na obra
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="dados-obra" className="flex flex-col gap-2">
        <h3 id="dados-obra" className="text-base font-semibold">
          Dados do projeto
        </h3>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
          {campos.map((c) => (
            <div key={c.rotulo} className="flex justify-between gap-3 border-b border-border py-1">
              <dt className="text-muted">{c.rotulo}</dt>
              <dd className="text-right">{c.valor}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted">
          Fonte: {obra.nome} · {obra.arquivo ? <span className="font-mono">{obra.arquivo}</span> : <NaoIdentificado />}
        </p>
      </section>

      <section aria-labelledby="itens-obra" className="flex flex-col gap-2">
        <h3 id="itens-obra" className="text-base font-semibold">
          Itens da planilha ({obra.itens.length})
        </h3>
        {origemComum ? (
          <p className="text-xs text-muted">
            Origem: {origemComum.obra} · <span className="font-mono">{origemComum.arquivo}</span> · aba {origemComum.aba}
            {frequencia.size > 1 ? " (linhas de outra origem trazem a origem completa)" : ""}
          </p>
        ) : null}
        {obra.itens.length === 0 ? (
          <p className={`${card} p-3 text-sm text-muted`}>
            Esta obra não tem planilha de orçamento detalhada revisada (itens com quantidade e custo). Os dados que
            ela tem nas planilhas de gestão aparecem em &quot;Dados das planilhas&quot;.
          </p>
        ) : (
        <TabelaRolavel rotulo="Itens da planilha">
          <table className="w-full text-left">
            <thead className="bg-surface-muted text-xs tracking-wide text-muted uppercase">
              <tr>
                <th className="h-10 px-3 font-medium">Descrição</th>
                <th className="h-10 px-3 text-right font-medium">Quantidade</th>
                <th className="h-10 px-3 text-right font-medium">Custo unit.{obra.ano === null ? "" : ` (${obra.ano})`}</th>
                <th className="h-10 px-3 font-medium">Origem</th>
              </tr>
            </thead>
            <tbody>
              {obra.itens.map((i) => (
                <tr key={i.id} className="border-t border-border">
                  <td className="h-10 px-3">{i.descricao}</td>
                  <td className="h-10 px-3 text-right">
                    <Valor valor={i.quantidade} unidade={i.unidade} casas={i.unidade === "t" ? 3 : casasDaUnidade(i.unidade)} />
                  </td>
                  <td className="h-10 px-3 text-right tabular-nums">
                    {i.custoUnitario === null ? <Texto valor={null} /> : formatarMoeda(i.custoUnitario)}
                  </td>
                  <td className="h-10 px-3">
                    {chaveOrigem(i.origem) === chaveComum ? (
                      <span
                        className="text-xs text-muted"
                        title={`${i.origem.obra} · ${i.origem.arquivo} · aba ${i.origem.aba} · linha ${i.origem.linha}`}
                      >
                        linha {i.origem.linha}
                        <span className="sr-only">
                          {` de ${i.origem.obra}, arquivo ${i.origem.arquivo}, aba ${i.origem.aba}`}
                        </span>
                      </span>
                    ) : (
                      <Fonte {...i.origem} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaRolavel>
        )}
      </section>
    </div>
  );
}
