"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useSessao } from "@/components/AuthProvider";
import { Logo } from "@/components/Logo";
import { ApiError, buscarUsuarioAtual, type UsuarioAtual } from "@/lib/api";

type Estado =
  | { tipo: "carregando" }
  | { tipo: "erro"; mensagem: string }
  | { tipo: "pronto"; dados: UsuarioAtual };

export default function Inicio() {
  const router = useRouter();
  const { usuario, sair } = useSessao();
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });

  const carregar = useCallback(async () => {
    setEstado({ tipo: "carregando" });
    try {
      setEstado({ tipo: "pronto", dados: await buscarUsuarioAtual() });
    } catch (erro) {
      if (erro instanceof ApiError && erro.status === 401) {
        await sair(); // token recusado pela API: volta ao login
        return;
      }
      setEstado({
        tipo: "erro",
        mensagem:
          erro instanceof ApiError
            ? `A API recusou o acesso (${erro.status}: ${erro.message}).`
            : "Não foi possível falar com a API. Verifique se ela está no ar.",
      });
    }
  }, [sair]);

  useEffect(() => {
    if (usuario === null) router.replace("/login");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial após a sessão
    else if (usuario) void carregar();
  }, [usuario, router, carregar]);

  if (!usuario || estado.tipo === "carregando") {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p role="status" className="text-muted">
          Carregando…
        </p>
      </main>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4">
          <Logo />
          <div className="flex items-center gap-3">
            <span className="hidden text-muted sm:inline">{usuario.email}</span>
            <button
              type="button"
              onClick={() => void sair()}
              className="h-8 rounded-md border border-border-input px-3 font-medium hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Sair
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-8">
        {estado.tipo === "erro" ? (
          <div role="alert" className="max-w-2xl rounded-md border-l-4 border-danger bg-surface p-4">
            <p className="font-semibold text-danger">Não foi possível carregar seu acesso</p>
            <p className="mt-1">{estado.mensagem}</p>
            <button
              type="button"
              onClick={() => void carregar()}
              className="mt-3 h-8 rounded-md bg-primary px-3 font-medium text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Tentar de novo
            </button>
          </div>
        ) : (
          <>
            <h1 className="text-3xl font-semibold tracking-tight">
              Olá{estado.dados.nome ? `, ${estado.dados.nome}` : ""}
            </h1>
            {estado.dados.empresas.length === 0 ? (
              <div className="max-w-2xl rounded-lg border border-border bg-surface p-4 shadow-xs">
                <p className="text-base font-semibold">Você ainda não participa de nenhuma empresa</p>
                <p className="mt-1 text-muted">
                  Peça ao administrador da sua empresa para adicionar seu e-mail. A criação de
                  empresa pelo próprio usuário chega na próxima etapa.
                </p>
              </div>
            ) : (
              <section className="flex flex-col gap-4">
                <h2 className="text-xl font-semibold">Suas empresas</h2>
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {estado.dados.empresas.map((e) => (
                    <li key={e.id} className="rounded-lg border border-border bg-surface p-4 shadow-xs">
                      <p className="text-base font-semibold">{e.nome}</p>
                      <p className="mt-1 text-xs text-muted">Grupo: {e.grupo}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
