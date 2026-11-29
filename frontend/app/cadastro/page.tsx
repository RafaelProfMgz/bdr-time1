"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { botao, campo, card } from "@/components/ui";
import {
  autenticarComProvedor,
  cadastrarComSenha,
  criarEmpresa,
  guardarCadastroPendente,
  lerCadastroPendente,
  limparCadastroPendente,
  type CadastroPendente,
  type Perfil,
  type Provedor,
} from "@/lib/api";
import { entrar, sair, useSessao } from "@/lib/armazenamento";
import { TERMOS_VERSAO } from "@/lib/termos";

// Criação de conta em etapas. O Firebase cria o usuário; a API cria a empresa (com endereço e
// aceite dos termos) e torna quem criou administrador.

const ETAPAS = ["Empresa", "Usuário", "Endereço", "Termos"] as const;
type Etapa = 0 | 1 | 2 | 3;

const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const ROTULO_VIA: Record<Provedor, string> = { google: "Google", microsoft: "Microsoft" };

type Dados = {
  empresa: string;
  cnpj: string;
  nome: string;
  email: string;
  senha: string;
  confirmacao: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  aceite: boolean;
};
type Campo = keyof Dados;
type Erros = Partial<Record<Campo, string>>;

const VAZIO: Dados = {
  empresa: "", cnpj: "", nome: "", email: "", senha: "", confirmacao: "",
  cep: "", logradouro: "", numero: "", complemento: "", bairro: "", cidade: "", uf: "", aceite: false,
};

const soDigitos = (t: string) => t.replace(/\D/g, "");

