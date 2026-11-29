"use client";

import {
  Building2,
  FileText,
  LoaderCircle,
  MessageSquareText,
  RotateCcw,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/shadcn/command";
import {
  type ObraDeReferenciaDoAcervo,
  type OrcamentosRecentes,
  useConsultaAcervo,
} from "@/lib/acervo";
import {
  ehAtalhoDaPaleta,
  empresaParaConsulta,
  filtrarItensComando,
  normalizarBuscaComando,
  type ItemBuscaComando,
} from "@/lib/busca-comandos";

type RotaEstatica = {
  href: string;
  titulo: string;
  icone: LucideIcon;
};

const ROTAS_ESTATICAS: readonly RotaEstatica[] = [
  { href: "/projetar", titulo: "Planejar orçamento", icone: MessageSquareText },
  { href: "/orcamentos", titulo: "Orçamentos", icone: FileText },
  { href: "/conta", titulo: "Conta", icone: UserRound },
];

export function PaletaComandos({
  aberta,
  aoMudarAberta,
  empresaId,
}: {
  aberta: boolean;
  aoMudarAberta: (aberta: boolean) => void;
  empresaId?: string;
}) {
  const router = useRouter();
  const [termo, setTermo] = useState("");
  const empresaDaConsulta = empresaParaConsulta(aberta, empresaId);
  const consultaOrcamentos = useConsultaAcervo<OrcamentosRecentes>(
    empresaDaConsulta,
    "/orcamentos?limite=500",
  );
  const consultaObras = useConsultaAcervo<ObraDeReferenciaDoAcervo[]>(
    empresaDaConsulta,
    "/referencias",
  );

  useEffect(() => {
    function aoPressionarTecla(evento: KeyboardEvent) {
      if (!ehAtalhoDaPaleta(evento)) return;
      evento.preventDefault();
      aoMudarAberta(true);
    }

    window.addEventListener("keydown", aoPressionarTecla);
    return () => window.removeEventListener("keydown", aoPressionarTecla);
  }, [aoMudarAberta]);

  const termoNormalizado = normalizarBuscaComando(termo).trim();
  const rotasFiltradas = ROTAS_ESTATICAS.filter(({ titulo }) =>
    normalizarBuscaComando(titulo).includes(termoNormalizado)
  );

  const itensOrcamentos: ItemBuscaComando[] =
    consultaOrcamentos && "dados" in consultaOrcamentos
      ? consultaOrcamentos.dados.orcamentos.map((orcamento) => ({
          tipo: "orcamento",
          id: orcamento.id,
          titulo: orcamento.titulo,
          codigo: orcamento.codigo,
          href: `/orcamentos/${encodeURIComponent(orcamento.id)}`,
        }))
      : [];
  const itensObras: ItemBuscaComando[] =
    consultaObras && "dados" in consultaObras
      ? consultaObras.dados.map((obra) => ({
          tipo: "obra",
          id: String(obra.id),
          titulo: obra.nome,
          href: `/obras/${encodeURIComponent(String(obra.id))}`,
        }))
      : [];
  const orcamentosFiltrados = filtrarItensComando(itensOrcamentos, termo);
  const obrasFiltradas = filtrarItensComando(itensObras, termo);

  const carregandoOrcamentos = Boolean(
    empresaDaConsulta && consultaOrcamentos === null,
  );
  const carregandoObras = Boolean(empresaDaConsulta && consultaObras === null);
  const erroOrcamentos = consultaOrcamentos && "erro" in consultaOrcamentos
    ? consultaOrcamentos
    : null;
  const erroObras = consultaObras && "erro" in consultaObras
    ? consultaObras
    : null;
  const temResultados = rotasFiltradas.length
    + orcamentosFiltrados.length
    + obrasFiltradas.length > 0;
  const exibirVazio = !temResultados
    && !carregandoOrcamentos
    && !carregandoObras
    && !erroOrcamentos
    && !erroObras;

  function mudarAberta(proximaAberta: boolean) {
    aoMudarAberta(proximaAberta);
    if (!proximaAberta) setTermo("");
  }

  function navegar(href: string) {
    setTermo("");
    aoMudarAberta(false);
    router.push(href);
  }

  return (
    <CommandDialog
      open={aberta}
      onOpenChange={mudarAberta}
      shouldFilter={false}
      loop
    >
      <CommandInput
        value={termo}
        onValueChange={setTermo}
        placeholder="Buscar telas, orçamentos e obras…"
        aria-label="Buscar telas, orçamentos e obras"
      />
      <CommandList>
        {exibirVazio ? (
          <CommandEmpty>Nenhum resultado encontrado.</CommandEmpty>
        ) : null}

        {rotasFiltradas.length > 0 ? (
          <CommandGroup heading="Ir para">
            {rotasFiltradas.map((rota) => (
              <CommandItem
                key={rota.href}
                value={`rota:${rota.href}`}
                onSelect={() => navegar(rota.href)}
              >
                <rota.icone aria-hidden="true" />
                <span>{rota.titulo}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {rotasFiltradas.length > 0
          && (carregandoOrcamentos
            || carregandoObras
            || erroOrcamentos
            || erroObras
            || orcamentosFiltrados.length > 0
            || obrasFiltradas.length > 0) ? <CommandSeparator /> : null}

        {carregandoOrcamentos ? (
          <CommandGroup heading="Orçamentos">
            <div role="status" className="flex items-center gap-2 px-2 py-3 text-sm text-muted">
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              Carregando orçamentos…
            </div>
          </CommandGroup>
        ) : erroOrcamentos ? (
          <CommandGroup heading="Orçamentos">
            <p role="alert" className="px-2 py-2 text-xs text-danger">
              {erroOrcamentos.erro}
            </p>
            <CommandItem
              value="recarregar:orcamentos"
              onSelect={() => erroOrcamentos.recarregar()}
            >
              <RotateCcw aria-hidden="true" />
              Tentar carregar orçamentos de novo
            </CommandItem>
          </CommandGroup>
        ) : orcamentosFiltrados.length > 0 ? (
          <CommandGroup heading="Orçamentos">
            {orcamentosFiltrados.map((item) => (
              <CommandItem
                key={`orcamento:${item.id}`}
                value={`orcamento:${item.id}`}
                onSelect={() => navegar(item.href)}
              >
                <FileText aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{item.titulo}</span>
                {item.codigo ? (
                  <span className="shrink-0 text-xs text-muted">{item.codigo}</span>
                ) : null}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}

        {carregandoObras ? (
          <CommandGroup heading="Obras">
            <div role="status" className="flex items-center gap-2 px-2 py-3 text-sm text-muted">
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              Carregando obras…
            </div>
          </CommandGroup>
        ) : erroObras ? (
          <CommandGroup heading="Obras">
            <p role="alert" className="px-2 py-2 text-xs text-danger">
              {erroObras.erro}
            </p>
            <CommandItem
              value="recarregar:obras"
              onSelect={() => erroObras.recarregar()}
            >
              <RotateCcw aria-hidden="true" />
              Tentar carregar obras de novo
            </CommandItem>
          </CommandGroup>
        ) : obrasFiltradas.length > 0 ? (
          <CommandGroup heading="Obras">
            {obrasFiltradas.map((item) => (
              <CommandItem
                key={`obra:${item.id}`}
                value={`obra:${item.id}`}
                onSelect={() => navegar(item.href)}
              >
                <Building2 aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{item.titulo}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
    </CommandDialog>
  );
}
