"use client";

import { Alerta, botao } from "@/components/ui";

export function ErroComRetentativa({
  titulo,
  mensagem,
  aoTentarNovamente,
  tentando = false,
}: {
  titulo: string;
  mensagem: string;
  aoTentarNovamente: () => void;
  tentando?: boolean;
}) {
  return (
    <Alerta tom="danger" titulo={titulo}>
      <div className="flex flex-col items-start gap-3">
        <p>{mensagem}</p>
        <button
          type="button"
          className={botao.secundario}
          disabled={tentando}
          onClick={aoTentarNovamente}
        >
          {tentando ? "Tentando de novo…" : "Tentar de novo"}
        </button>
      </div>
    </Alerta>
  );
}
