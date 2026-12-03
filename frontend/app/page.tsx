import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { SeletorTema } from "@/components/app/SeletorTema";
import { AcessoApp, CriarConta } from "@/components/landing/AcessoApp";
import { Logo } from "@/components/Logo";
import { DemoApp } from "@/components/landing/DemoApp";
import { LandingMotor } from "@/components/landing/LandingMotor";
import "./(app)/tema.css";
import "./landing.css";

export const metadata: Metadata = {
  title: "TRAÇO | O histórico da obra a serviço do próximo orçamento",
  description:
    "O TRAÇO não orça a obra. Ele entrega o histórico para o orçamentista orçar mais rápido: obras semelhantes, quantitativos e a origem de cada número.",
};

const PASSOS = [
  {
    titulo: "Descreva o pedido",
    texto:
      "Escreva, anexe o arquivo do cliente (PDF, planilha, texto) ou grave um áudio. O TRAÇO lê tipologia, área, capacidade, dimensões, local e fundação.",
  },
  {
    titulo: "Veja as obras semelhantes",
    texto:
      "Ele compara o pedido com o acervo revisado e mostra as obras mais parecidas, campo a campo, com a diferença em cada medida.",
  },
  {
    titulo: "Monte o orçamento com origem",
    texto:
      "Os materiais das referências aparecem com média, mediana e moda. Você escolhe, ajusta e salva. Cada número leva junto a obra, o arquivo e a linha de onde veio.",
  },
];

const PRINCIPIOS = [
  {
    titulo: "Todo número tem origem",
    texto: "Obra, arquivo, revisão, aba e linha. Clicou no valor, sabe de onde ele saiu.",
    icone: <path d="M9 12h6M9 16h6M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" />,
  },
  {
    titulo: "Nada é presumido",
    texto: "Dado que não existe aparece como “não identificado”. Nunca vira média, zero ou estimativa.",
    icone: <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />,
  },
  {
    titulo: "Revisão humana primeiro",
    texto: "O que é extraído dos projetos só entra na base consultável depois que uma pessoa aprova.",
    icone: <path d="M20 6 9 17l-5-5" />,
  },
  {
    titulo: "O acervo fica com a empresa",
    texto: "Arquivos, áudios e planilhas são lidos no próprio servidor. Nada vai para serviços externos não aprovados.",
    icone: <path d="M12 3 4 6v6c0 5 3.4 8.3 8 9 4.6-.7 8-4 8-9V6zM9 12l2 2 4-4" />,
  },
];

const FRASE = "Não orça a obra sozinho: entrega o histórico para o orçamentista orçar mais rápido.";

const NAO_FAZ = [
  "Não dimensiona estruturas.",
  "Não recomenda solução de engenharia.",
  "Não substitui o julgamento do orçamentista.",
];

const ARQUIVOS = [
  ["xlsx", "ORC_R02.xlsx", "Armazém A", "var(--chart-1)"],
  ["pdf", "Memorial_Silo_B.pdf", "Silo B", "var(--danger)"],
  ["dwg", "Fundacao_rev3.dwg", "Galpão C", "var(--chart-3)"],
  ["xlsx", "Quantitativos_2023.xlsx", "Galpão C", "var(--chart-1)"],
  ["m4a", "Pedido_cliente.m4a", "Armazém D", "var(--chart-5)"],
  ["pdf", "Proposta_final_v7.pdf", "Silo B", "var(--danger)"],
  ["xlsx", "Taxa_aco.xlsx", "Armazém A", "var(--chart-1)"],
  ["pdf", "Sondagem_SPT.pdf", "Armazém D", "var(--danger)"],
];

const LIDOS = [
  ["Tipologia", "Armazém graneleiro"],
  ["Área", "4.800 m²"],
  ["Capacidade", "60.000 t"],
  ["Fundação", "Estaca hélice"],
  ["Local", "Rio Verde, GO"],
  ["Altura", "não identificada"],
];

