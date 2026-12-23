// Separador "Estatísticas" de uma equipa: barra lateral com Resumo, Táticas e Plantel.
//
// - Resumo: registo (V-E-D, golos), forma dos últimos 5 jogos e o onze habitual: a tática mais usada,
//   com os jogadores que mais minutos jogaram nas posições de cada lugar (com e sem bola).
// - Táticas: as usadas nos jogos, com jogos, % de vitórias, V-E-D e golos.
// - Plantel: tabela com as estatísticas de cada jogador (ordenável).
// Tudo é calculado a partir dos jogos e eventos que já existem (não há tabelas próprias).
import { listarJogos, listarJogadores, listarEventosEquipa, resumoJogos, taticasUsadas, listarTaticasPerfil } from "./db.js";
import { el } from "./util.js";
import { estatisticasJogadores, estatisticasVazias, minutosPorPosicao, onzeHabitual } from "./estatisticas.js";
import { campoOnze, nivelNaPosicao } from "./campo-onze.js";
import { lugar as lugarNum } from "./lugares.js";
import { nomeMostrado } from "./vista-plantel.js";
import { nomeTatica, descricao } from "./taticas.js";
import { miniCampos } from "./vista-plano.js";
import { t, pos } from "./i18n.js";

const corpo = document.getElementById("corpo-estatisticas");
let equipa = null;
let bolaDe = null; // função que desenha a bola de resultado (V/E/D) de um jogo (vem de vista-equipa.js)
let linhaDe = null; // função que desenha a linha de um jogo na lista de resultados (vem de vista-equipa.js)
const secao = document.getElementById("secao-estatisticas");
const noPC = window.matchMedia("(min-width: 761px)");
let vista = "resumo";
let faseOnze = "com";
let ordem = { coluna: "minutos", desc: true };

for (const b of document.querySelectorAll("[data-vista-est]"))
  b.addEventListener("click", () => {
    vista = b.dataset.vistaEst;
    desenhar();
  });

export function mostrarEstatisticas(eq, { bola, linhaJogo }) {
  equipa = eq;
  bolaDe = bola;
  linhaDe = linhaJogo;
  desenhar();
}

// No PC, o Resumo cabe no ecrã (sem scroll): o campo encolhe e os últimos resultados são só os que cabem.
const resumoFixo = () => vista === "resumo" && noPC.matches;
let esperaRedesenho = null;
window.addEventListener("resize", () => {
  if (secao.hidden) return;
  clearTimeout(esperaRedesenho);
  esperaRedesenho = setTimeout(desenhar, 150);
});

function desenhar() {
  const fixo = resumoFixo();
  secao.classList.toggle("fixo", fixo);
  document.body.classList.toggle("sem-scroll", fixo);
  for (const b of document.querySelectorAll("[data-vista-est]")) {
    const ativo = b.dataset.vistaEst === vista;
    b.classList.toggle("ativo", ativo);
    b.setAttribute("aria-current", ativo ? "page" : "false");
  }
  if (vista === "taticas") desenharTaticas();
  else if (vista === "plantel") desenharPlantel();
  else desenharResumo();
}

const painel = (titulo, ...filhos) =>
  el("section", { class: "painel" }, el("div", { class: "painel-titulo" }, el("h2", {}, titulo)), el("div", { class: "corpo-painel-est" }, ...filhos));

const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "—");

// Vitórias, empates e derrotas de uma lista de jogos (só os terminados).
function contas(jogos) {
  const r = { jogos: 0, v: 0, e: 0, d: 0, gm: 0, gs: 0 };
  for (const g of jogos) {
    if (g.estado === "em_curso") continue;
    r.jogos++;
    r.gm += g.golos_nossos;
    r.gs += g.golos_adversario;
    if (g.golos_nossos > g.golos_adversario) r.v++;
    else if (g.golos_nossos < g.golos_adversario) r.d++;
    else r.e++;
  }
  return r;
}

// ---------- Resumo ----------

