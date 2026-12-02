"use client";

import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import "@/app/acesso.css";
import { botao } from "@/components/ui";

/**
 * QR code que leva a /instalar no endereço atual (local, preview ou produção). Gerado no próprio
 * navegador com a biblioteca `qrcode`: nenhum serviço externo recebe o endereço. O SVG pode ser
 * baixado para colocar no slide da apresentação.
 */
export function QrInstalar({ tamanho = 200 }: { tamanho?: number }) {
  const [qr, setQr] = useState<{ endereco: string; svg: string } | null>(null);

  useEffect(() => {
    let ativo = true;
    const endereco = `${window.location.origin}/instalar`;
    import("qrcode")
      .then(({ toString }) => toString(endereco, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#161512", light: "#ffffff" } }))
      .then((svg) => {
        if (ativo) setQr({ endereco, svg });
      })
      .catch(() => {
        if (ativo) setQr(null);
      });
    return () => {
      ativo = false;
    };
  }, []);

  if (!qr) {
    return <div aria-hidden="true" className="rounded-md bg-surface-muted" style={{ width: tamanho, height: tamanho }} />;
  }

  return (
    <figure className="flex flex-col items-center gap-3">
      {/* O QR fica sempre em preto sobre branco, também no tema escuro, para a câmera ler. */}
      <div
        role="img"
        aria-label={`QR code para ${qr.endereco}`}
        className="relative overflow-hidden rounded-md border border-border bg-white"
        style={{ width: tamanho, height: tamanho }}
      >
        <div className="size-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: qr.svg }} />
        <span aria-hidden="true" className="qr-varre" />
      </div>
      <figcaption className="font-mono text-xs break-all text-muted">{qr.endereco.replace(/^https?:\/\//, "")}</figcaption>
      <a
        href={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.svg)}`}
        download="traco-instalar-qr.svg"
        className={botao.pequeno}
      >
        <Download aria-hidden="true" className="size-4" />
        Baixar QR (SVG)
      </a>
    </figure>
  );
}
