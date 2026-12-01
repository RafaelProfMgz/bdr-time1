"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/shadcn/sheet";
import { botao, campo } from "@/components/ui";
import { rotas } from "@/lib/rotas";
import { cnpjValido, criarFornecedor, UFS, type NovoFornecedor } from "@/lib/historico";

const VAZIO: Required<{ [K in keyof NovoFornecedor]: string }> = {
  razao_social: "",
  nome_fantasia: "",
  cnpj: "",
  contato: "",
  email: "",
  telefone: "",
  cidade: "",
  uf: "",
};

function mascaraCnpj(texto: string): string {
  const d = texto.replace(/\D/g, "").slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

/** Botão "Cadastrar fornecedor" que abre um painel lateral com os campos do fornecedor. */
export function CadastroFornecedor({ empresa }: { empresa: string }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [dados, setDados] = useState(VAZIO);
  const [erros, setErros] = useState<Partial<Record<keyof NovoFornecedor, string>>>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  function mudar(campoNome: keyof NovoFornecedor, valor: string) {
    setDados((d) => ({ ...d, [campoNome]: campoNome === "cnpj" ? mascaraCnpj(valor) : valor }));
    setErros((e) => ({ ...e, [campoNome]: undefined }));
  }

  function validar(): boolean {
    const novos: typeof erros = {};
    if (dados.razao_social.trim().length < 2) novos.razao_social = "Informe a razão social.";
    if (dados.cnpj.trim() && !cnpjValido(dados.cnpj)) novos.cnpj = "CNPJ inválido: confira os dígitos.";
    if (dados.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(dados.email.trim())) novos.email = "E-mail inválido.";
    setErros(novos);
    return Object.keys(novos).length === 0;
  }

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErroGeral(null);
    if (!validar()) return;
    setEnviando(true);
    try {
      const corpo = Object.fromEntries(
        Object.entries(dados).map(([k, v]) => [k, v.trim() ? v.trim() : null]),
      ) as NovoFornecedor;
      const criado = await criarFornecedor(empresa, corpo);
      setAberto(false);
      setDados(VAZIO);
      router.push(rotas.fornecedores({ id: criado.id }), { scroll: false });
    } catch (e) {
      setErroGeral(e instanceof Error ? e.message : "Não foi possível cadastrar o fornecedor.");
    } finally {
      setEnviando(false);
    }
  }

  const entrada = (
    nome: keyof NovoFornecedor,
    rotulo: string,
    extra: { tipo?: string; dica?: string; obrigatorio?: boolean; modo?: "text" | "numeric" | "tel" | "email" } = {},
  ) => (
    <label className="flex flex-col gap-1 text-sm font-medium">
      <span>
        {rotulo}
        {extra.obrigatorio ? <span className="text-danger"> *</span> : null}
      </span>
      <input
        type={extra.tipo ?? "text"}
        inputMode={extra.modo}
        value={dados[nome]}
        onChange={(e) => mudar(nome, e.target.value)}
        placeholder={extra.dica}
        aria-invalid={Boolean(erros[nome])}
        aria-describedby={erros[nome] ? `erro-${nome}` : undefined}
        className={`${campo} h-10 font-normal`}
      />
      {erros[nome] ? (
        <span id={`erro-${nome}`} className="text-xs font-normal text-danger">
          {erros[nome]}
        </span>
      ) : null}
    </label>
  );

  return (
    <Sheet open={aberto} onOpenChange={setAberto}>
      <SheetTrigger asChild>
        <button type="button" className={botao.primario}>
          <Plus aria-hidden="true" className="size-4" />
          Cadastrar fornecedor
        </button>
      </SheetTrigger>
      <SheetContent className="app-shell w-full overflow-y-auto bg-surface sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Cadastrar fornecedor</SheetTitle>
          <SheetDescription>Só a razão social é obrigatória. O CNPJ é conferido e não pode repetir na empresa.</SheetDescription>
        </SheetHeader>
        <form onSubmit={(e) => void salvar(e)} noValidate className="flex flex-col gap-3 px-4 pb-6">
          {entrada("razao_social", "Razão social", { obrigatorio: true })}
          {entrada("nome_fantasia", "Nome fantasia")}
          {entrada("cnpj", "CNPJ", { dica: "00.000.000/0000-00", modo: "numeric" })}
          <div className="grid gap-3 sm:grid-cols-2">
            {entrada("contato", "Contato", { dica: "Nome de quem atende" })}
            {entrada("telefone", "Telefone", { tipo: "tel", modo: "tel" })}
          </div>
          {entrada("email", "E-mail", { tipo: "email", modo: "email" })}
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
            {entrada("cidade", "Cidade")}
            <label className="flex flex-col gap-1 text-sm font-medium">
              UF
              <select value={dados.uf} onChange={(e) => mudar("uf", e.target.value)} className={`${campo} h-10 font-normal`}>
                <option value="">—</option>
                {UFS.map((uf) => (
                  <option key={uf} value={uf}>
                    {uf}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {erroGeral ? (
            <p role="alert" className="text-sm text-danger">
              {erroGeral}
            </p>
          ) : null}
          <div className="flex gap-2 pt-2">
            <button type="submit" className={botao.primario} disabled={enviando}>
              {enviando ? "Salvando…" : "Cadastrar"}
            </button>
            <button type="button" className={botao.secundario} disabled={enviando} onClick={() => setAberto(false)}>
              Cancelar
            </button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
