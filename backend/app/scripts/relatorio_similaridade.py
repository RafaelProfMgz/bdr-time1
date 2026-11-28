"""Gera um relatório HTML visual do ranking de similaridade com as obras fictícias de demonstração.

Uso (em backend/):
  uv run pytest tests/test_similaridade.py --junitxml=/tmp/sim.xml   # opcional: inclui os testes
  uv run python -m app.scripts.relatorio_similaridade saida.html [/tmp/sim.xml]

O HTML é autocontido (sem CDN) e usa o mesmo `ranquear` da API: o que aparece é o que o código faz.
"""

import html
import sys
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path

from app.scripts.dados_demo_similaridade import OBRAS, PEDIDO
from app.services.similaridade import ALERTA_ACIMA_DE, COINCIDENTE_ATE, ranquear

ROTULOS = {
    "area_m2": "Área (m²)",
    "capacidade_t": "Capacidade (t)",
    "comprimento_m": "Comprimento (m)",
    "largura_m": "Largura (m)",
    "altura_m": "Altura (m)",
    "estacas_qtd": "Estacas (un)",
    "estaca_diametro_mm": "Ø estaca (mm)",
}
SITUACAO = {
    "coincidente": ("ok", f"até {COINCIDENTE_ATE:.0%}"),
    "diferente": ("dif", f"{COINCIDENTE_ATE:.0%}–{ALERTA_ACIMA_DE:.0%}"),
    "alerta": ("alerta", f"acima de {ALERTA_ACIMA_DE:.0%}"),
    "ausente": ("aus", "não identificado"),
}


def _e(x: object) -> str:
    return html.escape(str(x))


def _num(v: float | None) -> str:
    if v is None:
        return "—"
    return f"{v:,.0f}".replace(",", ".") if float(v).is_integer() else f"{v:,.2f}"


def _testes(caminho: str | None) -> str:
    if not caminho or not Path(caminho).exists():
        return "<p class='muted'>Resultados de testes não fornecidos.</p>"
    # Arquivo gerado localmente pelo próprio pytest (--junitxml), não dado externo.
    raiz = ET.parse(caminho).getroot()  # noqa: S314
    suite = raiz if raiz.tag == "testsuite" else raiz.find("testsuite")
    linhas = []
    for caso in suite.iter("testcase"):
        falhou = caso.find("failure") is not None or caso.find("error") is not None
        pulou = caso.find("skipped") is not None
        st = "falhou" if falhou else ("pulado" if pulou else "passou")
        cls = {"passou": "ok", "falhou": "alerta", "pulado": "aus"}[st]
        nome = caso.get("name", "").replace("test_", "").replace("_", " ")
        linhas.append(
            f"<tr><td>{_e(nome)}</td><td><span class='chip {cls}'>{st}</span></td>"
            f"<td class='num'>{float(caso.get('time', 0)) * 1000:.1f} ms</td></tr>"
        )
    total, falhas = int(suite.get("tests", 0)), int(suite.get("failures", 0))
    erros, pulados = int(suite.get("errors", 0)), int(suite.get("skipped", 0))
    passou = total - falhas - erros - pulados
    resumo = f"<b>{passou}</b> passaram · <b>{falhas + erros}</b> falharam · {pulados} pulados"
    return (
        f"<p>{resumo}</p><table><thead><tr><th>Teste</th><th>Resultado</th>"
        f"<th class='num'>Tempo</th></tr></thead><tbody>{''.join(linhas)}</tbody></table>"
    )


