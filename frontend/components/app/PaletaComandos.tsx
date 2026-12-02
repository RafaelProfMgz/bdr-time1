"use client";

import { Building2, CornerDownLeft, FileUp, Monitor, Moon, Plus, Search, Settings, Sun, Upload, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { FORNECEDORES, INICIO, OBRAS, ORCAMENTOS, PRECOS, REVISAO } from "@/lib/navegacao";
import { aplicarTema } from "@/lib/tema";

type Comando = { id: string; rotulo: string; grupo: "Ir para" | "Criar" | "Ajustes"; icone: LucideIcon; termos?: string; executar: (ir: (href: string) => void) => void };

const COMANDOS: Comando[] = [
  ...[INICIO, ORCAMENTOS, OBRAS, FORNECEDORES, PRECOS, REVISAO].map<Comando>((i) => ({
    id: i.href,
    rotulo: i.rotulo,
    grupo: "Ir para",
    icone: i.icone,
    executar: (ir) => ir(i.href),
  })),
  { id: "armazens", rotulo: "Armazéns graneleiros", grupo: "Ir para", icone: Building2, termos: "silo grãos", executar: (ir) => ir("/obras?aba=armazens") },
  { id: "novo", rotulo: "Novo orçamento", grupo: "Criar", icone: Plus, termos: "planejar pedido cliente", executar: (ir) => ir("/projetar") },
  { id: "importar-precos", rotulo: "Importar tabela de preços", grupo: "Criar", icone: FileUp, termos: "planilha", executar: (ir) => ir("/precos?importar=1") },
  { id: "importar-fornecedores", rotulo: "Importar fornecedores", grupo: "Criar", icone: Upload, termos: "planilha", executar: (ir) => ir("/fornecedores?importar=1") },
  { id: "conta", rotulo: "Configurações da conta", grupo: "Ajustes", icone: Settings, termos: "senha perfil", executar: (ir) => ir("?config=conta") },
  { id: "empresa", rotulo: "Configurações da empresa", grupo: "Ajustes", icone: Building2, termos: "equipe membros", executar: (ir) => ir("?config=empresa") },
  { id: "tema-claro", rotulo: "Usar tema claro", grupo: "Ajustes", icone: Sun, executar: () => aplicarTema("claro") },
  { id: "tema-escuro", rotulo: "Usar tema escuro", grupo: "Ajustes", icone: Moon, executar: () => aplicarTema("escuro") },
  { id: "tema-sistema", rotulo: "Seguir o tema do sistema", grupo: "Ajustes", icone: Monitor, executar: () => aplicarTema("sistema") },
];

const normalizar = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Abre com Ctrl K / ⌘ K de qualquer tela logada, ou pelo evento "traco:abrir-paleta". */
export function abrirPaleta() {
  window.dispatchEvent(new Event("traco:abrir-paleta"));
}

/** Paleta de comandos (DESIGN.md seção 6): ir para páginas, criar, ajustes. Teclado: setas, Enter, Esc. */
export function PaletaComandos() {
  const router = useRouter();
  const dialogo = useRef<HTMLDialogElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const [busca, setBusca] = useState("");
  const [ativo, setAtivo] = useState(0);
  const idLista = useId();

  const abrir = useCallback(() => {
    const d = dialogo.current;
    if (!d || d.open) return;
    setBusca("");
    setAtivo(0);
    d.showModal();
    campo.current?.focus();
  }, []);

  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (dialogo.current?.open) dialogo.current.close();
        else abrir();
      }
    }
    window.addEventListener("keydown", aoTeclar);
    window.addEventListener("traco:abrir-paleta", abrir);
    return () => {
      window.removeEventListener("keydown", aoTeclar);
      window.removeEventListener("traco:abrir-paleta", abrir);
    };
  }, [abrir]);

  const filtrados = useMemo(() => {
    const q = normalizar(busca.trim());
    if (!q) return COMANDOS;
    return COMANDOS.filter((c) => normalizar(`${c.rotulo} ${c.termos ?? ""} ${c.grupo}`).includes(q));
  }, [busca]);

  function executar(c: Comando) {
    dialogo.current?.close();
    c.executar((href) => router.push(href, { scroll: !href.startsWith("?") }));
  }

  function aoTeclarNoCampo(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAtivo((a) => (filtrados.length ? (a + 1) % filtrados.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAtivo((a) => (filtrados.length ? (a - 1 + filtrados.length) % filtrados.length : 0));
    } else if (e.key === "Enter" && filtrados[ativo]) {
      e.preventDefault();
      executar(filtrados[ativo]);
    }
  }

  let grupoAnterior = "";

  return (
    <dialog
      ref={dialogo}
      aria-label="Buscar ou ir para"
      className="dialog-animado app-shell m-auto mt-[12vh] w-[min(36rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-surface p-0 text-foreground shadow-2xl backdrop:bg-noite/60"
      onClick={(e) => {
        if (e.target === dialogo.current) dialogo.current?.close();
      }}
    >
      <div className="flex items-center gap-3 border-b border-border px-4">
        <Search aria-hidden="true" className="size-5 shrink-0 text-muted" strokeWidth={1.75} />
        <input
          ref={campo}
          role="combobox"
          aria-expanded="true"
          aria-controls={idLista}
          aria-activedescendant={filtrados[ativo] ? `${idLista}-${filtrados[ativo].id}` : undefined}
          aria-label="Buscar comando ou página"
          placeholder="Buscar ou ir para…"
          value={busca}
          onChange={(e) => {
            setBusca(e.target.value);
            setAtivo(0);
          }}
          onKeyDown={aoTeclarNoCampo}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
        <kbd className="rounded border border-border px-1.5 text-xs text-muted">Esc</kbd>
      </div>
      <ul id={idLista} role="listbox" aria-label="Comandos" className="max-h-[min(24rem,60vh)] overflow-y-auto p-2">
        {filtrados.length === 0 ? (
          <li className="px-3 py-8 text-center text-muted">Nada encontrado para “{busca}”.</li>
        ) : (
          filtrados.map((c, i) => {
            const cabecalho = c.grupo !== grupoAnterior ? c.grupo : null;
            grupoAnterior = c.grupo;
            const selecionado = i === ativo;
            return (
              <li key={c.id} role="presentation">
                {cabecalho ? (
                  <p role="presentation" className="px-3 pt-3 pb-1 text-xs font-semibold text-muted">
                    {cabecalho}
                  </p>
                ) : null}
                <div
                  id={`${idLista}-${c.id}`}
                  role="option"
                  aria-selected={selecionado}
                  onMouseMove={() => setAtivo(i)}
                  onClick={() => executar(c)}
                  className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 ${selecionado ? "bg-primary-soft text-foreground" : "text-foreground"}`}
                >
                  <c.icone aria-hidden="true" className={`size-5 shrink-0 ${selecionado ? "text-primary" : "text-muted"}`} strokeWidth={1.75} />
                  <span className="flex-1">{c.rotulo}</span>
                  {selecionado ? <CornerDownLeft aria-hidden="true" className="size-4 text-muted" /> : null}
                </div>
              </li>
            );
          })
        )}
      </ul>
    </dialog>
  );
}
