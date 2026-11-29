import Link from "next/link";
import { Logo } from "@/components/Logo";
import { botao, card } from "@/components/ui";

const ERROS = {
  401: {
    titulo: "Entre para continuar",
    descricao: "Sua sessão expirou ou esta página precisa de uma conta do TRAÇO.",
  },
  404: {
    titulo: "Página não encontrada",
    descricao: "O endereço pode ter mudado. Volte ao início para continuar navegando.",
  },
  500: {
    titulo: "Algo deu errado",
    descricao: "O TRAÇO não conseguiu carregar esta página. Tente novamente em instantes.",
  },
};

export function PaginaDeErro({ codigo, aoTentarNovamente }: {
  codigo: keyof typeof ERROS;
  aoTentarNovamente?: () => void;
}) {
  const { titulo, descricao } = ERROS[codigo];
  return (
    <>
      <title>{`${titulo} | TRAÇO`}</title>
      <main className="flex min-h-dvh flex-1 items-center justify-center px-4 py-10">
        <div className={`${card} w-full max-w-md p-6 sm:p-8`}>
          <Logo />
          <p className="mt-6 text-sm font-semibold tabular-nums text-primary">Erro {codigo}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{titulo}</h1>
          <p className="mt-3 leading-relaxed text-muted">{descricao}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            {codigo === 401 ? <Link href="/login" className={botao.primario}>Entrar</Link> : null}
            {aoTentarNovamente ? (
              <button type="button" onClick={aoTentarNovamente} className={botao.primario}>Tentar novamente</button>
            ) : null}
            <Link href="/" className={codigo === 404 ? botao.primario : botao.secundario}>Ir para o início</Link>
          </div>
        </div>
      </main>
    </>
  );
}
