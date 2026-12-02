"use client";

import { FileText, Paperclip, Upload } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type DragEvent } from "react";
import { BotaoOneDrive } from "@/components/historico/BotaoOneDrive";
import { Alerta, botao, card } from "@/components/ui";
import { consultarAcervo } from "@/lib/api";
import { formatarData, formatarNumero } from "@/lib/formato";
import { enviarArquivo, type Arquivo, type Entidade } from "@/lib/historico";

const ROTULO_ETAPA = { preparando: "Preparando", enviando: "Enviando", confirmando: "Confirmando" } as const;

function tamanho(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${formatarNumero(bytes / 1024, 0)} KB`;
  return `${formatarNumero(bytes / (1024 * 1024), 1)} MB`;
}

/**
 * Arquivos de qualquer tipo vinculados a uma entidade (PDF, planilha, DWG, imagem...).
 * O envio vai direto ao armazenamento por URL assinada; abrir também usa URL temporária.
 */
export function Arquivos({
  empresa,
  entidade,
  entidadeId,
  titulo = "Arquivos",
}: {
  empresa: string;
  entidade: Entidade;
  entidadeId: string;
  titulo?: string;
}) {
  const idTitulo = useId();
  const idEntrada = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [lista, setLista] = useState<Arquivo[] | null>(null);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [erros, setErros] = useState<string[]>([]);
  const [arrastando, setArrastando] = useState(false);
  const [versao, setVersao] = useState(0);

  const caminho = `/arquivos?${new URLSearchParams({ entidade, entidade_id: entidadeId })}`;
  useEffect(() => {
    const abortar = new AbortController();
    consultarAcervo<Arquivo[]>(empresa, caminho, abortar.signal)
      .then((dados) => {
        if (!abortar.signal.aborted) {
          setLista(dados);
          setErroLista(null);
        }
      })
      .catch((e: unknown) => {
        if (!abortar.signal.aborted) setErroLista(e instanceof Error ? e.message : "Não foi possível listar os arquivos.");
      });
    return () => abortar.abort();
  }, [empresa, caminho, versao]);

  const enviar = useCallback(
    async (arquivos: File[]) => {
      if (!arquivos.length || enviando) return;
      const falhas: string[] = [];
      for (const [i, arquivo] of arquivos.entries()) {
        const prefixo = arquivos.length > 1 ? `${i + 1}/${arquivos.length}, ` : "";
        try {
          await enviarArquivo(empresa, entidade, entidadeId, arquivo, (etapa) =>
            setEnviando(`${prefixo}${ROTULO_ETAPA[etapa]} ${arquivo.name}…`),
          );
        } catch (e) {
          falhas.push(e instanceof Error ? e.message : `${arquivo.name}: não foi possível enviar.`);
        }
      }
      setEnviando(null);
      setErros(falhas);
      setVersao((v) => v + 1);
    },
    [empresa, entidade, entidadeId, enviando],
  );

  async function abrir(arquivo: Arquivo) {
    try {
      const { url } = await consultarAcervo<{ url: string }>(empresa, `/arquivos/${arquivo.id}/url`);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setErros([e instanceof Error ? `${arquivo.nome_arquivo}: ${e.message}` : "Não foi possível abrir o arquivo."]);
    }
  }

  function soltar(evento: DragEvent) {
    evento.preventDefault();
    setArrastando(false);
    void enviar(Array.from(evento.dataTransfer.files));
  }

  return (
    <section aria-labelledby={idTitulo} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={idTitulo} className="text-lg font-semibold">
          {titulo}
          {lista ? <span className="ml-2 text-sm font-normal text-muted">{lista.length}</span> : null}
        </h2>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={soltar}
        className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors ${arrastando ? "border-primary bg-primary-soft" : "border-border-input"}`}
      >
        <Upload aria-hidden="true" className="size-6 text-muted" />
        <p className="text-sm">
          Arraste arquivos aqui ou{" "}
          <label htmlFor={idEntrada} className="cursor-pointer font-medium text-primary underline-offset-2 hover:underline">
            escolha no computador
          </label>
        </p>
        <p className="text-xs text-muted">PDF, planilhas, DWG, IFC, imagens e outros. Até 500 MB por arquivo.</p>
        <BotaoOneDrive multiplo desativado={Boolean(enviando)} aoEscolher={(arquivos) => void enviar(arquivos)} aoErrar={setErros} />
        <input
          ref={entrada}
          id={idEntrada}
          type="file"
          multiple
          className="sr-only"
          disabled={Boolean(enviando)}
          onChange={(e) => {
            void enviar(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        {enviando ? (
          <p role="status" className="text-sm font-medium">
            {enviando}
          </p>
        ) : null}
      </div>

      {erros.length ? (
        <Alerta tom="danger" titulo="Alguns arquivos não foram enviados">
          <ul className="list-disc pl-5">
            {erros.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Alerta>
      ) : null}

      {erroLista ? (
        <Alerta tom="danger" titulo="Arquivos indisponíveis">
          {erroLista}
        </Alerta>
      ) : !lista ? (
        <p role="status" className="text-muted">
          Carregando arquivos…
        </p>
      ) : lista.length === 0 ? (
        <p className="text-sm text-muted">Nenhum arquivo vinculado ainda.</p>
      ) : (
        <ul className={`${card} divide-y divide-border`}>
          {lista.map((a) => {
            const disponivel = a.status === "concluido";
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                {a.extensao === "pdf" ? (
                  <FileText aria-hidden="true" className="size-4 shrink-0 text-muted" />
                ) : (
                  <Paperclip aria-hidden="true" className="size-4 shrink-0 text-muted" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{a.nome_arquivo}</span>
                  <span className="block text-xs text-muted">
                    {[a.extensao?.toUpperCase(), tamanho(a.tamanho_bytes), a.disciplina, formatarData(a.criado_em)]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </span>
                {disponivel ? (
                  <button type="button" onClick={() => void abrir(a)} className={botao.pequeno}>
                    Abrir
                  </button>
                ) : (
                  <span className="text-xs text-muted" title="Catalogado sem cópia no armazenamento ou envio não concluído.">
                    sem cópia para abrir
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
