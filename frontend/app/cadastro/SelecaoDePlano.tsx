import "@/app/acesso.css";
import { Check } from "lucide-react";
import { botao } from "@/components/ui";
import type { PlanoDaEmpresa } from "@/lib/empresa";
import { formatarMoeda, formatarNumero } from "@/lib/formato";

const CONTEUDO: Record<string, { motivo: string; vantagens: readonly string[] }> = {
  free: {
    motivo: "Para empresas que estão começando com uma equipe pequena.",
    vantagens: ["Consulta a obras de referência", "Histórico dos orçamentos salvos"],
  },
  pro: {
    motivo: "Para empresas que dividem o planejamento entre mais pessoas.",
    vantagens: ["Vagas para profissionais técnicos e comerciais", "Acesso por perfil na mesma empresa"],
  },
  enterprise: {
    motivo: "Para empresas que precisam incluir pessoas conforme a equipe cresce.",
    vantagens: ["Novos acessos conforme a demanda", "Perfil de acesso definido por pessoa"],
  },
};

export function SelecaoDePlano({ planos, selecionado, erro, aoSelecionar, aoTentarNovamente }: {
  planos: PlanoDaEmpresa[] | "erro" | null;
  selecionado: string;
  erro: string | undefined;
  aoSelecionar: (codigo: string) => void;
  aoTentarNovamente: () => void;
}) {
  return (
    <fieldset aria-describedby={erro ? "dica-plano erro-plano" : "dica-plano"} className="@container min-w-0">
      <legend className="sr-only">Plano da empresa</legend>
      <p id="dica-plano" className="text-sm text-muted">
        Todos os planos estão sem custo nesta fase. Escolha de acordo com o tamanho da equipe.
      </p>
      {planos === null ? (
        <p role="status" className="mt-3 text-muted">Carregando planos…</p>
      ) : planos === "erro" ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p role="alert" className="text-danger">Não foi possível carregar os planos.</p>
          <button type="button" className={botao.fantasma} onClick={aoTentarNovamente}>Tentar novamente</button>
        </div>
      ) : (
        <div className="mt-4 grid gap-3 @min-[33rem]:grid-cols-3">
          {planos.map((plano, indice) => {
            const id = indice === 0 ? "campo-plano" : `campo-plano-${plano.codigo}`;
            const conteudo = CONTEUDO[plano.codigo];
            return (
              <div
                key={plano.codigo}
                data-escolhido={selecionado === plano.codigo}
                className="relative flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4 transition-colors duration-150 ease-out hover:border-border-input has-[:checked]:border-primary has-[:checked]:bg-primary-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
              >
                <input
                  id={id}
                  type="radio"
                  name="plano"
                  value={plano.codigo}
                  checked={selecionado === plano.codigo}
                  onChange={() => aoSelecionar(plano.codigo)}
                  aria-describedby={`${id}-preco ${id}-usuarios${conteudo ? ` ${id}-motivo ${id}-vantagens` : ""}`}
                  className="absolute top-3 right-3 z-10 size-6 cursor-pointer opacity-0"
                />
                <span aria-hidden="true" className="plano-visto">
                  <Check />
                </span>
                <h3 className="pr-7 text-base font-semibold wrap-anywhere">
                  <label htmlFor={id} className="cursor-pointer after:absolute after:inset-0">{plano.nome}</label>
                </h3>
                <div>
                  <p id={`${id}-preco`} className="text-2xl font-semibold tracking-tight tabular-nums">
                    {formatarMoeda(0)}
                  </p>
                  <p id={`${id}-usuarios`} className="mt-1 text-xs font-medium text-primary">
                    {plano.max_usuarios === null ? "Usuários ilimitados" : `Até ${formatarNumero(plano.max_usuarios, 0)} usuários`}
                  </p>
                </div>

                {conteudo ? (
                  <>
                    <p id={`${id}-motivo`} className="text-sm leading-snug text-muted">{conteudo.motivo}</p>
                    <ul id={`${id}-vantagens`} className="mt-auto flex flex-col gap-2 border-t border-border pt-3 text-xs">
                      {conteudo.vantagens.map((vantagem) => (
                        <li key={vantagem} className="flex items-start gap-2">
                          <Check aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-primary" />
                          {vantagem}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      {erro ? <p id="erro-plano" role="alert" className="mt-3 text-xs text-danger">{erro}</p> : null}
    </fieldset>
  );
}