function desenharResumo() {
  const jogos = listarJogos(equipa.team_id);
  const r = resumoJogos(equipa.team_id);
  const dg = r.marcados - r.sofridos;
  const numeros = [
    ["J@sigla", r.jogos, "Jogos"], ["V@sigla", r.vitorias, "Vitórias"], ["E@sigla", r.empates, "Empates"], ["D@sigla", r.derrotas, "Derrotas"],
    ["GM@sigla", r.marcados, "Golos marcados"], ["GS@sigla", r.sofridos, "Golos sofridos"], ["DG@sigla", dg > 0 ? `+${dg}` : `${dg}`, "Diferença de golos"],
    ["%V@sigla", pct(r.vitorias, r.jogos), "Percentagem de vitórias"],
  ].map(([si, v, ti]) => [t(si), v, t(ti)]);
  const ultimos = jogos.filter((j) => j.estado !== "em_curso").slice(0, 5).reverse();
  const forma = el("div", { class: "forma" },
    ...(ultimos.length
      ? ultimos.map((j) => {
          const b = bolaDe(j);
          b.classList.add("grande");
          if (j.penaltis_nossos != null) b.textContent = "p";
          return b;
        })
      : [el("span", { class: "vazio" }, "—")]));
  const registo = el(
    "section",
    { class: "painel resumo" },
    el("div", { class: "resumo-bloco" }, el("span", { class: "resumo-titulo" }, "Forma"), forma),
    el("div", { class: "resumo-numeros" },
      ...numeros.map(([sigla, valor, titulo]) =>
        el("div", { class: "numero", title: titulo }, el("span", { class: "valor" }, `${valor}`), el("span", { class: "sigla" }, sigla))))
  );
  corpo.replaceChildren(registo, desenharOnzeHabitual(jogos));
  if (resumoFixo()) requestAnimationFrame(cortarResultados);
}

// Tira os últimos resultados que não cabem inteiros.
function cortarResultados() {
  const lista = corpo.querySelector(".resultados-habitual .lista-jogos");
  if (!lista) return;
  while (lista.children.length && lista.scrollHeight > lista.clientHeight + 1) lista.lastElementChild.remove();
  corpo.querySelector(".resultados-habitual").hidden = !lista.children.length;
}

function desenharOnzeHabitual(jogos) {
  const usadas = taticasUsadas(equipa.team_id);
  if (!usadas.length)
    return painel("Onze habitual", el("p", { class: "nota" }, "Aparece quando houver jogos ao vivo (in depth) com o onze no campo."));
  // A tática mais usada (em caso de empate, a usada mais recentemente).
  const tatica = usadas.reduce((a, b) => (b.jogos.length > a.jogos.length ? b : a));
  const plantel = listarJogadores(equipa.team_id);
  const minutos = minutosPorPosicao(listarEventosEquipa(equipa.team_id));
  const onze = onzeHabitual(tatica.linhas, minutos, plantel, nivelNaPosicao);
  const nome = nomeTatica(tatica.linhas, listarTaticasPerfil());

  const lugares = onze
    .filter((o) => o.jogador)
    .map((o) => {
      const l = lugarNum(faseOnze === "com" ? o.com : o.sem);
      return { pos: l.pos, x: l.x, y: l.y, jogador: o.jogador };
    });
  const abas = el("nav", { class: "abas-plano abas-onze-jogo", role: "tablist", "aria-label": "Fases da tática" },
    ...["com", "sem"].map((f) => {
      const b = el("button", { type: "button", role: "tab", class: `aba-plano${faseOnze === f ? " ativa" : ""}`, "aria-selected": String(faseOnze === f) }, f === "com" ? "Com bola" : "Sem bola");
      b.addEventListener("click", () => {
        faseOnze = f;
        desenharResumo();
      });
      return b;
    }));
  const lista = el("ol", { class: "lista-onze-habitual" },
    ...[...onze]
      .sort((a, b) => a.com - b.com)
      .reverse()
      .map((o) => {
        const pc = lugarNum(o.com).pos, ps = lugarNum(o.sem).pos;
        return el("li", {},
          el("span", { class: "pos-habitual" }, pc === ps ? pos(pc) : `${pos(pc)} → ${pos(ps)}`),
          el("span", { class: "nome-habitual" }, o.jogador ? nomeMostrado(o.jogador) : "—"));
      }));
  const s = el("section", { class: "painel painel-habitual" },
    el("div", { class: "painel-titulo titulo-onze-jogo" }, el("h2", {}, "Onze habitual"), abas),
    el("p", { class: "nome-tatica-jogo" }, t(tatica.jogos.length === 1 ? "Tática mais usada: {x} · {n} jogo" : "Tática mais usada: {x} · {n} jogos", { x: nome, n: tatica.jogos.length })),
    el("div", { class: "grelha-habitual" },
      el("div", { class: "em-campo" }, campoOnze(lugares, { equipa })),
      el("div", { class: "lado-habitual" },
        lista,
        resumoFixo() && jogos.length
          ? el("div", { class: "resultados-habitual" },
              el("h3", { class: "titulo-lista-taticas" }, "Últimos resultados"),
              el("ol", { class: "lista-jogos" }, ...jogos.map((j) => linhaDe(j, equipa, true))))
          : null))
  );
  return s;
}