const SEMELHANTES = [
  ["Obra A, Armazém graneleiro", 92, "+200 m²", "+2.000 t"],
  ["Obra D, Armazém de soja", 84, "−600 m²", "−8.000 t"],
  ["Obra F, Silo horizontal", 71, "+1.900 m²", "+15.000 t"],
] as const;

const MEDIAS = [
  ["Concreto 30 MPa (m³)", "1.212", "1.180", "1.180"],
  ["Aço CA-50 (kg)", "98.100", "96.400", "96.400"],
  ["Estaca Ø 50 (m)", "3.305", "3.240", "3.240"],
];

function Svg({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className ?? "size-5"}>
      {children}
    </svg>
  );
}

const ARQ = <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6" />;
const ALERTA = <path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />;
const OK = <path d="M20 6 9 17l-5-5" />;

/* Elevação de um galpão em traço de desenho técnico: pórtico, treliça, pilares, terreno, cotas e níveis. */
const PLANTA = (
  <svg className="lp-planta" viewBox="0 0 1200 560" aria-hidden="true">
    <g className="eixo">
      <path d="M180 40V500M390 40V500M600 40V500M810 40V500M1020 40V500" />
    </g>
    <g className="fino">
      <path d="M200 432V262L600 132l400 130v170M220 432V280M980 432V280" />
      <path d="M200 262h800M220 280h760" />
      <path d="M200 262 260 280 320 243 380 280 440 223 500 280 560 197 600 280 640 197 700 280 760 223 820 280 880 243 940 280 1000 262" />
      <path d="M390 432V280M810 432V280M600 432V280" />
      <path d="M290 432V320h80v112M830 432V320h80v112" />
      <path d="M480 432V340h240v92M480 386h240" />
    </g>
    <g className="grosso">
      <path d="M100 432H1100" />
      <path d="M200 432V262L600 120l400 142v170" />
    </g>
    <g className="hachura">
      <path d="M110 448l16-16M140 448l16-16M170 448l16-16M200 448l16-16M230 448l16-16M260 448l16-16M290 448l16-16M320 448l16-16M350 448l16-16M380 448l16-16M410 448l16-16M440 448l16-16M470 448l16-16M500 448l16-16M530 448l16-16M560 448l16-16M590 448l16-16M620 448l16-16M650 448l16-16M680 448l16-16M710 448l16-16M740 448l16-16M770 448l16-16M800 448l16-16M830 448l16-16M860 448l16-16M890 448l16-16M920 448l16-16M950 448l16-16M980 448l16-16M1010 448l16-16M1040 448l16-16M1070 448l16-16" />
    </g>
    <g className="cota">
      <path d="M200 500H1000M200 488v24M1000 488v24M193 507l14-14M993 507l14-14" />
      <path d="M200 470H600M600 470H1000M200 462v16M600 462v16M1000 462v16M194 476l12-12M594 476l12-12M994 476l12-12" />
      <path d="M1060 432V262M1060 262V120M1048 432h24M1048 262h24M1048 120h24M1053 439l14-14M1053 269l14-14M1053 127l14-14" />
      <path d="M1120 262h40M1140 262l-8-12h16zM1120 120h40M1140 120l-8-12h16z" />
    </g>
    <text x="600" y="492" textAnchor="middle">60,00 m</text>
    <text x="400" y="458" textAnchor="middle">30,00</text>
    <text x="800" y="458" textAnchor="middle">30,00</text>
    <text x="1088" y="350" textAnchor="middle" transform="rotate(-90 1088 350)">8,50</text>
    <text x="1088" y="191" textAnchor="middle" transform="rotate(-90 1088 191)">5,00</text>
    <text x="1140" y="236" textAnchor="middle">+8,50</text>
    <text x="1140" y="94" textAnchor="middle">+13,50</text>
    {["A", "B", "C", "D", "E"].map((l, i) => (
      <g key={l} className="bolha">
        <circle cx={180 + i * 210} cy="24" r="16" />
        <text x={180 + i * 210} y="29" textAnchor="middle">{l}</text>
      </g>
    ))}
  </svg>
);

