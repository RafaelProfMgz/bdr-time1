"use client";

import { FileSpreadsheet, UploadCloud } from "lucide-react";
import { useId, useState, type DragEvent } from "react";
import { BotaoOneDrive } from "@/components/historico/BotaoOneDrive";

type Props = {
  rotulo: string;
  aceitos: string;
  arquivo: File | null;
  /** Texto de progresso enquanto a planilha é lida; mostra a barra e bloqueia novos envios. */
  ocupado?: string | null;
  aoEscolher: (arquivo: File) => void;
  /** Recusas e falhas do OneDrive; sem ele, a zona mostra a mensagem. */
  aoErrar?: (mensagens: string[]) => void;
};

function tamanho(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MiB` : `${Math.max(1, Math.round(bytes / 1024))} KiB`;
}

/** Campo de arquivo com arrastar e soltar. O input continua sendo o controle acessível. */
export function ZonaDeArquivo({ rotulo, aceitos, arquivo, ocupado = null, aoEscolher, aoErrar }: Props) {
  const id = useId();
  const [sobre, definirSobre] = useState(false);
  const [errosOneDrive, setErrosOneDrive] = useState<string[]>([]);

  function soltar(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    definirSobre(false);
    const solto = e.dataTransfer.files?.[0];
    if (solto && !ocupado) aoEscolher(solto);
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          definirSobre(true);
        }}
        onDragLeave={() => definirSobre(false)}
        onDrop={soltar}
        className={`relative flex min-h-32 flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors duration-150 ease-out has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ring ${
          sobre ? "border-primary bg-primary-soft" : "border-border-input bg-surface-muted/50 hover:bg-surface-muted"
        }`}
      >
        <input
          id={id}
          aria-label={rotulo}
          type="file"
          accept={aceitos}
          disabled={Boolean(ocupado)}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
          onChange={(e) => {
            const escolhido = e.target.files?.[0];
            if (escolhido) aoEscolher(escolhido);
            e.target.value = "";
          }}
        />
        <label htmlFor={id} className="pointer-events-none flex flex-col items-center gap-1">
          {arquivo ? <FileSpreadsheet aria-hidden="true" className="size-7 text-primary-text" /> : <UploadCloud aria-hidden="true" className="size-7 text-primary-text" />}
          <span className="font-medium">{rotulo}</span>
          <span className="text-sm text-muted">
            {arquivo ? (
              <>
                <span className="font-mono text-xs">{arquivo.name}</span> · {tamanho(arquivo.size)}. Arraste outro arquivo para trocar.
              </>
            ) : (
              "Arraste o arquivo para cá ou clique para escolher."
            )}
          </span>
        </label>
        {ocupado ? (
          <div className="pointer-events-none flex w-full max-w-xs flex-col gap-1">
            <div role="progressbar" aria-label={ocupado} className="h-1.5 overflow-hidden rounded-full bg-border">
              <div className="h-full w-2/3 rounded-full bg-primary motion-safe:animate-pulse" />
            </div>
            <p role="status" className="text-sm text-muted">{ocupado}</p>
          </div>
        ) : null}
      </div>
      <BotaoOneDrive
        multiplo={false}
        aceitos={aceitos}
        desativado={Boolean(ocupado)}
        aoEscolher={([escolhido]) => {
          if (escolhido) aoEscolher(escolhido);
        }}
        aoErrar={aoErrar ?? setErrosOneDrive}
      />
      {!aoErrar && errosOneDrive.length ? (
        <p role="alert" className="text-sm text-danger">
          {errosOneDrive.join(" ")}
        </p>
      ) : null}
    </div>
  );
}
