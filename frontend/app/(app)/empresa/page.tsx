"use client";

import { UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Alerta, botao, campo, card, NaoIdentificado } from "@/components/ui";
import { useConsultaAcervo } from "@/lib/acervo";
import { ApiErro, chamarApi, consultarAcervo } from "@/lib/api";
import { empresaAtiva, useSessao } from "@/lib/armazenamento";
import { formatarCnpj, GRUPOS_DA_EMPRESA, type EmpresaDetalhe, type MembroDaEmpresa } from "@/lib/empresa";
import { formatarNumero } from "@/lib/formato";

export default function Empresa() {
  const empresa = empresaAtiva(useSessao());
  const consulta = useConsultaAcervo<EmpresaDetalhe>(empresa?.id, "/empresas/ativa");
  const dados = consulta && "dados" in consulta ? consulta.dados : null;

  return (
    <>
      <title>Empresa | TRAÇO</title>
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Empresa</h1>
        {empresa ? <p className="mt-1 text-muted wrap-anywhere">{empresa.nome}</p> : null}
      </header>

      {!empresa ? (
        <p className="text-muted">Selecione uma empresa na sua conta.</p>
      ) : !consulta ? (
        <p role="status" className="text-muted">Carregando dados da empresa…</p>
      ) : "erro" in consulta ? (
        <Alerta tom="danger" titulo="Dados da empresa indisponíveis">{consulta.erro}</Alerta>
      ) : dados ? (
        <>
          <section aria-label="Dados cadastrais" className={`${card} p-4 sm:p-5`}>
            <dl className="grid gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-muted">Plano contratado</dt>
                <dd className="mt-1 text-lg font-semibold">{dados.plano}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">CNPJ</dt>
                <dd className="mt-1 font-medium tabular-nums">{dados.cnpj ? formatarCnpj(dados.cnpj) : <NaoIdentificado />}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Seu perfil</dt>
                <dd className="mt-1 font-medium">{GRUPOS_DA_EMPRESA[dados.grupo] ?? dados.grupo}</dd>
              </div>
            </dl>
          </section>

          {dados.pode_gerenciar_membros ? (
            <Equipe key={dados.id} empresaId={dados.id} limite={dados.max_usuarios} />
          ) : (
            <p className="text-sm text-muted">O administrador da empresa gerencia os acessos da equipe.</p>
          )}
        </>
      ) : null}
    </>
  );
}