def _grafico(ranking) -> str:
    """Dispersão área × capacidade: pedido (estrela) e obras (círculo ∝ similaridade)."""
    largura, altura, m, me = 640, 360, 48, 72  # me: margem esquerda (rótulo do eixo Y)
    pontos = [
        (o, o["parametros"].get("area_m2"), o["parametros"].get("capacidade_t")) for o in OBRAS
    ]
    pa, pc = PEDIDO["parametros"]["area_m2"], PEDIDO["parametros"]["capacidade_t"]
    xs = [p[1] for p in pontos if p[1]] + [pa]
    ys = [p[2] for p in pontos if p[2]] + [pc]
    x0, x1, y0, y1 = 0, max(xs) * 1.1, 0, max(ys) * 1.1

    def px(x: float) -> float:
        return me + (x - x0) / (x1 - x0) * (largura - me - m)

    def py(y: float) -> float:
        return altura - m - (y - y0) / (y1 - y0) * (altura - 2 * m)

    sims = {r.obra_id: r for r in ranking.resultados}
    eixo = (
        f"<line x1='{me}' y1='{altura - m}' x2='{largura - m}' y2='{altura - m}' class='eixo'/>"
        f"<line x1='{me}' y1='{m}' x2='{me}' y2='{altura - m}' class='eixo'/>"
        f"<text x='{largura / 2}' y='{altura - 10}' class='rot' text-anchor='middle'>"
        "Área (m²)</text>"
        f"<text x='14' y='{altura / 2}' class='rot' text-anchor='middle' "
        f"transform='rotate(-90 14 {altura / 2})'>Capacidade (t)</text>"
    )
    for frac in (0.25, 0.5, 0.75, 1.0):
        xv, yv = x0 + (x1 - x0) * frac, y0 + (y1 - y0) * frac
        eixo += (
            f"<text x='{px(xv)}' y='{altura - m + 16}' class='tick' text-anchor='middle'>"
            f"{_num(round(xv, -2))}</text>"
            f"<text x='{me - 6}' y='{py(yv) + 4}' class='tick' text-anchor='end'>"
            f"{_num(round(yv, -2))}</text>"
            f"<line x1='{me}' y1='{py(yv)}' x2='{largura - m}' y2='{py(yv)}' class='grade'/>"
        )
    marcas = []
    for o, a, c in pontos:
        if not (a and c):
            continue
        r = sims.get(o["id"])
        if r is None:  # descartada pelo filtro de tipologia
            marcas.append(
                f"<g><title>{_e(o['nome'])}: outra tipologia (fora do ranking)</title>"
                f"<rect x='{px(a) - 5}' y='{py(c) - 5}' width='10' height='10' class='fora'/></g>"
            )
            continue
        raio = 5 + 14 * (r.similaridade or 0)
        cls = "alerta" if r.requer_validacao_engenharia else "cand"
        marcas.append(
            f"<g><title>{_e(o['nome'])}: similaridade {r.similaridade}</title>"
            f"<circle cx='{px(a)}' cy='{py(c)}' r='{raio:.1f}' class='{cls}'/>"
            f"<text x='{px(a) + raio + 4}' y='{py(c) + 4}' class='lbl'>{_e(o['nome'])}</text></g>"
        )
    estrela = (
        f"<g><title>Pedido</title><text x='{px(pa)}' y='{py(pc) + 7}' class='estrela' "
        f"text-anchor='middle'>★</text><text x='{px(pa)}' y='{py(pc) - 12}' class='lbl forte' "
        f"text-anchor='middle'>Pedido</text></g>"
    )
    return (
        f"<svg viewBox='0 0 {largura} {altura}' role='img' "
        f"aria-label='Dispersão área por capacidade'>{eixo}{''.join(marcas)}{estrela}</svg>"
    )