function mascararCnpj(t: string) {
  return soDigitos(t).slice(0, 14)
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

function mascararCep(t: string) {
  return soDigitos(t).slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2");
}

/** Dígitos verificadores do CNPJ. */
function cnpjValido(cnpj: string) {
  if (!/^\d{14}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  const dv = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const resto = [...base].reduce((t, c, i) => t + Number(c) * pesos[i], 0) % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const d1 = dv(cnpj.slice(0, 12));
  return cnpj.endsWith(`${d1}${dv(cnpj.slice(0, 12) + d1)}`);
}

function validarEtapa(etapa: Etapa, d: Dados, completar: boolean): Erros {
  const e: Erros = {};
  if (etapa === 0) {
    if (d.empresa.trim().length < 2) e.empresa = "Informe o nome da empresa.";
    if (soDigitos(d.cnpj) && !cnpjValido(soDigitos(d.cnpj))) e.cnpj = "CNPJ inválido. Confira os 14 dígitos ou deixe em branco.";
  }
  if (etapa === 1 && !completar) {
    if (d.nome.trim().length < 2) e.nome = "Informe o seu nome.";
    if (!/^\S+@\S+\.\S+$/.test(d.email.trim())) e.email = "Informe um e-mail válido.";
    if (d.senha.length < 8 || !/[A-Za-z]/.test(d.senha) || !/\d/.test(d.senha)) e.senha = "Use pelo menos 8 caracteres, com letras e números.";
    if (d.confirmacao !== d.senha) e.confirmacao = "As senhas não conferem.";
  }
  if (etapa === 2) {
    if (soDigitos(d.cep).length !== 8) e.cep = "Informe o CEP com 8 dígitos.";
    if (d.logradouro.trim().length < 2) e.logradouro = "Informe a rua ou avenida.";
    if (!d.numero.trim()) e.numero = "Informe o número (ou S/N).";
    if (d.bairro.trim().length < 2) e.bairro = "Informe o bairro.";
    if (d.cidade.trim().length < 2) e.cidade = "Informe a cidade.";
    if (!UFS.includes(d.uf)) e.uf = "Selecione a UF.";
  }
  if (etapa === 3 && !d.aceite) e.aceite = "Para criar a conta, aceite os Termos de Uso.";
  return e;
}

export default function Cadastro() {
  const router = useRouter();
  const sessao = useSessao();
  const tituloEtapa = useRef<HTMLHeadingElement>(null);
  const [pendente, setPendente] = useState<CadastroPendente | null | undefined>(undefined);
  const [etapa, setEtapa] = useState<Etapa>(0);
  const [dados, setDados] = useState<Dados>(VAZIO);
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const primeiraRenderizacao = useRef(true);

  // Lê a sessão do cadastro após a navegação no cliente.
  useEffect(() => {
    const salvo = lerCadastroPendente();
    queueMicrotask(() => setPendente(salvo));
  }, []);

  useEffect(() => {
    if (sessao?.empresas.length) router.replace("/dashboard");
  }, [sessao, router]);

  // Ao trocar de etapa, o foco vai para o título dela (leitor de tela anuncia a etapa).
  useEffect(() => {
    if (primeiraRenderizacao.current) {
      primeiraRenderizacao.current = false;
      return;
    }
    tituloEtapa.current?.focus();
  }, [etapa]);

  const completar = Boolean(pendente);
  const mudar = <K extends Campo>(campo: K, valor: Dados[K]) => {
    setDados((d) => ({ ...d, [campo]: valor }));
    setErros((e) => ({ ...e, [campo]: undefined }));
  };

  function conferir(alvo: Etapa): boolean {
    const encontrados = validarEtapa(alvo, dados, completar);
    setErros(encontrados);
    const primeiro = Object.keys(encontrados)[0];
    if (primeiro) {
      queueMicrotask(() => document.getElementById(`campo-${primeiro}`)?.focus());
      return false;
    }
    return true;
  }

  function avancar(evento: FormEvent) {
    evento.preventDefault();
    setErroGeral(null);
    if (!conferir(etapa)) return;
    if (etapa < 3) setEtapa((etapa + 1) as Etapa);
    else void criarConta();
  }

  function voltar() {
    setErros({});
    setErroGeral(null);
    if (etapa > 0) setEtapa((etapa - 1) as Etapa);
  }

  async function criarConta() {
    if (enviando) return;
    // Confere tudo de novo: o usuário pode ter voltado e mudado algo.
    for (const e of [0, 1, 2, 3] as Etapa[]) {
      const encontrados = validarEtapa(e, dados, completar);
      if (Object.keys(encontrados).length) {
        setEtapa(e);
        setErros(encontrados);
        return;
      }
    }
    setEnviando(true);
    setErroGeral(null);
    try {
      let perfil: { nome: string; email: string };
      if (pendente) {
        perfil = { nome: pendente.nome ?? pendente.email, email: pendente.email };
      } else {
        const criado = await cadastrarComSenha(dados.nome.trim(), dados.email.trim(), dados.senha);
        perfil = { nome: criado.usuario.nome ?? dados.nome.trim(), email: criado.usuario.email };
        // Se a empresa falhar a seguir, a conta já existe: o próximo envio só cria a empresa.
        const salvo = { nome: perfil.nome, email: perfil.email, via: "senha" as const };
        guardarCadastroPendente(salvo);
        setPendente(salvo);
      }
      const nova = await criarEmpresa({
        nome: dados.empresa.trim(),
        cnpj: soDigitos(dados.cnpj) || undefined,
        endereco: {
          cep: soDigitos(dados.cep),
          logradouro: dados.logradouro.trim(),
          numero: dados.numero.trim(),
          complemento: dados.complemento.trim() || null,
          bairro: dados.bairro.trim(),
          cidade: dados.cidade.trim(),
          uf: dados.uf,
        },
        termos_versao: TERMOS_VERSAO,
      });
      limparCadastroPendente();
      entrar({ nome: perfil.nome, email: perfil.email, empresas: [nova], empresaId: nova.id });
      router.replace("/dashboard");
    } catch (e) {
      setErroGeral(e instanceof Error ? e.message : "Não foi possível criar a conta.");
    } finally {
      setEnviando(false);
    }
  }

  async function comProvedor(provedor: Provedor) {
    if (enviando) return;
    setErroGeral(null);
    setEnviando(true);
    try {
      const perfil: Perfil = await autenticarComProvedor(provedor);
      if (perfil.empresas.length) {
        entrar({ nome: perfil.usuario.nome ?? perfil.usuario.email, email: perfil.usuario.email, empresas: perfil.empresas });
        router.replace("/dashboard");
        return;
      }
      const salvo = { nome: perfil.usuario.nome, email: perfil.usuario.email, via: provedor } as const;
      guardarCadastroPendente(salvo);
      setPendente(salvo);
      setErros({});
    } catch (e) {
      setErroGeral(e instanceof Error ? e.message : "Não foi possível entrar.");
    } finally {
      setEnviando(false);
    }
  }

  function usarOutraConta() {
    limparCadastroPendente();
    sair();
    setPendente(null);
    setEtapa(1);
  }

  if (pendente === undefined) {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <p role="status" className="text-muted">Carregando…</p>
      </main>
    );
  }

  return (
    <>
      <title>{`${ETAPAS[etapa]} · ${completar ? "Complete o cadastro" : "Criar conta"} | Traço`}</title>
      <main className="flex flex-1 items-start justify-center p-4 py-10 sm:items-center">
        <div className={`${card} w-full max-w-lg p-6 sm:p-8`}>
          <Link href="/" aria-label="Traço, ir para a página inicial">
            <Logo />
          </Link>
          <h1 className="mt-6 text-xl font-semibold">{completar ? "Complete o cadastro" : "Criar conta"}</h1>
          <p className="mt-1 text-muted">
            {completar && pendente ? (
              <>
                Você entrou {pendente.via === "senha" ? "com e-mail e senha" : `com ${ROTULO_VIA[pendente.via]}`} como{" "}
                <strong className="font-medium text-foreground">{pendente.email}</strong>. Falta cadastrar a empresa.
              </>
            ) : (
              "Cadastre a empresa e o usuário administrador. Depois você convida o restante da equipe."
            )}
          </p>

          <Progresso atual={etapa} />

          <form onSubmit={avancar} noValidate className="mt-6 flex flex-col gap-5">
            <h2 ref={tituloEtapa} tabIndex={-1} className="text-base font-semibold outline-none">
              <span className="sr-only">Etapa {etapa + 1} de {ETAPAS.length}: </span>
              {["Dados da empresa", "Usuário administrador", "Endereço da sede", "Revisão e termos de uso"][etapa]}
            </h2>

            {etapa === 0 ? (
              <>
                <Entrada id="empresa" rotulo="Nome da empresa" erro={erros.empresa}>
                  {(p) => <input {...p} type="text" autoComplete="organization" maxLength={200} value={dados.empresa} onChange={(e) => mudar("empresa", e.target.value)} />}
                </Entrada>
                <Entrada id="cnpj" rotulo="CNPJ" opcional erro={erros.cnpj}>
                  {(p) => <input {...p} type="text" inputMode="numeric" autoComplete="off" placeholder="00.000.000/0000-00" value={dados.cnpj} onChange={(e) => mudar("cnpj", mascararCnpj(e.target.value))} />}
                </Entrada>
              </>
            ) : null}

            {etapa === 1 ? (
              completar && pendente ? (
                <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface-muted p-4">
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                    <dt className="text-muted">Nome</dt>
                    <dd>{pendente.nome ?? <span className="text-muted">não informado pela conta</span>}</dd>
                    <dt className="text-muted">E-mail</dt>
                    <dd className="break-all">{pendente.email}</dd>
                    <dt className="text-muted">Acesso</dt>
                    <dd>{pendente.via === "senha" ? "E-mail e senha" : ROTULO_VIA[pendente.via]}</dd>
                  </dl>
                  <button type="button" onClick={usarOutraConta} className={`${botao.fantasma} self-start`}>Usar outra conta</button>
                </div>
              ) : (
                <>
                  <Entrada id="nome" rotulo="Seu nome" erro={erros.nome}>
                    {(p) => <input {...p} type="text" autoComplete="name" maxLength={200} value={dados.nome} onChange={(e) => mudar("nome", e.target.value)} />}
                  </Entrada>
                  <Entrada id="email" rotulo="E-mail" erro={erros.email}>
                    {(p) => <input {...p} type="email" autoComplete="email" value={dados.email} onChange={(e) => mudar("email", e.target.value)} />}
                  </Entrada>
                  <Entrada id="senha" rotulo="Senha" erro={erros.senha} dica="Pelo menos 8 caracteres, com letras e números.">
                    {(p) => <input {...p} type="password" autoComplete="new-password" value={dados.senha} onChange={(e) => mudar("senha", e.target.value)} />}
                  </Entrada>
                  <Entrada id="confirmacao" rotulo="Confirme a senha" erro={erros.confirmacao}>
                    {(p) => <input {...p} type="password" autoComplete="new-password" value={dados.confirmacao} onChange={(e) => mudar("confirmacao", e.target.value)} />}
                  </Entrada>
                  <div className="flex items-center gap-3 text-xs text-muted">
                    <span className="h-px flex-1 bg-border" />
                    ou use uma conta existente
                    <span className="h-px flex-1 bg-border" />
                  </div>
                  {/* Com o Microsoft de volta, retomar a grade "grid gap-2 sm:grid-cols-2". */}
                  <div className="grid gap-2">
                    <button type="button" disabled={enviando} className={botao.secundario} onClick={() => void comProvedor("google")}>
                      <IconeGoogle /> Google
                    </button>
                    {/*
                      Futura implementação: cadastro com Microsoft. Reativar junto com IconeMicrosoft
                      quando o provedor "microsoft.com" estiver habilitado no Firebase.
                    <button type="button" disabled={enviando} className={botao.secundario} onClick={() => void comProvedor("microsoft")}>
                      <IconeMicrosoft /> Microsoft
                    </button>
                    */}
                  </div>
                </>
              )
            ) : null}

            {etapa === 2 ? (
              <div className="grid gap-4 sm:grid-cols-6">
                <Entrada id="cep" rotulo="CEP" erro={erros.cep} className="sm:col-span-2">
                  {(p) => <input {...p} type="text" inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" value={dados.cep} onChange={(e) => mudar("cep", mascararCep(e.target.value))} />}
                </Entrada>
                <Entrada id="logradouro" rotulo="Rua ou avenida" erro={erros.logradouro} className="sm:col-span-4">
                  {(p) => <input {...p} type="text" autoComplete="address-line1" maxLength={200} value={dados.logradouro} onChange={(e) => mudar("logradouro", e.target.value)} />}
                </Entrada>
                <Entrada id="numero" rotulo="Número" erro={erros.numero} className="sm:col-span-2">
                  {(p) => <input {...p} type="text" maxLength={20} placeholder="S/N" value={dados.numero} onChange={(e) => mudar("numero", e.target.value)} />}
                </Entrada>
                <Entrada id="complemento" rotulo="Complemento" opcional erro={erros.complemento} className="sm:col-span-4">
                  {(p) => <input {...p} type="text" autoComplete="address-line2" maxLength={100} value={dados.complemento} onChange={(e) => mudar("complemento", e.target.value)} />}
                </Entrada>
                <Entrada id="bairro" rotulo="Bairro" erro={erros.bairro} className="sm:col-span-6">
                  {(p) => <input {...p} type="text" maxLength={120} value={dados.bairro} onChange={(e) => mudar("bairro", e.target.value)} />}
                </Entrada>
                <Entrada id="cidade" rotulo="Cidade" erro={erros.cidade} className="sm:col-span-4">
                  {(p) => <input {...p} type="text" autoComplete="address-level2" maxLength={120} value={dados.cidade} onChange={(e) => mudar("cidade", e.target.value)} />}
                </Entrada>
                <Entrada id="uf" rotulo="UF" erro={erros.uf} className="sm:col-span-2">
                  {(p) => (
                    <select {...p} autoComplete="address-level1" value={dados.uf} onChange={(e) => mudar("uf", e.target.value)}>
                      <option value="">Selecione</option>
                      {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                    </select>
                  )}
                </Entrada>
              </div>
            ) : null}

            {etapa === 3 ? (
              <>
                <Revisao dados={dados} pendente={pendente} irPara={(e) => { setErros({}); setEtapa(e); }} />
                <div className="flex flex-col gap-1">
                  <div className="flex items-start gap-3">
                    <input
                      id="campo-aceite"
                      type="checkbox"
                      checked={dados.aceite}
                      onChange={(e) => mudar("aceite", e.target.checked)}
                      aria-invalid={erros.aceite ? true : undefined}
                      aria-describedby={erros.aceite ? "erro-aceite" : undefined}
                      className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]"
                    />
                    <label htmlFor="campo-aceite" className="text-sm">
                      Li e concordo com os{" "}
                      <Link href="/termos" target="_blank" className="font-medium text-primary underline underline-offset-2">
                        Termos de Uso<span className="sr-only"> (abre em nova aba)</span>
                      </Link>{" "}
                      do Traço, em meu nome e em nome da empresa.
                    </label>
                  </div>
                  {erros.aceite ? <p id="erro-aceite" className="pl-8 text-xs text-danger">{erros.aceite}</p> : null}
                </div>
              </>
            ) : null}

            {erroGeral ? (
              <p role="alert" className="rounded-md border border-danger/40 px-3 py-2 text-sm text-danger">
                {erroGeral}
              </p>
            ) : null}

            <div className="flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:justify-between">
              {etapa > 0 ? (
                <button type="button" onClick={voltar} disabled={enviando} className={botao.secundario}>
                  Voltar
                </button>
              ) : (
                <Link href="/login" className={botao.fantasma}>Já tenho conta</Link>
              )}
              <button type="submit" disabled={enviando} className={botao.primario}>
                {etapa < 3 ? `Continuar: ${ETAPAS[etapa + 1]}` : enviando ? "Criando conta…" : "Criar conta"}
              </button>
            </div>
          </form>
        </div>
      </main>
    </>
  );
}

function Progresso({ atual }: { atual: Etapa }) {
  return (
    <nav aria-label="Etapas do cadastro" className="mt-6">
      <p className="mb-2 text-xs text-muted" aria-hidden="true">Etapa {atual + 1} de {ETAPAS.length}</p>
      <ol className="grid grid-cols-4 gap-2">
        {ETAPAS.map((nome, i) => {
          const feita = i < atual;
          const ativa = i === atual;
          return (
            <li key={nome} aria-current={ativa ? "step" : undefined} className="flex flex-col gap-1.5">
              <span aria-hidden="true" className={`h-1.5 rounded-full ${feita || ativa ? "bg-primary" : "bg-border"}`} />
              <span className={`text-xs ${ativa ? "font-semibold text-foreground" : feita ? "text-foreground" : "text-muted"}`}>
                {nome}
                <span className="sr-only">{feita ? " (concluída)" : ativa ? " (atual)" : " (pendente)"}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Revisao({ dados, pendente, irPara }: { dados: Dados; pendente: CadastroPendente | null; irPara: (e: Etapa) => void }) {
  const endereco = [
    `${dados.logradouro.trim()}, ${dados.numero.trim()}${dados.complemento.trim() ? ` – ${dados.complemento.trim()}` : ""}`,
    dados.bairro.trim(),
    `${dados.cidade.trim()}/${dados.uf}`,
    `CEP ${dados.cep}`,
  ].join(" · ");
  const blocos: { titulo: string; etapa: Etapa; linhas: [string, string][] }[] = [
    { titulo: "Empresa", etapa: 0, linhas: [["Nome", dados.empresa.trim()], ["CNPJ", dados.cnpj || "não informado"]] },
    {
      titulo: "Usuário administrador",
      etapa: 1,
      linhas: pendente
        ? [["Nome", pendente.nome ?? "não informado"], ["E-mail", pendente.email]]
        : [["Nome", dados.nome.trim()], ["E-mail", dados.email.trim()]],
    },
    { titulo: "Endereço", etapa: 2, linhas: [["Sede", endereco]] },
  ];
  return (
    <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
      {blocos.map((b) => (
        <section key={b.titulo} aria-label={b.titulo} className="flex items-start justify-between gap-3 p-3">
          <div className="min-w-0">
            <h3 className="text-xs font-medium tracking-wide text-muted uppercase">{b.titulo}</h3>
            <dl className="mt-1 text-sm">
              {b.linhas.map(([rotulo, valor]) => (
                <div key={rotulo} className="flex gap-2">
                  <dt className="sr-only">{rotulo}</dt>
                  <dd className="break-words">{valor}</dd>
                </div>
              ))}
            </dl>
          </div>
          <button type="button" onClick={() => irPara(b.etapa)} className={botao.fantasma} aria-label={`Editar ${b.titulo.toLowerCase()}`}>
            Editar
          </button>
        </section>
      ))}
    </div>
  );
}

type PropsEntrada = {
  id: string;
  className: string;
  required?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};

function Entrada({
  id,
  rotulo,
  erro,
  dica,
  opcional,
  className = "",
  children,
}: {
  id: Campo;
  rotulo: string;
  erro?: string;
  dica?: string;
  opcional?: boolean;
  className?: string;
  children: (props: PropsEntrada) => ReactNode;
}) {
  const base = useId();
  const idDica = `${base}-dica`;
  const idErro = `${base}-erro`;
  const descritores = [dica ? idDica : null, erro ? idErro : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={`campo-${id}`} className="font-medium">
        {rotulo}
        {opcional ? <span className="font-normal text-muted"> (opcional)</span> : null}
      </label>
      {children({
        id: `campo-${id}`,
        className: `${campo} h-10 w-full ${erro ? "border-danger" : ""}`,
        required: !opcional,
        "aria-invalid": erro ? true : undefined,
        "aria-describedby": descritores,
      })}
      {dica ? <p id={idDica} className="text-xs text-muted">{dica}</p> : null}
      {erro ? <p id={idErro} className="text-xs text-danger">{erro}</p> : null}
    </div>
  );
}

function IconeGoogle() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className="size-[18px] shrink-0">
      <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.89-1.74 2.98-4.3 2.98-7.36Z" />
      <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.24-2.51c-.9.6-2.05.97-3.38.97-2.6 0-4.81-1.76-5.6-4.12H3.06v2.59A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.4 13.92a6 6 0 0 1 0-3.84V7.49H3.06a10 10 0 0 0 0 9.02l3.34-2.59Z" />
      <path fill="#EA4335" d="M12 5.96c1.47 0 2.79.5 3.83 1.5L18.7 4.6A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.94 5.49l3.34 2.59C7.19 7.72 9.4 5.96 12 5.96Z" />
    </svg>
  );
}

/* Futura implementação: ícone do cadastro com Microsoft (ver botão comentado acima).
function IconeMicrosoft() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 21 21" className="size-[18px] shrink-0">
      <path fill="#F25022" d="M0 0h10v10H0z" />
      <path fill="#7FBA00" d="M11 0h10v10H11z" />
      <path fill="#00A4EF" d="M0 11h10v10H0z" />
      <path fill="#FFB900" d="M11 11h10v10H11z" />
    </svg>
  );
}
*/
