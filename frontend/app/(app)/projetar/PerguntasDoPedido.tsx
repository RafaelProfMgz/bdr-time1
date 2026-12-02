"use client";

import { useState, type FormEvent } from "react";
import { botao, campo } from "@/components/ui";

const PERGUNTAS: Record<string, string> = {
  Tipologia: "Que tipo de obra é?",
  "Área construída": "Qual a área construída, em m²?",
  Comprimento: "Qual o comprimento, em m?",
  Largura: "Qual a largura, em m?",
  Altura: "Qual a altura, em m?",
  Capacidade: "Qual a capacidade, em toneladas?",
  Cidade: "Em qual cidade fica a obra?",
  UF: "Em qual estado (UF)?",
  "Tipo de fundação": "Qual o tipo de fundação?",
};

/** Cada dado que faltou no pedido vira uma pergunta com campo; as respostas voltam ao pedido e a busca roda de novo. */
export function PerguntasDoPedido({
  lacunas,
  pedido,
  desabilitado,
  aoResponder,
}: {
  lacunas: string[];
  pedido: string;
  desabilitado: boolean;
  aoResponder: (pedidoCompleto: string) => void;
}) {
  const [respostas, setRespostas] = useState<Record<string, string>>({});
  const preenchidas = lacunas.filter((l) => respostas[l]?.trim());

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!preenchidas.length || desabilitado) return;
    aoResponder([pedido, ...preenchidas.map((l) => `${l}: ${respostas[l].trim()}`)].filter(Boolean).join("\n"));
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-base font-semibold">O que perguntar ao cliente</h2>
      {lacunas.map((lacuna, i) => {
        const id = `lacuna-${i}`;
        return (
          <div key={lacuna} className="flex flex-col gap-1">
            <label htmlFor={id} className="text-sm font-medium">
              {PERGUNTAS[lacuna] ?? `Qual é o dado "${lacuna}"?`}
            </label>
            <input
              id={id}
              value={respostas[lacuna] ?? ""}
              onChange={(e) => setRespostas((r) => ({ ...r, [lacuna]: e.target.value }))}
              className={`${campo} h-11 w-full`}
              autoComplete="off"
            />
          </div>
        );
      })}
      <button type="submit" disabled={!preenchidas.length || desabilitado} className={`${botao.secundario} self-start`}>
        Procurar de novo com {preenchidas.length > 1 ? "essas respostas" : "essa resposta"}
      </button>
    </form>
  );
}