def gerar(junit: str | None = None) -> str:
    rk = ranquear(PEDIDO, OBRAS)
    campos = rk.campos_usados
    linhas = []
    for pos, r in enumerate(rk.resultados, 1):
        sim = r.similaridade
        barra = (
            f"<div class='barra'><span style='width:{sim * 100:.0f}%'></span></div><b>{sim:.2f}</b>"
            if sim is not None
            else "<span class='muted'>sem dados comparáveis</span>"
        )
        chips = []
        for c in r.comparacoes:
            cls, _ = SITUACAO[c.situacao]
            dif = f" ({c.diferenca_percentual:+.0%})" if c.diferenca_percentual is not None else ""
            valor = _num(c.valor_obra) if c.valor_obra is not None else "não identificado"
            chips.append(
                f"<span class='chip {cls}' title='pedido: {_num(c.valor_pedido)}'>"
                f"{_e(ROTULOS.get(c.campo, c.campo))}: {valor}{dif}</span>"
            )
        alerta = (
            "<span class='chip alerta'>requer validação da engenharia</span>"
            if r.requer_validacao_engenharia
            else ""
        )
        cob = f"{r.cobertura:.0%}" if r.cobertura is not None else "—"
        dist = f"{r.distancia:.3f}" if r.distancia is not None else "—"
        linhas.append(
            f"<tr><td class='num'>{pos}</td><td><b>{_e(r.nome)}</b> {alerta}"
            f"<div class='chips'>{''.join(chips)}</div></td>"
            f"<td class='sim'>{barra}</td><td class='num'>{cob}</td>"
            f"<td class='num'>{dist}</td></tr>"
        )
    params = "".join(
        f"<li><span>{_e(ROTULOS.get(c, c))}</span><b>{_num(PEDIDO['parametros'][c])}</b></li>"
        for c in campos
    )
    lacunas = ", ".join(ROTULOS.get(c, c) for c in rk.lacunas_do_pedido) or "nenhuma"
    legenda = "".join(
        f"<span class='chip {cls}'>{nome}: {faixa}</span>"
        for nome, (cls, faixa) in SITUACAO.items()
    )
    agora = datetime.now().strftime("%d/%m/%Y %H:%M")
    return TEMPLATE.format(
        agora=agora,
        descricao=_e(PEDIDO["descricao"]),
        tipologia=_e(PEDIDO["tipologia"]),
        params=params,
        lacunas=_e(lacunas),
        descartadas=rk.descartadas_por_filtro,
        aviso=_e(rk.aviso),
        linhas="".join(linhas),
        legenda=legenda,
        grafico=_grafico(rk),
        testes=_testes(junit),
    )