function Equipe({ empresaId, limite }: { empresaId: string; limite: number | null }) {
  const consulta = useConsultaAcervo<MembroDaEmpresa[]>(empresaId, "/membros");
  const [atualizados, setAtualizados] = useState<MembroDaEmpresa[] | null>(null);
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [grupo, setGrupo] = useState("comercial");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  if (!consulta) return <p role="status" className="text-muted">Carregando equipe…</p>;
  if ("erro" in consulta) return <Alerta tom="danger" titulo="Equipe indisponível">{consulta.erro}</Alerta>;

  const membros = atualizados ?? consulta.dados;
  const ativos = membros.filter((membro) => membro.ativo).length;
  const vagas = limite === null ? null : Math.max(0, limite - ativos);

  async function adicionar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enviando || vagas === 0) return;
    setEnviando(true);
    setAviso(null);
    setErro(null);
    try {
      const membro = await chamarApi<MembroDaEmpresa>(empresaId, "/membros", "POST", {
        email: email.trim(),
        nome: nome.trim() || null,
        grupo,
      });
      setAtualizados([...membros.filter((m) => m.id !== membro.id), membro].sort(
        (a, b) => a.email.localeCompare(b.email, "pt-BR"),
      ));
      setNome("");
      setEmail("");
      setGrupo("comercial");
      setAviso(`${membro.email} agora faz parte da empresa.`);
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível adicionar o usuário.");
      if (error instanceof ApiErro && error.status === 409) {
        await consultarAcervo<MembroDaEmpresa[]>(empresaId, "/membros").then(setAtualizados, () => undefined);
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <section aria-labelledby="titulo-equipe" className={`${card} min-w-0`}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4 sm:p-5">
          <div>
            <h2 id="titulo-equipe" className="text-xl font-semibold">Equipe</h2>
            <p className="mt-1 text-muted">
              {limite === null
                ? `${formatarNumero(ativos, 0)} ${ativos === 1 ? "usuário ativo" : "usuários ativos"} · Plano sem limite de usuários`
                : `${formatarNumero(ativos, 0)} de ${formatarNumero(limite, 0)} vagas em uso`}
            </p>
          </div>
          {vagas !== null ? (
            <p className="rounded-full bg-surface-muted px-3 py-1 text-xs font-medium tabular-nums">
              {vagas === 0 ? "Sem vagas disponíveis" : `${formatarNumero(vagas, 0)} ${vagas === 1 ? "vaga disponível" : "vagas disponíveis"}`}
            </p>
          ) : null}
        </div>
        {membros.length ? (
          <ul className="divide-y divide-border">
            {membros.map((membro) => (
              <li key={membro.id} className="grid gap-2 px-4 py-3 sm:px-5 lg:grid-cols-[minmax(0,1fr)_9rem_4rem] lg:items-center">
                <div className="min-w-0 wrap-anywhere">
                  <p className="font-medium">{membro.nome ?? membro.email}</p>
                  {membro.nome ? <p className="text-xs text-muted">{membro.email}</p> : null}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs lg:contents">
                  <span className="text-muted">{GRUPOS_DA_EMPRESA[membro.grupo] ?? membro.grupo}</span>
                  <span className={membro.ativo ? "text-success" : "text-muted"}>{membro.ativo ? "Ativo" : "Inativo"}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-4 text-muted">Nenhum usuário cadastrado nesta empresa.</p>
        )}
      </section>

      <section aria-labelledby="titulo-adicionar-usuario" className={`${card} min-w-0 p-4 sm:p-5`}>
        <h2 id="titulo-adicionar-usuario" className="flex items-center gap-2 text-xl font-semibold">
          <UserPlus aria-hidden="true" className="size-5 text-muted" />
          Adicionar usuário
        </h2>
        {aviso ? <p role="status" className="mt-3 text-sm wrap-anywhere text-success">{aviso}</p> : null}
        {erro ? <div className="mt-3"><Alerta tom="danger" titulo="Usuário não adicionado">{erro}</Alerta></div> : null}
        {vagas === 0 ? (
          <p className="mt-3 text-muted">A empresa atingiu o limite de usuários ativos do plano contratado.</p>
        ) : (
          <form onSubmit={adicionar} className="mt-4">
            <fieldset disabled={enviando} className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label htmlFor="membro-email" className="font-medium">E-mail</label>
                <input id="membro-email" type="email" autoComplete="off" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} className={`${campo} h-10 min-w-0`} />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="membro-nome" className="font-medium">Nome (opcional)</label>
                <input id="membro-nome" type="text" autoComplete="off" maxLength={200} value={nome} onChange={(e) => setNome(e.target.value)} className={`${campo} h-10 min-w-0`} />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="membro-grupo" className="font-medium">Perfil de acesso</label>
                <select id="membro-grupo" value={grupo} onChange={(e) => setGrupo(e.target.value)} className={`${campo} h-10 min-w-0`}>
                  {Object.entries(GRUPOS_DA_EMPRESA).map(([codigo, rotulo]) => <option key={codigo} value={codigo}>{rotulo}</option>)}
                </select>
              </div>
              <p className="text-xs text-muted">
                No primeiro acesso, a pessoa pode usar “Definir ou recuperar senha” na tela de login.
              </p>
              <button type="submit" className={`${botao.primario} self-start`}>
                {enviando ? "Adicionando…" : "Adicionar usuário"}
              </button>
            </fieldset>
          </form>
        )}
      </section>
    </div>
  );
}