// ---------- Táticas ----------

function desenharTaticas() {
  const usadas = taticasUsadas(equipa.team_id);
  const guardadas = listarTaticasPerfil();
  if (!usadas.length) {
    corpo.replaceChildren(painel("Táticas usadas", el("p", { class: "nota" }, "Ainda não há jogos ao vivo (in depth) com o onze no campo.")));
    return;
  }
  const itens = usadas
    .map((u) => ({ u, c: contas(u.jogos) }))
    .sort((a, b) => b.u.jogos.length - a.u.jogos.length);
  corpo.replaceChildren(
    painel("Táticas usadas",
      el("ul", { class: "lista-taticas" },
        ...itens.map(({ u, c }) =>
          el("li", { class: "item-tatica item-tatica-est" },
            miniCampos(u.linhas),
            el("div", { class: "info-tatica" },
              el("strong", {}, nomeTatica(u.linhas, guardadas)),
              el("span", {}, descricao(u.linhas)),
              el("details", { class: "jogos-tatica" },
                el("summary", {}, "Ver jogos"),
                el("ul", {}, ...u.jogos.map((g) =>
                  el("li", {}, el("a", { href: `#/jogo/${g.game_id}` },
                    `${g.data.split("-").reverse().join("/")} · ${g.nome_adversario} · ${g.golos_nossos}-${g.golos_adversario}${g.estado === "terminado" ? "" : t(" (a decorrer)")}`)))))),
            el("div", { class: "numeros-tatica" },
              el("div", { class: "numero" }, el("span", { class: "valor" }, `${u.jogos.length}`), el("span", { class: "sigla" }, "Jogos")),
              el("div", { class: "numero" }, el("span", { class: "valor" }, pct(c.v, c.jogos)), el("span", { class: "sigla" }, "Vitórias")),
              el("div", { class: "numero" }, el("span", { class: "valor" }, `${c.v}-${c.e}-${c.d}`), el("span", { class: "sigla" }, t("V-E-D@sigla"))),
              el("div", { class: "numero" }, el("span", { class: "valor" }, `${c.gm}-${c.gs}`), el("span", { class: "sigla" }, "Golos")))))))
  );
}

// ---------- Plantel ----------