TEMPLATE = """<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ranking de Similaridade</title>
<style>
:root {{ --bg:#f7f7f5; --card:#fff; --tx:#1d1d1b; --mut:#6b6b66; --bd:#e3e3de; --ac:#2f6fdb;
  --ok:#1f8a4c; --okbg:#e3f4ea; --dif:#9a6b00; --difbg:#fbf1d9; --al:#b3261e; --albg:#fbe4e2;
  --aus:#5f5f5a; --ausbg:#ececea; }}
@media (prefers-color-scheme: dark) {{ :root {{ --bg:#141413; --card:#1e1e1c; --tx:#ecece8;
  --mut:#a3a39d; --bd:#33332f; --ac:#7aa7ff; --ok:#6fd39a; --okbg:#173325; --dif:#f0c060;
  --difbg:#3a2f12; --al:#ff8a80; --albg:#3d1a17; --aus:#c4c4be; --ausbg:#2c2c29; }} }}
* {{ box-sizing:border-box }}
body {{ margin:0; background:var(--bg); color:var(--tx);
  font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif; }}
main {{ max-width:1100px; margin:0 auto; padding:24px 16px 48px }}
h1 {{ font-size:24px; margin:0 0 4px }} h2 {{ font-size:17px; margin:0 0 12px }}
.muted {{ color:var(--mut) }}
.card {{ background:var(--card); border:1px solid var(--bd); border-radius:12px; padding:18px;
  margin-top:16px }}
.grid {{ display:grid; grid-template-columns:1fr 1fr; gap:16px }}
@media (max-width:760px) {{ .grid {{ grid-template-columns:1fr }} }}
ul.kv {{ list-style:none; padding:0; margin:8px 0 0 }}
ul.kv li {{ display:flex; justify-content:space-between; border-bottom:1px dashed var(--bd);
  padding:4px 0 }}
.aviso {{ border-left:4px solid var(--dif); background:var(--difbg); padding:10px 14px;
  border-radius:8px; margin-top:16px }}
table {{ width:100%; border-collapse:collapse }}
th,td {{ text-align:left; padding:10px 8px; border-bottom:1px solid var(--bd);
  vertical-align:top }}
th {{ font-size:12px; text-transform:uppercase; letter-spacing:.04em; color:var(--mut) }}
.num {{ text-align:right; white-space:nowrap; font-variant-numeric:tabular-nums }}
td.sim {{ min-width:170px }}
.barra {{ display:inline-block; width:110px; height:8px; background:var(--ausbg);
  border-radius:4px; margin-right:8px; vertical-align:middle; overflow:hidden }}
.barra span {{ display:block; height:100%; background:var(--ac) }}
.chips {{ margin-top:6px; display:flex; flex-wrap:wrap; gap:6px }}
.chip {{ display:inline-block; font-size:12px; padding:2px 8px; border-radius:999px }}
.chip.ok {{ color:var(--ok); background:var(--okbg) }}
.chip.dif {{ color:var(--dif); background:var(--difbg) }}
.chip.alerta {{ color:var(--al); background:var(--albg) }}
.chip.aus {{ color:var(--aus); background:var(--ausbg) }}
.legenda {{ display:flex; gap:8px; flex-wrap:wrap; margin-top:10px }}
svg {{ width:100%; height:auto }}
svg .eixo {{ stroke:var(--mut) }} svg .grade {{ stroke:var(--bd) }}
svg .tick,svg .rot {{ fill:var(--mut); font-size:11px }}
svg .lbl {{ fill:var(--tx); font-size:11px }} svg .forte {{ font-weight:700 }}
svg .cand {{ fill:var(--ac); fill-opacity:.35; stroke:var(--ac) }}
svg .alerta {{ fill:var(--al); fill-opacity:.25; stroke:var(--al) }}
svg .fora {{ fill:none; stroke:var(--mut); stroke-dasharray:2 2 }}
svg .estrela {{ fill:var(--dif); font-size:22px }}
.wrap {{ overflow-x:auto }}
</style></head><body><main>
<h1>Ranking de similaridade: teste visual</h1>
<p class="muted">Traço · dados fictícios · gerado em {agora} com o mesmo código da API
(<code>app/services/similaridade.py</code>)</p>

<div class="grid">
  <section class="card"><h2>Pedido</h2>
    <p>{descricao}</p><p class="muted">Tipologia: <b>{tipologia}</b></p>
    <ul class="kv">{params}</ul>
    <p class="muted" style="margin-top:10px">Faltou no pedido (S4): {lacunas}</p>
  </section>
  <section class="card"><h2>Como a nota é calculada</h2>
    <ol style="margin:0;padding-left:18px">
      <li>Filtra a tipologia antes de comparar ({descartadas} obras de outra tipologia fora).</li>
      <li>Compara só os campos que o pedido informou, em escala padronizada e com pesos
        (área e capacidade valem 3).</li>
      <li>Distância euclidiana que ignora campos ausentes: nada é inventado.</li>
      <li>Similaridade = 1 / (1 + distância) × <b>cobertura</b>
        (fração dos campos que a obra tem).</li>
    </ol>
    <div class="legenda">{legenda}</div>
  </section>
</div>

<div class="aviso">⚠ {aviso}</div>

<section class="card"><h2>Obras semelhantes</h2><div class="wrap"><table>
<thead><tr><th class="num">#</th><th>Obra e comparação campo a campo</th><th>Similaridade</th>
<th class="num">Cobertura</th><th class="num">Distância</th></tr></thead>
<tbody>{linhas}</tbody></table></div></section>

<section class="card"><h2>Mapa: área × capacidade</h2>
<p class="muted">Círculo maior = mais parecida. Vermelho = requer validação da engenharia.
Quadrado tracejado = outra tipologia (não entra no ranking). Obras sem área e capacidade não
aparecem no mapa.</p>{grafico}</section>

<section class="card"><h2>Testes automatizados</h2>{testes}</section>
</main></body></html>
"""


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    saida = Path(sys.argv[1])
    saida.parent.mkdir(parents=True, exist_ok=True)
    saida.write_text(gerar(sys.argv[2] if len(sys.argv) > 2 else None), encoding="utf-8")
    print(f"Relatório salvo em {saida}")


if __name__ == "__main__":
    main()