/** Símbolo de corte de desenho técnico: bolha numerada e linha até a margem. Decorativo. */
function Corte({ n }: { n: string }) {
  return (
    <div className="lp-corte" aria-hidden="true">
      <span>{n}</span>
      <i />
    </div>
  );
}

export default function Inicio() {
  return (
    <div id="lp" className="lp app-shell flex min-h-full flex-1 flex-col">
      <header className="lp-topo">
        <a href="#conteudo" className="sr-only rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50">
          Pular para o conteúdo
        </a>
        <a href="#topo" aria-label="TRAÇO, início da página" className="lp-logo">
          <Logo />
        </a>
        <nav aria-label="Seções">
          {[
            ["#como-funciona", "Como funciona"],
            ["#principios", "Princípios"],
            ["#limites", "O que não faz"],
          ].map(([href, rotulo]) => (
            <a key={href} href={href} className="lp-nav-link">
              {rotulo}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <SeletorTema className="lp-tema-topo" />
          <AcessoApp variante="pequeno" className="lp-topo-btn" semSeta />
        </div>
      </header>

      <main id="conteudo" tabIndex={-1} className="flex-1 outline-none">
        <section id="topo" aria-labelledby="titulo-principal" className="lp-hero">
          <div aria-hidden="true" className="lp-grade" />
          <div aria-hidden="true" className="lp-grade luz" />
          <div aria-hidden="true" className="lp-folha">
            <span className="lp-reg r1" />
            <span className="lp-reg r2" />
            <span className="lp-reg r3" />
            <span className="lp-reg r4" />
          </div>
          {PLANTA}
          <div className="lp-hero-in">
            <div className="lp-hero-txt">
              <h1 id="titulo-principal">
                <span className="lp-l">Do pedido do cliente</span> <span className="lp-l lp-l2">ao orçamento em minutos.</span>
              </h1>
              <p className="lp-sub">
                Descreva o pedido. O TRAÇO encontra as obras parecidas que a empresa já executou, com quantitativos, taxas e a
                origem de cada número.
              </p>
              <div className="lp-acoes">
                <AcessoApp className="lp-b-sinal lp-b-grande" semSeta />
                <CriarConta className="lp-b-vidro lp-b-grande" />
                <a href="#como-funciona" className="lp-link-claro">
                  Ver como funciona
                </a>
              </div>
            </div>
            <div className="lp-chips" aria-hidden="true">
              <span className="lp-chip c1" style={{ ["--d" as string]: 1.4 }}>
                <Svg>{ARQ}</Svg>Origem: ORC_R02.xlsx, linha 18
              </span>
              <span className="lp-chip c2" style={{ ["--d" as string]: -1 }}>
                <Svg>{ALERTA}</Svg>Altura: não identificada
              </span>
              <span className="lp-chip c3" style={{ ["--d" as string]: 2 }}>
                <Svg>{OK}</Svg>Revisado pela equipe
              </span>
            </div>
            <DemoApp />
          </div>
          <a href="#problema" aria-label="Rolar para a próxima seção" className="lp-desce">
            <span />
          </a>
        </section>

        <section id="problema" aria-labelledby="titulo-problema" className="lp-pin lp-papel" style={{ ["--altura" as string]: "260vh" }}>
          <div className="lp-cola">
            <Corte n="1" />
            <div className="lp-prob-txt">
              <h2 id="titulo-problema" className="lp-h2">O histórico existe. O difícil é achar.</h2>
              <p className="lp-fase">
                Para estimar um armazém, um silo ou uma unidade industrial, o orçamentista recorre a obras anteriores: a
                fundação de uma, a taxa de aço de outra, o piso de uma terceira.
              </p>
              <p className="lp-fase f2">
                Hoje isso significa lembrar quais obras se parecem, abrir desenhos, memoriais e planilhas, comparar medidas à
                mão e recalcular taxas. Leva tempo, depende de quem conhece o acervo, e o cliente espera.
              </p>
            </div>
            <div>
            <div className="lp-arquivos" aria-hidden="true">
              {ARQUIVOS.map(([tipo, nome, obra, cor]) => (
                <div key={nome} className="lp-arq">
                  <span className="lp-tipo" style={{ ["--cor" as string]: cor }}>{tipo}</span>
                  <span className="lp-arq-n">{nome}</span>
                  <span className="lp-arq-o">{obra}</span>
                  <span className="lp-ok"><Svg className="size-3.5">{OK}</Svg></span>
                </div>
              ))}
              <p className="lp-acervo-t">Acervo revisado</p>
            </div>
            <p className="lp-exemplo">Exemplo ilustrativo, com valores fictícios.</p>
            </div>
          </div>
        </section>

        <section id="como-funciona" aria-labelledby="titulo-como" className="lp-pin lp-papel" style={{ ["--altura" as string]: "320vh" }}>
          <div className="lp-cola">
            <Corte n="2" />
            <div>
              <h2 id="titulo-como" className="lp-h2">Como funciona</h2>
              <p className="lp-sub2">Do pedido do cliente à sugestão de orçamento, em três passos.</p>
              <div className="lp-passos-w">
                <span className="lp-trilho" aria-hidden="true"><i /></span>
                <ol className="lp-passos">
                  {PASSOS.map((p) => (
                    <li key={p.titulo}>
                      <strong className="lp-passo-t">{p.titulo}</strong>
                      <button type="button" className="lp-passo-b"><strong>{p.titulo}</strong></button>
                      <p>{p.texto}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
            <div>
            <div className="lp-tela" aria-hidden="true">
              <div className="lp-cena at" data-c="0">
                <p className="lp-cena-r">Pedido do cliente</p>
                <div className="lp-campo-f">Armazém graneleiro de 4.800 m², 60 mil t, estaca hélice contínua, em Rio Verde.</div>
                <div className="lp-anexos">
                  <span><Svg className="size-4">{ARQ}</Svg>pedido_cliente.pdf</span>
                  <span><Svg className="size-4"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" /></Svg>áudio, 0:42</span>
                </div>
                <div className="lp-lidos">
                  {LIDOS.map(([k, v]) => (
                    <div key={k}>
                      <small>{k}</small>
                      <b className={v.startsWith("não") ? "ni" : ""}>{v}</b>
                    </div>
                  ))}
                </div>
              </div>
              <div className="lp-cena" data-c="1">
                <p className="lp-cena-r">Obras semelhantes</p>
                {SEMELHANTES.map(([n, v, a, c]) => (
                  <div key={n} className="lp-sem">
                    <div>
                      <strong>{n}</strong>
                      <span>área {a}, capacidade {c}</span>
                    </div>
                    <b>{v}%</b>
                    <i style={{ ["--v" as string]: `${v}%` }} />
                  </div>
                ))}
              </div>
              <div className="lp-cena" data-c="2">
                <p className="lp-cena-r">Materiais das referências</p>
                <table>
                  <thead>
                    <tr><th>Item</th><th>Média</th><th>Mediana</th><th>Moda</th></tr>
                  </thead>
                  <tbody>
                    {MEDIAS.map((r) => (
                      <tr key={r[0]}>
                        {r.map((c, i) => (
                          <td key={i} data-v={i ? c : undefined}>{c}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="lp-origem"><Svg className="size-4">{ARQ}</Svg>Obra A, ORC_R02.xlsx, aba Orçamento, linha 18</p>
              </div>
            </div>
            <p className="lp-exemplo">Exemplo ilustrativo, com valores fictícios.</p>
            </div>
          </div>
        </section>

        <section id="principios" aria-labelledby="titulo-principios" className="lp-princ">
          <div className="lp-in">
            <Corte n="3" />
            <h2 id="titulo-principios" className="lp-h2">Rastreável por princípio</h2>
            <p className="mt-3 max-w-prose text-base text-muted">Referência sem origem não serve para orçamento. Por isso o TRAÇO segue quatro regras.</p>
            <ul className="lp-cards">
              {PRINCIPIOS.map((p) => (
                <li key={p.titulo} className="lp-card">
                  <span className="lp-card-i"><Svg>{p.icone}</Svg></span>
                  <h3>{p.titulo}</h3>
                  <p>{p.texto}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="limites" aria-labelledby="titulo-limites" className="lp-limites lp-papel">
          <div className="lp-in">
            <Corte n="4" />
            <h2 id="titulo-limites" className="lp-h2">O que o TRAÇO não faz</h2>
            <p className="lp-frase">
              {FRASE.split(" ").map((w, i) => (
                <Fragment key={i}>
                  {i > 0 ? " " : null}
                  <span>{w}</span>
                </Fragment>
              ))}
            </p>
            <p className="mt-6 max-w-prose text-base text-muted">
              Ele apresenta referências históricas. A decisão técnica continua com quem orça e com a engenharia.
            </p>
            <ul>
              {NAO_FAZ.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="titulo-final" className="lp-fim">
          <div aria-hidden="true" className="lp-grade" />
          <div className="lp-in">
            <div className="lp-carimbo">
              <div className="lp-carimbo-principal">
                <span className="lp-barras" aria-hidden="true"><i /><i /><i /></span>
                <h2 id="titulo-final">O histórico da obra a serviço do próximo orçamento.</h2>
                <div className="lp-acoes">
                  <AcessoApp className="lp-b-sinal lp-b-grande" semSeta />
                  <CriarConta className="lp-b-vidro lp-b-grande" />
                </div>
              </div>
              <dl className="lp-carimbo-campos" aria-hidden="true">
                <div><dt>Projeto</dt><dd>TRAÇO</dd></div>
                <div><dt>Conteúdo</dt><dd>Referências de obras anteriores</dd></div>
                <div><dt>Escala</dt><dd>1:1</dd></div>
                <div><dt>Folha</dt><dd>05 / 05</dd></div>
              </dl>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-rod-fundo">
        <div className="lp-rod">
          <div className="lp-rod-grade">
            <div className="lp-rod-marca">
              <Logo />
              <p>O histórico da obra a serviço do próximo orçamento. Para orçamentistas de galpões, silos e obras industriais.</p>
            </div>
            <nav aria-labelledby="rod-produto">
              <h3 id="rod-produto">Produto</h3>
              <ul>
                <li><a href="#como-funciona">Como funciona</a></li>
                <li><a href="#principios">Princípios</a></li>
                <li><a href="#limites">O que não faz</a></li>
              </ul>
            </nav>
            <nav aria-labelledby="rod-conta">
              <h3 id="rod-conta">Conta</h3>
              <ul>
                <li><Link href="/login">Entrar</Link></li>
                <li><Link href="/cadastro">Criar conta</Link></li>
                <li><Link href="/instalar">Instalar no celular</Link></li>
              </ul>
              <div className="lp-tema-rodape"><SeletorTema comRotulo /></div>
            </nav>
            <nav aria-labelledby="rod-legal">
              <h3 id="rod-legal">Legal</h3>
              <ul>
                <li><Link href="/termos">Termos de uso</Link></li>
              </ul>
            </nav>
          </div>
          <div className="lp-rod-base">
            <span>Feito no HackaLucas. Jornada de Inovação Aberta. Desafio: Orçamentos Inteligentes.</span>
            <a href="#topo" className="lp-rod-topo">
              Voltar ao topo
            </a>
          </div>
          <span className="lp-marca-g" aria-hidden="true">TRAÇO</span>
        </div>
      </footer>
      <LandingMotor />
    </div>
  );
}