const por90 = (n, min) => (min > 0 ? ((n * 90) / min).toFixed(2) : "—");
const COLUNAS = [
  { id: "nome", sigla: t("Jogador@sigla"), titulo: "Jogador", valor: (j) => nomeMostrado(j).toLowerCase(), texto: (j) => nomeMostrado(j), texto_: true },
  { id: "jogos", sigla: t("J@sigla"), titulo: "Jogos em que jogou", valor: (j, e) => e.jogos },
  { id: "titular", sigla: t("Tit@sigla"), titulo: "Jogos como titular", valor: (j, e) => e.titular },
  { id: "minutos", sigla: t("Min@sigla"), titulo: "Minutos jogados (só jogos ao vivo terminados)", valor: (j, e) => e.minutos },
  { id: "golos", sigla: t("G@sigla"), titulo: "Golos (inclui penáltis)", valor: (j, e) => e.golos },
  { id: "assistencias", sigla: t("A@sigla"), titulo: "Assistências", valor: (j, e) => e.assistencias },
  { id: "g90", sigla: t("G/90@sigla"), titulo: "Golos por 90 minutos", valor: (j, e) => (e.minutos ? e.golos / e.minutos : -1), texto: (j, e) => por90(e.golos, e.minutos) },
  { id: "a90", sigla: t("A/90@sigla"), titulo: "Assistências por 90 minutos", valor: (j, e) => (e.minutos ? e.assistencias / e.minutos : -1), texto: (j, e) => por90(e.assistencias, e.minutos) },
  { id: "minGolo", sigla: t("Min/G@sigla"), titulo: "Minutos por golo", valor: (j, e) => (e.golos && e.minutos ? -e.minutos / e.golos : -1e9), texto: (j, e) => (e.golos && e.minutos ? Math.round(e.minutos / e.golos) : "—") },
  { id: "remates", sigla: t("Rem@sigla"), titulo: "Remates (inclui golos e penáltis)", valor: (j, e) => e.remates },
  { id: "baliza", sigla: t("RB@sigla"), titulo: "Remates à baliza", valor: (j, e) => e.rematesBaliza },
  { id: "pctBaliza", sigla: t("%RB@sigla"), titulo: "Percentagem de remates à baliza", valor: (j, e) => (e.remates ? e.rematesBaliza / e.remates : -1), texto: (j, e) => pct(e.rematesBaliza, e.remates) },
  { id: "penaltis", sigla: t("Pen@sigla"), titulo: "Penáltis marcados / batidos", valor: (j, e) => e.golosPenalti, texto: (j, e) => (e.penaltisBatidos ? `${e.golosPenalti}/${e.penaltisBatidos}` : "0") },
  { id: "fc", sigla: t("FC@sigla"), titulo: "Faltas cometidas", valor: (j, e) => e.faltasCometidas },
  { id: "fs", sigla: t("FS@sigla"), titulo: "Faltas sofridas", valor: (j, e) => e.faltasSofridas },
  { id: "cantos", sigla: t("Can@sigla"), titulo: "Cantos marcados", valor: (j, e) => e.cantos },
  { id: "amarelos", sigla: t("Am@sigla"), titulo: "Cartões amarelos", valor: (j, e) => e.amarelos },
  { id: "vermelhos", sigla: t("Ve@sigla"), titulo: "Cartões vermelhos", valor: (j, e) => e.vermelhos },
];

function desenharPlantel() {
  const jogadores = listarJogadores(equipa.team_id);
  const est = estatisticasJogadores(listarEventosEquipa(equipa.team_id));
  const col = COLUNAS.find((c) => c.id === ordem.coluna) || COLUNAS[3];
  const linhas = jogadores
    .map((j) => ({ j, e: est.get(j.id_jogador) || estatisticasVazias() }))
    .sort((a, b) => {
      const va = col.valor(a.j, a.e), vb = col.valor(b.j, b.e);
      const c = typeof va === "string" ? va.localeCompare(vb) : va - vb;
      return (ordem.desc ? -c : c) || (b.e.minutos - a.e.minutos);
    });
  const cab = el("tr", {},
    ...COLUNAS.map((c) => {
      const b = el("button", { type: "button", class: "ordenar", title: c.titulo }, c.sigla, c.id === ordem.coluna ? (ordem.desc ? " ▼" : " ▲") : "");
      b.addEventListener("click", () => {
        ordem = { coluna: c.id, desc: c.id === ordem.coluna ? !ordem.desc : c.id !== "nome" };
        desenharPlantel();
      });
      return el("th", { scope: "col", class: c.id === "nome" ? "col-nome" : "" }, b);
    }));
  const corpoTabela = el("tbody", {},
    ...linhas.map(({ j, e }) =>
      el("tr", {},
        ...COLUNAS.map((c) =>
          c.id === "nome"
            ? el("th", { scope: "row", class: "col-nome" }, el("span", { class: "num-est" }, j.numero ?? "–"), nomeMostrado(j))
            : el("td", { class: c.id === ordem.coluna ? "ordenada" : "" }, `${c.texto ? c.texto(j, e) : c.valor(j, e)}`)))));
  corpo.replaceChildren(
    painel("Estatísticas do plantel",
      jogadores.length
        ? el("div", { class: "tabela-est-caixa" }, el("table", { class: "tabela-est" }, el("thead", {}, cab), corpoTabela))
        : el("p", { class: "nota" }, "O plantel está vazio."),
      el("p", { class: "nota nota-habitual" },
        "Os minutos (e os valores por 90 minutos) só contam os jogos ao vivo terminados. Carrega no nome de uma coluna para ordenar."))
  );
}
