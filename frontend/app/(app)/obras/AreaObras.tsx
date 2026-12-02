"use client";

import { FraseGuia } from "@/components/guia/FraseGuia";
import { PainelLateral } from "@/components/PainelLateral";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shadcn/tabs";
import { useParametrosUrl } from "@/hooks/use-parametro-url";
import { Comparacao } from "./Comparacao";
import { DetalheObra } from "./DetalheObra";
import { FichaArmazem } from "./FichaArmazem";
import { ListaArmazens } from "./ListaArmazens";
import { ListaObras } from "./ListaObras";

/** /obras: lista de obras ou de armazéns (?aba=), detalhe em painel (?id=) e comparação em painel largo (?comparar=). */
export function AreaObras() {
  const { ler, escrever } = useParametrosUrl();
  const aba = ler("aba") === "armazens" ? "armazens" : "obras";

  return (
    <>
      <title>{aba === "armazens" ? "Armazéns graneleiros | TRAÇO" : "Obras | TRAÇO"}</title>
      <FraseGuia
        titulo={aba === "armazens" ? "Armazéns graneleiros da empresa." : "Escolha duas obras para comparar lado a lado."}
        texto="Obras e armazéns graneleiros da empresa, com a origem de cada dado. Abra um item para ver o detalhe sem sair da lista."
      />

      <Tabs value={aba} onValueChange={(v) => escrever({ aba: v === "armazens" ? v : null, id: null, comparar: null })}>
        <TabsList aria-label="Tipo de cadastro" className="h-10 w-full sm:w-fit">
          <TabsTrigger value="obras" className="min-h-9 flex-1 px-4 sm:flex-none">
            Obras
          </TabsTrigger>
          <TabsTrigger value="armazens" className="min-h-9 flex-1 px-4 sm:flex-none">
            Armazéns
          </TabsTrigger>
        </TabsList>

        <TabsContent value="obras" className="mt-8 flex flex-col gap-8">
          <ListaObras />
        </TabsContent>
        <TabsContent value="armazens" className="mt-8 flex flex-col gap-8">
          <ListaArmazens />
        </TabsContent>
      </Tabs>

      <PainelLateral parametro="id" titulo={aba === "armazens" ? "Armazém" : "Obra"} largura="lg">
        {(id) => (aba === "armazens" ? <FichaArmazem id={id} /> : <DetalheObra id={id} />)}
      </PainelLateral>
      <PainelLateral
        parametro="comparar"
        modo="modal"
        titulo="Comparar obras"
        descricao="Os dados que diferem entre as obras ficam destacados; dado ausente aparece como não identificado."
        largura="min(100vw, 72rem)"
      >
        {(ids) => <Comparacao valor={ids} />}
      </PainelLateral>
    </>
  );
}
