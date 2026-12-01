"use client";

import { Building2, UserRound } from "lucide-react";
import { Suspense } from "react";
import { PainelConta } from "@/components/app/PainelConta";
import { PainelEmpresa } from "@/components/app/PainelEmpresa";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/shadcn/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shadcn/tabs";
import { useParametrosUrl } from "@/hooks/use-parametro-url";
import type { SecaoConfiguracoes } from "@/lib/rotas";

const SECOES: SecaoConfiguracoes[] = ["empresa", "conta"];

function secaoDe(valor: string | null): SecaoConfiguracoes | null {
  return SECOES.find((s) => s === valor) ?? null;
}

/**
 * Configurações (empresa e conta) abertas por `?config=empresa|conta` em qualquer página do app.
 * Abrir: `<Link href="?config=conta">`. O botão Voltar fecha. Montado uma vez em AppShell.
 */
export function ConfiguracoesDialog() {
  return (
    <Suspense fallback={null}>
      <ConfiguracoesInterno />
    </Suspense>
  );
}

function ConfiguracoesInterno() {
  const { ler, escrever } = useParametrosUrl();
  const secao = secaoDe(ler("config"));

  return (
    <Dialog open={secao !== null} onOpenChange={(abrir) => (abrir ? undefined : escrever({ config: null }))}>
      <DialogContent className="app-shell max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto bg-surface sm:max-w-4xl" aria-describedby="configuracoes-descricao">
        <DialogHeader>
          <DialogTitle className="text-xl">Configurações</DialogTitle>
          <DialogDescription id="configuracoes-descricao">Empresa, equipe, preferências deste aparelho e saída.</DialogDescription>
        </DialogHeader>
        <Tabs value={secao ?? "conta"} onValueChange={(v) => escrever({ config: v })}>
          <TabsList className="h-10 w-full sm:w-fit" aria-label="Seções das configurações">
            <TabsTrigger value="empresa" className="min-h-10 gap-1.5 px-4">
              <Building2 aria-hidden="true" />
              Empresa
            </TabsTrigger>
            <TabsTrigger value="conta" className="min-h-10 gap-1.5 px-4">
              <UserRound aria-hidden="true" />
              Conta
            </TabsTrigger>
          </TabsList>
          <TabsContent value="empresa" className="flex flex-col gap-6 pt-2">
            <PainelEmpresa />
          </TabsContent>
          <TabsContent value="conta" className="pt-2">
            <PainelConta />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
