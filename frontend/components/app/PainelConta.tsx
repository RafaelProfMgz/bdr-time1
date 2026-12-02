"use client";

import { Building2, Languages, LogOut, Palette, Smartphone, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { InstalarApp } from "@/components/app/InstalarApp";
import { QrInstalar } from "@/components/app/QrInstalar";
import { SeletorTema } from "@/components/app/SeletorTema";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shadcn/tabs";
import { botao, NaoIdentificado } from "@/components/ui";
import { useConsultaAcervo } from "@/lib/acervo";
import { empresaAtiva, entrar, sair, useSessao } from "@/lib/armazenamento";
import { formatarCnpj, GRUPOS_DA_EMPRESA, type EmpresaDetalhe } from "@/lib/empresa";
import { escolherIdioma, IDIOMAS, useIdioma, type Idioma } from "@/lib/idioma";

export function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase() || "?";
}

function Secao({ titulo, icone: Icone, children, tituloOculto = false }: { titulo: string; icone: LucideIcon; children: ReactNode; tituloOculto?: boolean }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className={tituloOculto ? "sr-only" : "flex items-center gap-2 text-sm font-semibold"}>
        <Icone aria-hidden="true" className="size-4 text-muted" />
        {titulo}
      </h3>
      {children}
    </section>
  );
}

/** Conta do usuário: perfil, empresa (dados e troca), idioma, tema, instalar o app e sair. */
export function PainelConta({ aoNavegar }: { aoNavegar?: () => void }) {
  const sessao = useSessao();
  const idioma = useIdioma();
  const empresa = sessao ? empresaAtiva(sessao) : undefined;
  const detalhe = useConsultaAcervo<EmpresaDetalhe>(empresa?.id, "/empresas/ativa");
  if (!sessao) return null;

  const dados = detalhe && "dados" in detalhe ? detalhe.dados : null;
  const endereco = dados?.logradouro
    ? [
        `${dados.logradouro}, ${dados.numero ?? "s/n"}${dados.complemento ? ` – ${dados.complemento}` : ""}`,
        dados.bairro,
        dados.cidade && dados.uf ? `${dados.cidade}/${dados.uf}` : dados.cidade,
        dados.cep ? `CEP ${dados.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")}` : null,
      ].filter(Boolean).join(" · ")
    : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Perfil */}
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground">
          {iniciais(sessao.nome)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{sessao.nome}</p>
          <p className="truncate text-sm text-muted">{sessao.email}</p>
        </div>
      </div>

      <Tabs defaultValue="empresa">
        <TabsList className="h-10 w-full">
          <TabsTrigger value="empresa" className="gap-1.5"><Building2 aria-hidden="true" />Empresa</TabsTrigger>
          <TabsTrigger value="preferencias" className="gap-1.5"><Palette aria-hidden="true" />Preferências</TabsTrigger>
          <TabsTrigger value="app" className="gap-1.5"><Smartphone aria-hidden="true" />App</TabsTrigger>
        </TabsList>
        {/* Altura mínima igual nas abas: o diálogo não muda de tamanho ao trocar de aba. */}
        <TabsContent value="empresa" className="min-h-60 pt-2">
          <Secao titulo="Empresa" icone={Building2} tituloOculto>
        {sessao.empresas.length > 1 ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Empresa ativa</legend>
            {sessao.empresas.map((e) => (
              <label key={e.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border px-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
                <input
                  type="radio"
                  name="empresa-ativa"
                  checked={empresa?.id === e.id}
                  onChange={() => entrar({ ...sessao, empresaId: e.id })}
                  className="size-4 accent-[var(--primary)]"
                />
                {e.nome}
              </label>
            ))}
          </fieldset>
        ) : null}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {sessao.empresas.length <= 1 ? (
            <>
              <dt className="text-muted">Nome</dt>
              <dd className="font-medium">{empresa?.nome ?? "Nenhuma empresa"}</dd>
            </>
          ) : null}
          {!detalhe ? (
            <dd className="col-span-2 text-muted" role="status">Carregando dados da empresa…</dd>
          ) : "erro" in detalhe ? (
            <dd className="col-span-2 text-danger">{detalhe.erro}</dd>
          ) : dados ? (
            <>
              <dt className="text-muted">CNPJ</dt>
              <dd className="tabular-nums">{dados.cnpj ? formatarCnpj(dados.cnpj) : <NaoIdentificado />}</dd>
              <dt className="text-muted">Endereço</dt>
              <dd>{endereco ?? <NaoIdentificado />}</dd>
              <dt className="text-muted">Seu papel</dt>
              <dd>{GRUPOS_DA_EMPRESA[dados.grupo] ?? dados.grupo}</dd>
              <dt className="text-muted">Plano</dt>
              <dd>{dados.plano}</dd>
            </>
          ) : null}
        </dl>
        {empresa ? (
          <Link href="?config=empresa" scroll={false} replace className={`${botao.secundario} self-start`}>
            Dados da empresa e equipe
          </Link>
        ) : null}
      </Secao>
        </TabsContent>
        <TabsContent value="preferencias" className="flex min-h-60 flex-col gap-5 pt-2">
          <Secao titulo="Aparência" icone={Palette}>
        <SeletorTema comRotulo className="self-start" />
      </Secao>

      <Secao titulo="Idioma" icone={Languages}>
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">Idioma da interface</legend>
          {IDIOMAS.map((i) => (
            <label
              key={i.valor}
              className={`flex min-h-10 items-center gap-2 rounded-md border px-3 text-sm ${i.disponivel ? "cursor-pointer border-border has-[:checked]:border-primary has-[:checked]:bg-primary-soft" : "cursor-not-allowed border-dashed border-border text-muted"}`}
            >
              <input
                type="radio"
                name="idioma"
                value={i.valor}
                checked={idioma === i.valor}
                disabled={!i.disponivel}
                onChange={() => escolherIdioma(i.valor as Idioma)}
                className="size-4 accent-[var(--primary)]"
              />
              {i.rotulo}
              {i.disponivel ? null : <span className="text-xs">(em breve)</span>}
            </label>
          ))}
        </fieldset>
      </Secao>
        </TabsContent>
        <TabsContent value="app" className="flex min-h-60 flex-col gap-4 pt-2">
          <Secao titulo="App" icone={Smartphone} tituloOculto>
        <InstalarApp />
        <div className="hidden flex-col items-start gap-2 sm:flex">
          <p className="text-sm text-muted">Para instalar no celular, leia este QR code:</p>
          <QrInstalar tamanho={160} />
        </div>
      </Secao>
          <Link href="/termos" onClick={aoNavegar} className="self-start text-sm font-medium text-primary underline-offset-2 hover:underline">
            Termos de Uso
          </Link>
        </TabsContent>
      </Tabs>

      <div className="flex justify-end border-t border-border pt-4">
        <button type="button" onClick={sair} className={botao.secundario}>
          <LogOut aria-hidden="true" className="size-4" />
          Sair da conta
        </button>
      </div>
    </div>
  );
}
