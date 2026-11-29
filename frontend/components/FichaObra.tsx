import { AvisoHistorico, card, NaoIdentificado, Texto, Valor } from "@/components/ui";
import { rotuloStatus, type FichaDaObra } from "@/lib/acervo";
import { formatarMoeda } from "@/lib/formato";

export function FichaObra({ obra }: { obra: FichaDaObra }) {
  const local = [obra.cidade, obra.uf].filter(Boolean).join(" / ") || null;
  return (
    <>
      <dl className={`${card} grid gap-4 p-4 sm:grid-cols-4`}>
        <div><dt className="text-muted">Localização</dt><dd><Texto valor={local} /></dd></div>
        <div><dt className="text-muted">Ano</dt><dd><Texto valor={obra.ano?.toString() ?? null} /></dd></div>
        <div>
          <dt className="text-muted">Área</dt>
          <dd><Valor valor={obra.area_m2 === null ? null : Number(obra.area_m2)} unidade="m²" /></dd>
        </div>
        <div><dt className="text-muted">Situação</dt><dd>{rotuloStatus(obra.status)}</dd></div>
      </dl>

      <section aria-labelledby="documentos-obra" className="flex flex-col gap-3">
        <h2 id="documentos-obra" className="text-xl font-semibold">Documentos recentes</h2>
        {!obra.documentos.length ? <p className="text-muted">Nenhum documento disponível.</p> : (
          <ul className={`${card} divide-y divide-border`}>
            {obra.documentos.map((documento) => (
              <li key={documento.id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                <span className="font-mono text-xs">{documento.nome_arquivo}</span>
                <span className="text-xs text-muted">
                  {[documento.disciplina, documento.revisao && `rev. ${documento.revisao}`, rotuloStatus(documento.status)]
                    .filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="itens-obra" className="flex flex-col gap-3">
        <h2 id="itens-obra" className="text-xl font-semibold">Itens revisados</h2>
        {!obra.itens.length ? <p className="text-muted">Nenhum item revisado disponível.</p> : (
          <>
            <AvisoHistorico />
            <div className={`${card} overflow-x-auto`}>
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2">Descrição</th>
                    <th scope="col" className="px-3 py-2 text-right">Quantidade</th>
                    {obra.pode_ver_precos ? <th scope="col" className="px-3 py-2 text-right">Custo unitário</th> : null}
                    <th scope="col" className="px-3 py-2">Origem</th>
                  </tr>
                </thead>
                <tbody>
                  {obra.itens.map((item) => (
                    <tr key={item.id} className="border-t border-border">
                      <td className="px-3 py-2">{item.descricao}</td>
                      <td className="px-3 py-2 text-right">
                        {item.quantidade === null ? <NaoIdentificado /> : (
                          <>
                            <Valor valor={Number(item.quantidade)} unidade={item.unidade ?? ""} casas={4} />
                            {item.unidade === null ? <span className="block text-xs text-muted">Unidade não identificada</span> : null}
                          </>
                        )}
                      </td>
                      {obra.pode_ver_precos ? (
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {item.custo_unitario === null ? <NaoIdentificado /> : formatarMoeda(Number(item.custo_unitario))}
                        </td>
                      ) : null}
                      <td className="px-3 py-2">
                        <span className="block font-mono text-xs">{item.nome_arquivo}{item.revisao ? ` · rev. ${item.revisao}` : ""}</span>
                        <span className="text-xs text-muted">{item.aba} · linha {item.linha}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
}
