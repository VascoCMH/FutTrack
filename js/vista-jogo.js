// Ecrã de um jogo: marcador, cronómetro, botões de eventos (modo in depth), cronologia e estatísticas.
import { apagarVideosJogo } from "./videos.js";
import {
  obterJogo,
  obterEquipa,
  listarJogadores,
  listarEventos,
  adicionarEvento,
  apagarEvento,
  guardarRelogio,
  terminarJogo,
  apagarJogo,
} from "./db.js";
import { el, corTexto, formatarData, camisolaJogador } from "./util.js";
import { nomeMostrado } from "./vista-plantel.js";
import { TIPOS, iconeEvento, textoMinuto, lerMinuto, equipaDoGolo, RESULTADOS_PENALTI, RESULTADOS_REMATE, eRemate, eRemateBaliza } from "./eventos.js";
import { campoOnze, lugaresTitulares } from "./campo-onze.js";
import { nomeTatica } from "./taticas.js";
import { lugar as lugarNum } from "./lugares.js";
import { listarTaticasPerfil } from "./db.js";
import { t } from "./i18n.js";

let jogo = null;
let equipa = null;
let eventos = [];
let jogadores = new Map(); // id_jogador -> jogador
let temporizador = null;

const $ = (id) => document.getElementById(id);
const cabecalho = $("cabecalho-jogo");
const placar = $("placar");
const relogioEl = $("relogio");
const periodoEl = $("periodo");
const controlos = $("controlos-relogio");
const painelAcoes = $("painel-acoes");
const cronologia = $("cronologia");
const estadoCronologia = $("estado-cronologia");
const estatisticas = $("estatisticas");
const emCampoEl = $("em-campo");
const bancoEl = $("banco");

const ao_vivo = () => jogo.estado === "em_curso";
// Jogo "in depth": os eventos registam-se depois do jogo, sem cronómetro, com o minuto escrito à mão.
const manual = () => !!jogo.relogio?.manual;
let ultimoMinutoManual = null; // o minuto do último evento registado (sugestão para o seguinte)

// Ordem cronológica dos eventos (minuto, compensação, segundo e, no mesmo instante, a ordem de registo).
// Os titulares e suplentes são do minuto 0, por isso vêm sempre primeiro.
const ordemTempo = (a, b) =>
  (a.minuto ?? 0) - (b.minuto ?? 0) || (a.minuto_extra ?? 0) - (b.minuto_extra ?? 0) || (a.segundo ?? 0) - (b.segundo ?? 0) || a.id_evento - b.id_evento;
// Eventos até um minuto (inclusive), para saber quem estava em campo nesse momento.
const ateMinuto = (min) => (ev) =>
  !min || min.minuto == null || (ev.minuto ?? 0) < min.minuto || ((ev.minuto ?? 0) === min.minuto && (ev.minuto_extra ?? 0) <= (min.minuto_extra ?? 0));

// ---------- Cronómetro ----------
// relogio = { periodo: 1 | "intervalo" | 2 | "fim", aCorrer, inicioMs, acumulado }
// O tempo é calculado a partir de marcas de tempo, por isso continua certo depois de fechar a app.

function msDecorridos() {
  const r = jogo.relogio;
  if (!r) return 0;
  return r.acumulado + (r.aCorrer ? Date.now() - r.inicioMs : 0);
}

function minutoBase() {
  return jogo.relogio?.periodo === 2 ? jogo.duracao_parte : 0;
}

// Minuto do evento igual ao que o cronómetro mostra: 12:07 é o minuto 12 (segundo 7). Depois do fim da parte
// é compensação: 46:10 numa parte de 45 é 45+1.
function minutoAtual() {
  const r = jogo.relogio;
  const dur = jogo.duracao_parte;
  if (!r || r.manual || r.periodo === "intervalo") return { minuto: r?.periodo === "intervalo" ? dur : 2 * dur, minuto_extra: null };
  if (r.periodo === "fim") return { minuto: 2 * dur, minuto_extra: null };
  // Os segundos não aparecem na app, mas ficam guardados com o evento.
  const ms = msDecorridos();
  const m = Math.floor(ms / 60000);
  const segundo = Math.floor(ms / 1000) % 60;
  if (m > dur) return { minuto: minutoBase() + dur, minuto_extra: m - dur, segundo };
  return { minuto: minutoBase() + m, minuto_extra: null, segundo };
}

function mmss(ms) {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function desenharRelogio() {
  const r = jogo.relogio;
  const dur = jogo.duracao_parte;
  if (jogo.modo !== "detalhado" || !r) {
    periodoEl.textContent = "Terminado";
    relogioEl.hidden = true;
    return;
  }
  if (r.manual) {
    relogioEl.hidden = true;
    periodoEl.textContent = ao_vivo() ? "Registo depois do jogo" : "Terminado";
    return;
  }
  relogioEl.hidden = false;
  let texto;
  let periodo;
  let compensacao = false;
  if (r.periodo === "intervalo") {
    texto = mmss(dur * 60000);
    periodo = "Intervalo";
  } else if (r.periodo === "fim" || !ao_vivo()) {
    texto = mmss(2 * dur * 60000);
    periodo = "Terminado";
  } else {
    const ms = msDecorridos();
    texto = mmss(minutoBase() * 60000 + ms);
    compensacao = ms > dur * 60000;
    periodo = r.periodo === 1 ? "1ª parte" : "2ª parte";
    if (!r.aCorrer) periodo += ms ? " · em pausa" : " · por começar";
  }
  relogioEl.textContent = texto;
  relogioEl.classList.toggle("compensacao", compensacao);
  relogioEl.classList.toggle("parado", !r.aCorrer);
  periodoEl.textContent = periodo;
}

function botaoControlo(texto, classe, acao, titulo) {
  const b = el("button", { type: "button", class: `btn ${classe} pequeno`, title: titulo || texto }, texto);
  b.addEventListener("click", acao);
  return b;
}

async function mudarRelogio(novo) {
  jogo.relogio = novo;
  desenharRelogio();
  desenharControlos();
  await guardarRelogio(jogo.game_id, novo);
}

function arrancar() {
  return mudarRelogio({ ...jogo.relogio, aCorrer: true, inicioMs: Date.now() });
}

function pausar() {
  return mudarRelogio({ ...jogo.relogio, aCorrer: false, inicioMs: null, acumulado: msDecorridos() });
}

async function intervalo() {
  const min = minutoAtual();
  await mudarRelogio({ periodo: "intervalo", aCorrer: false, inicioMs: null, acumulado: 0 });
  await adicionarEvento({ id_jogo: jogo.game_id, tipo: "intervalo", ...min });
  recarregar();
}

function segundaParte() {
  return mudarRelogio({ periodo: 2, aCorrer: true, inicioMs: Date.now(), acumulado: 0 });
}

function desenharControlos() {
  const r = jogo.relogio;
  if (!ao_vivo() || !r) {
    controlos.replaceChildren();
    return;
  }
  const botoes = [];
  if (r.manual) {
    // Intervalo: só um, com o minuto (e o segundo) escrito à mão, como os outros eventos.
    const temIntervalo = eventos.some((e) => e.tipo === "intervalo");
    controlos.replaceChildren(
      ...(temIntervalo ? [] : [botaoControlo("Intervalo", "secundario", () => registar("intervalo", null), "Registar o fim da 1.ª parte")]),
      botaoControlo("Terminar o registo", "primario", abrirFim, "Acabar de registar este jogo")
    );
    return;
  }
  if (r.periodo === "intervalo") {
    botoes.push(botaoControlo("▶ Começar 2ª parte", "primario", segundaParte));
    botoes.push(botaoControlo("Fim de jogo", "secundario", abrirFim));
  } else {
    if (r.aCorrer) botoes.push(botaoControlo("❚❚ Pausa", "secundario", pausar));
    else if (r.acumulado === 0) botoes.push(botaoControlo(r.periodo === 1 ? "▶ Começar jogo" : "▶ Começar 2ª parte", "primario", arrancar));
    else botoes.push(botaoControlo("▶ Retomar", "primario", arrancar));
    if (r.periodo === 1) botoes.push(botaoControlo("Intervalo", "secundario", intervalo, "Acabar a 1ª parte"));
    else botoes.push(botaoControlo("Fim de jogo", "secundario", abrirFim));
  }
  controlos.replaceChildren(...botoes);
}

// ---------- Quem está em campo ----------

function nomeJogador(id) {
  if (id == null) return null;
  const j = jogadores.get(id);
  return j ? nomeMostrado(j) : "Jogador removido";
}

// Percorre os eventos pela ordem em que foram registados.
function onze(min = null) {
  const emCampo = new Map(); // id -> posição
  const expulsos = new Set();
  const amarelos = new Map(); // id -> nº de amarelos
  const convocados = new Set(); // titulares, suplentes e quem entrou
  let temSuplentes = false;
  const ordem = eventos.filter(ateMinuto(min)).sort(ordemTempo);
  for (const ev of ordem) {
    if (ev.equipa !== "nossa") continue;
    if (ev.tipo === "titular" && ev.participante1 != null) {
      emCampo.set(ev.participante1, ev.posicao);
      convocados.add(ev.participante1);
    } else if (ev.tipo === "suplente" && ev.participante1 != null) {
      convocados.add(ev.participante1);
      temSuplentes = true;
    } else if (ev.tipo === "substituicao") {
      const pos = emCampo.get(ev.participante1) ?? ev.posicao;
      if (ev.participante1 != null) emCampo.delete(ev.participante1);
      if (ev.participante2 != null) {
        emCampo.set(ev.participante2, pos);
        convocados.add(ev.participante2);
      }
    } else if (ev.tipo === "encarnado" && ev.participante1 != null) {
      emCampo.delete(ev.participante1);
      expulsos.add(ev.participante1);
    } else if (ev.tipo === "amarelo" && ev.participante1 != null) {
      amarelos.set(ev.participante1, (amarelos.get(ev.participante1) || 0) + 1);
    }
  }
  // O banco são os suplentes convocados (e quem já saiu). Jogos sem suplentes registados usam o plantel todo.
  const banco = [...jogadores.values()].filter(
    (j) => !emCampo.has(j.id_jogador) && !expulsos.has(j.id_jogador) && (!temSuplentes || convocados.has(j.id_jogador))
  );
  return { emCampo, banco, expulsos, amarelos };
}

// O que aconteceu a cada jogador nosso: quando entrou ou saiu (e com quem trocou) e os cartões.
function historias() {
  const h = new Map();
  const de = (id) => {
    if (!h.has(id)) h.set(id, { saidas: [], entradas: [], amarelos: 0, vermelho: null, golos: 0, assistencias: 0 });
    return h.get(id);
  };
  const ordem = [...eventos].sort(ordemTempo);
  for (const ev of ordem) {
    if (ev.equipa !== "nossa") continue;
    const min = textoMinuto(ev);
    if (ev.tipo === "substituicao") {
      if (ev.participante1 != null) de(ev.participante1).saidas.push({ min, outro: ev.participante2 });
      if (ev.participante2 != null) de(ev.participante2).entradas.push({ min, outro: ev.participante1 });
    } else if (ev.tipo === "amarelo" && ev.participante1 != null) de(ev.participante1).amarelos++;
    else if (ev.tipo === "encarnado" && ev.participante1 != null) de(ev.participante1).vermelho = min || "?";
    else if (ev.tipo === "golo" || (ev.tipo === "penalti" && ev.resultado === "golo")) {
      if (ev.participante1 != null) de(ev.participante1).golos++;
      if (ev.tipo === "golo" && ev.participante2 != null) de(ev.participante2).assistencias++;
    }
  }
  return h;
}

// Símbolos no canto superior direito do jogador: substituição, cartões e expulsão.
function simbolosJogador(id, h, mostrarEntrada = false) {
  const x = h.get(id);
  if (!x) return [];
  const sim = [];
  if (mostrarEntrada) {
    for (const e of x.entradas) {
      sim.push(el("span", { class: "sim entrou", title: t("Entrou") + (e.min ? t(" aos {x}", { x: e.min }) : "") + (e.outro != null ? t(" para o lugar de {x}", { x: nomeJogador(e.outro) }) : "") }, `▲${e.min ? " " + e.min : ""}`));
    }
  }
  for (const s of x.saidas) {
    sim.push(el("span", { class: "sim saiu", title: t("Saiu") + (s.min ? t(" aos {x}", { x: s.min }) : "") + (s.outro != null ? t("; entrou {x}", { x: nomeJogador(s.outro) }) : "") }, `▼${s.min ? " " + s.min : ""}`));
  }
  if (x.amarelos && !x.vermelho) sim.push(el("span", { class: "cartao-mini amarelo", title: "Amarelo" }));
  if (x.vermelho) {
    if (x.amarelos >= 2) sim.push(el("span", { class: "cartao-mini amarelo", title: "Segundo amarelo" }));
    sim.push(el("span", { class: "cartao-mini encarnado", title: t("Expulso") + (x.vermelho !== "?" ? t(" aos {x}", { x: x.vermelho }) : "") }));
  }
  return sim;
}

// Golos e assistências, no canto superior esquerdo do jogador.
function simbolosAtaque(id, h) {
  const x = h.get(id);
  if (!x) return [];
  const sim = [];
  if (x.golos) {
    sim.push(el("span", { class: "sim golo", title: `${x.golos} ${x.golos === 1 ? "golo" : "golos"}` }, el("img", { src: "icons/eventos/golo.png", alt: "" }), x.golos > 1 ? el("b", {}, `${x.golos}`) : null));
  }
  if (x.assistencias) {
    const n = x.assistencias;
    sim.push(el("span", { class: "sim assist", title: `${n} ${n === 1 ? "assistência" : "assistências"}` }, "A", n > 1 ? el("b", {}, `${n}`) : null));
  }
  return sim;
}

function linhaBanco(j, h) {
  const x = h.get(j.id_jogador);
  return el(
    "li",
    { class: `linha-onze${x?.entradas.length ? " entrou" : ""}${x?.vermelho ? " expulso" : ""}` },
    camisolaJogador(equipa, j),
    el("span", { class: "nome-onze" }, nomeMostrado(j)),
    el("span", { class: "simbolos-banco" }, ...simbolosAtaque(j.id_jogador, h), ...simbolosJogador(j.id_jogador, h, true))
  );
}

// Fase mostrada no campo do onze: com bola ou sem bola.
let faseOnze = "com";
for (const b of document.querySelectorAll("[data-fase-jogo]"))
  b.addEventListener("click", () => {
    faseOnze = b.dataset.faseJogo;
    for (const o of document.querySelectorAll("[data-fase-jogo]")) {
      o.classList.toggle("ativa", o === b);
      o.setAttribute("aria-selected", String(o === b));
    }
    desenharOnze();
  });

// O campo mostra sempre o onze inicial; as substituições e expulsões aparecem como símbolos.
function desenharOnze() {
  const painel = $("painel-onze");
  const semOnze = jogo.modo !== "detalhado";
  painel.hidden = semOnze;
  $("grelha-jogo").classList.toggle("sem-onze", semOnze);
  document.querySelector('.aba-jogo[data-aba="onze"]').hidden = semOnze;
  if (semOnze) return;
  const h = historias();
  const titulares = eventos.filter((ev) => ev.tipo === "titular" && ev.equipa === "nossa").sort((a, b) => a.id_evento - b.id_evento);
  const naFase =
    faseOnze === "sem"
      ? titulares.map((t) => {
          const n = t.lugar_sem_bola ?? t.lugar;
          return { ...t, lugar: n, posicao: (n != null && lugarNum(n)?.pos) || t.posicao };
        })
      : titulares;
  const lugares = lugaresTitulares(naFase, jogadores);
  $("titulo-onze").textContent = `Onze inicial (${lugares.length})`;
  const comLugar = titulares.filter((t) => t.lugar != null);
  $("nome-tatica-jogo").textContent = comLugar.length
    ? `${t("Tática:")} ${nomeTatica(comLugar.map((t) => ({ com: t.lugar, sem: t.lugar_sem_bola ?? t.lugar })), listarTaticasPerfil())}`
    : "";
  document.querySelector(".abas-onze-jogo").hidden = !comLugar.length;
  emCampoEl.replaceChildren(
    campoOnze(lugares, {
      equipa,
      simbolos: (l) => simbolosJogador(l.jogador.id_jogador, h),
      simbolosEsq: (l) => simbolosAtaque(l.jogador.id_jogador, h),
    })
  );

  // Suplentes: os convocados para o banco e quem entrou (primeiro quem entrou).
  const idsTitulares = new Set(titulares.map((t) => t.participante1));
  const ids = new Set();
  for (const ev of eventos) {
    if (ev.equipa !== "nossa") continue;
    if (ev.tipo === "suplente" && ev.participante1 != null) ids.add(ev.participante1);
    if (ev.tipo === "substituicao" && ev.participante2 != null) ids.add(ev.participante2);
  }
  const suplentes = [...ids]
    .filter((id) => !idsTitulares.has(id))
    .map((id) => jogadores.get(id))
    .filter(Boolean)
    .sort((a, b) => (h.get(b.id_jogador)?.entradas.length ? 1 : 0) - (h.get(a.id_jogador)?.entradas.length ? 1 : 0) || (a.numero ?? 999) - (b.numero ?? 999));
  bancoEl.replaceChildren(...suplentes.map((j) => linhaBanco(j, h)));
  $("bloco-banco").hidden = !suplentes.length;
}

// ---------- Marcador ----------

// Cada lado do marcador: emblema e nome junto ao resultado, marcadores por fora.
function ladoPlacar(nome, cor1, cor2, alinhamento) {
  return [
    el("span", { class: `margem-placar ${alinhamento}` }),
    el(
      "div",
      { class: `lado-placar ${alinhamento}` },
      el("span", { class: "emblema grande", "--cor1": cor1, "--cor2": cor2, "aria-hidden": "true" }),
      el("span", { class: "nome-placar" }, nome)
    ),
  ];
}

function desenharPlacar() {
  const nos = { nome: equipa.nome_equipa, cor1: equipa.cor_principal, cor2: equipa.cor_secundaria, golos: jogo.golos_nossos, pen: jogo.penaltis_nossos, lado: "nossa" };
  const adv = { nome: jogo.nome_adversario, cor1: jogo.cor_principal_adversario, cor2: jogo.cor_secundaria_adversario, golos: jogo.golos_adversario, pen: jogo.penaltis_adversario, lado: "adversario" };
  const [esq, dir] = jogo.local === "fora" ? [adv, nos] : [nos, adv];
  cabecalho.style.setProperty("--cor-esq", esq.cor1);
  cabecalho.style.setProperty("--cor-dir", dir.cor1);
  cabecalho.style.setProperty("--texto-esq", corTexto(esq.cor1));
  cabecalho.style.setProperty("--texto-dir", corTexto(dir.cor1));
  cabecalho.classList.toggle("terminado", !ao_vivo());
  const [marcEsq, ladoEsq] = ladoPlacar(esq.nome, esq.cor1, esq.cor2, "esq");
  const [marcDir, ladoDir] = ladoPlacar(dir.nome, dir.cor1, dir.cor2, "dir");
  placar.replaceChildren(
    marcEsq,
    ladoEsq,
    el(
      "div",
      { class: "resultado-placar" },
      el("span", { class: "golos-placar" }, `${esq.golos}`),
      el("span", { class: "traco" }, "–"),
      el("span", { class: "golos-placar" }, `${dir.golos}`),
      jogo.penaltis_nossos != null ? el("span", { class: "gp" }, `g.p. ${esq.pen}–${dir.pen}`) : null
    ),
    ladoDir,
    marcDir
  );
  const d = formatarData(jogo.data);
  const LOCAIS = { casa: "Casa", fora: "Fora", neutro: "Campo neutro" };
  $("meta-jogo").textContent = `${jogo.competicao} · ${d.dia} ${d.mes} ${d.ano} · ${t(LOCAIS[jogo.local])}${ao_vivo() ? "" : " · " + t("Terminado")}`;
}

// ---------- Estatísticas ----------

function desenharEstatisticas() {
  const conta = (lado, f) => eventos.filter((ev) => ev.equipa === lado && f(ev)).length;
  const linhas = [
    ["Golos", (l) => (l === "nossa" ? jogo.golos_nossos : jogo.golos_adversario)],
    ["Remates", (l) => conta(l, eRemate)],
    ["Remates à baliza", (l) => conta(l, eRemateBaliza)],
    ["Penáltis", (l) => conta(l, (ev) => ev.tipo === "penalti")],
    ["Cantos", (l) => conta(l, (ev) => ev.tipo === "canto")],
    ["Faltas", (l) => conta(l, (ev) => ev.tipo === "falta")],
    ["Amarelos", (l) => conta(l, (ev) => ev.tipo === "amarelo")],
    ["Vermelhos", (l) => conta(l, (ev) => ev.tipo === "encarnado")],
    ["Substituições", (l) => conta(l, (ev) => ev.tipo === "substituicao")],
  ];
  estatisticas.style.setProperty("--cor-nossa", equipa.cor_principal);
  estatisticas.style.setProperty("--cor-adv", jogo.cor_principal_adversario);
  estatisticas.replaceChildren(
    el(
      "div",
      { class: "linha-estat cabecalho-estat" },
      el("span", { class: "valor-estat" }, equipa.nome_equipa),
      el("span"),
      el("span", { class: "valor-estat dir" }, jogo.nome_adversario)
    ),
    ...linhas.map(([nome, valor]) => {
      const a = valor("nossa");
      const b = valor("adversario");
      const total = a + b;
      const pa = total ? (a / total) * 100 : 50;
      return el(
        "div",
        { class: "linha-estat" },
        el("span", { class: "valor-estat" }, `${a}`),
        el("span", { class: "nome-estat" }, nome),
        el("span", { class: "valor-estat dir" }, `${b}`),
        el(
          "div",
          { class: `barra-estat${total ? "" : " vazia"}` },
          el("span", { class: "parte-nossa", "--p": `${pa}%` }),
          el("span", { class: "parte-adv", "--p": `${100 - pa}%` })
        )
      );
    })
  );
}

// ---------- Cronologia ----------

function textoEvento(ev) {
  const nossa = ev.equipa === "nossa";
  const nomeEquipa = nossa ? equipa.nome_equipa : jogo.nome_adversario;
  const p1 = nossa ? nomeJogador(ev.participante1) : null;
  const p2 = nomeJogador(ev.participante2);
  const sec = (t) => el("span", { class: "secundario" }, t);
  switch (ev.tipo) {
    case "golo":
      return [el("strong", {}, p1 ? t("Golo! {x}", { x: p1 }) : `${t("Golo")} · ${nomeEquipa}`), nossa && p2 ? sec(t("Assistência: {x}", { x: p2 })) : null];
    case "autogolo":
      return [el("strong", {}, p1 ? t("Autogolo de {x}", { x: p1 }) : t("Autogolo")), sec(t("{x} marca na própria baliza", { x: nomeEquipa }))];
    case "substituicao":
      if (!nossa) return [`${t("Substituição")} · ${nomeEquipa}`];
      return [
        el("span", { class: "entra" }, `▲ ${p2 || "?"}`),
        el("span", { class: "sai" }, `▼ ${p1 || "?"}`),
      ];
    case "falta":
      if (nossa) return [p1 ? t("Falta de {x}", { x: p1 }) : `${t("Falta")} · ${nomeEquipa}`];
      return [`Falta · ${nomeEquipa}`, p2 ? sec(`sobre ${p2}`) : null];
    case "penalti": {
      const res = { golo: "Penálti marcado", falhado: "Penálti falhado", defendido: "Penálti defendido" }[ev.resultado] || "Penálti";
      const titulo = `${t(res)}${nossa && p1 ? " · " + p1 : nossa ? "" : " · " + nomeEquipa}`;
      return [
        ev.resultado === "golo" ? el("strong", {}, titulo) : titulo,
        p2 ? sec(t(nossa ? "sofrido por {x}" : "cometido por {x}", { x: p2 })) : null,
      ];
    }
    case "remate": {
      const onde = ev.resultado === "baliza" ? "Remate à baliza" : ev.resultado === "fora" ? "Remate para fora" : "Remate";
      return [`${t(onde)} · ${p1 || nomeEquipa}`];
    }
    case "momento":
      return [el("strong", {}, `${t("Momento")}${ev.equipa === "adversario" ? " · " + nomeEquipa : ""}`), ev.descricao ? el("span", { class: "secundario descricao-momento" }, ev.descricao) : null];
    case "intervalo":
    case "fim_jogo":
      return [el("strong", {}, TIPOS[ev.tipo].nome)];
    default: {
      const nome = t(`${TIPOS[ev.tipo].nome}@evento`);
      return [`${nome} · ${p1 || nomeEquipa}`];
    }
  }
}

function desenharCronologia() {
  let lista = eventos.filter((ev) => ev.tipo !== "titular" && ev.tipo !== "suplente");
  // Depois do jogo, a cronologia mostra só o essencial: golos, penáltis e cartões.
  if (!ao_vivo()) lista = lista.filter((ev) => ["golo", "autogolo", "penalti", "amarelo", "encarnado", "substituicao", "intervalo", "fim_jogo", "momento"].includes(ev.tipo));
  // Ao vivo, o evento mais recente aparece em cima. No registo depois do jogo, pela ordem do jogo.
  if (ao_vivo() && !manual()) lista = [...lista].reverse();
  estadoCronologia.hidden = lista.length > 0;
  estadoCronologia.textContent = ao_vivo()
    ? manual()
      ? "Ainda não há eventos. Usa os botões acima para registar o que aconteceu no jogo, com o minuto de cada um."
      : "Ainda não há eventos. Usa os botões acima para registar."
    : "Sem eventos registados.";
  cronologia.style.setProperty("--cor-nossa", equipa.cor_principal);
  cronologia.style.setProperty("--cor-adv", jogo.cor_principal_adversario);
  cronologia.replaceChildren(
    ...lista.map((ev) => {
      const divisor = ev.tipo === "intervalo" || ev.tipo === "fim_jogo";
      const apagar = ao_vivo()
        ? el("button", { type: "button", class: "apagar-evento", title: "Apagar evento", "aria-label": "Apagar evento" }, "×")
        : null;
      apagar?.addEventListener("click", async () => {
        await apagarEvento(ev.id_evento);
        recarregar();
      });
      return el(
        "li",
        { class: `evento ${divisor ? "divisor" : ev.equipa || ""} tipo-${ev.tipo}${ev.tipo === "penalti" && ev.resultado === "golo" ? " tipo-golo" : ""}` },
        el("span", { class: "minuto-evento-txt" }, textoMinuto(ev) || "–"),
        iconeEvento(ev.tipo, ev.resultado),
        el("span", { class: "texto-evento" }, ...textoEvento(ev)),
        apagar
      );
    })
  );
}

// ---------- Botões de eventos ----------

// O autogolo regista-se dentro do golo ("Que golo foi?"): o golo de uma coluna é sempre a favor dessa equipa.
const BOTOES = ["golo", "remate", "canto", "falta", "amarelo", "encarnado", "substituicao", "penalti", "momento"];

function desenharBotoes() {
  painelAcoes.hidden = !ao_vivo();
  if (painelAcoes.hidden) return;
  $("dica-jogo").textContent = manual()
    ? "Escreve o minuto de cada evento. A lista de jogadores mostra quem estava em campo nesse minuto."
    : "Os eventos ficam no minuto do cronómetro. Podes mudar o minuto antes de escolher o jogador.";
  $("nome-acoes-nossa").textContent = equipa.nome_equipa;
  $("nome-acoes-adv").textContent = jogo.nome_adversario;
  for (const coluna of painelAcoes.querySelectorAll(".coluna-acoes")) {
    const lado = coluna.dataset.equipa;
    coluna.style.setProperty("--cor", lado === "nossa" ? equipa.cor_principal : jogo.cor_principal_adversario);
    coluna.querySelector(".botoes-eventos").replaceChildren(
      ...BOTOES.map((tipo) => {
        const b = el(
          "button",
          { type: "button", class: `botao-evento tipo-${tipo}`, title: `${t(TIPOS[tipo].nome)} · ${lado === "nossa" ? equipa.nome_equipa : jogo.nome_adversario}` },
          iconeEvento(tipo),
          el("span", {}, tipo === "substituicao" ? "Subst." : TIPOS[tipo].nome)
        );
        b.addEventListener("click", () => registar(tipo, lado));
        return b;
      })
    );
  }
}

// Perguntas a fazer para cada evento (só os jogadores do nosso plantel são conhecidos).
function passosEvento(tipo, lado, min = null) {
  const { emCampo, banco } = onze(min);
  const emCampoJ = [...emCampo.keys()].map((id) => jogadores.get(id)).filter(Boolean);
  const todos = [...emCampoJ, ...banco];
  // Penálti: primeiro o resultado (golo, falhado, defendido).
  const resultado = {
    campo: "resultado",
    pergunta: "Como acabou o penálti?",
    textos: Object.entries(RESULTADOS_PENALTI).map(([valor, texto]) => ({ valor, texto })),
  };
  // Remate: primeiro se foi à baliza ou para fora.
  const alvo = {
    campo: "resultado",
    pergunta: "O remate foi à baliza?",
    textos: Object.entries(RESULTADOS_REMATE).map(([valor, texto]) => ({ valor, texto })),
  };
  if (tipo === "momento") return [PASSO_MOMENTO];
  if (tipo === "intervalo") return [];
  if (lado === "adversario") {
    if (tipo === "golo") return [PASSO_GOLO];
    if (tipo === "falta") return [{ campo: "participante2", pergunta: "Quem sofreu a falta?", opcoes: emCampoJ, saltar: "Não sei" }];
    if (tipo === "penalti") return [resultado, { campo: "participante2", pergunta: "Quem cometeu o penálti?", opcoes: emCampoJ, saltar: "Não sei" }];
    if (tipo === "remate") return [alvo];
    return [];
  }
  const p = (pergunta, opcoes, saltar = "Não sei", campo = "participante1") => ({ campo, pergunta, opcoes, saltar });
  switch (tipo) {
    case "golo":
      return [PASSO_GOLO, p("Quem marcou?", emCampoJ), { ...p("Quem fez a assistência?", emCampoJ, "Sem assistência", "participante2"), excluir: "participante1" }];
    case "autogolo":
      return [p("Quem marcou na própria baliza?", emCampoJ)];
    case "remate":
      return [alvo, p("Quem rematou?", emCampoJ)];
    case "canto":
      return [p("Quem marcou o canto?", emCampoJ)];
    case "falta":
      return [p("Quem fez a falta?", emCampoJ)];
    case "amarelo":
    case "encarnado":
      return [p("Quem viu o cartão?", todos)];
    case "substituicao":
      return [p("Quem sai?", emCampoJ), p("Quem entra?", banco, "Não sei", "participante2")];
    case "penalti":
      return [resultado, p("Quem bateu o penálti?", emCampoJ), { ...p("Quem sofreu a falta?", emCampoJ, "Não sei", "participante2"), excluir: "participante1" }];
    default:
      return [];
  }
}

const dialogoEvento = $("dialogo-evento");
const inputMinuto = $("evento-minuto");
const escolhas = $("escolhas-evento");
const btnSaltar = $("btn-saltar-evento");
const erroEvento = $("erro-evento");
let pedido = null; // { tipo, lado, passos, indice, valores }

// No jogo "in depth" há sempre a janela, para escrever o minuto (mesmo nos eventos sem perguntas).
const PASSO_SO_MINUTO = { campo: "_", pergunta: "Em que minuto?", textos: [{ valor: null, texto: "Registar" }] };
// Golo: primeiro o tipo. Um autogolo a favor desta equipa é marcado pela outra (na própria baliza).
const PASSO_GOLO = { campo: "_golo", pergunta: "Que golo foi?", textos: [{ valor: "golo", texto: "Golo" }, { valor: "autogolo", texto: "Autogolo" }] };
// Momento: um lance para rever no vídeo, com uma descrição curta.
const PASSO_MOMENTO = { campo: "descricao", pergunta: "O que aconteceu? (curto, para encontrares no vídeo)", entrada: true };
const inputSegundo = $("evento-segundo");

// Os passos do pedido (no "in depth" mudam com o minuto escrito: quem estava em campo).
function calcularPassos(p, min) {
  let passos = passosEvento(p.tipo, p.lado, min);
  // Autogolo escolhido no passo "Que golo foi?": esse passo fica para trás e seguem os do autogolo.
  if (p.viaGolo) passos = [PASSO_GOLO, ...passos];
  if (!passos.length && manual()) passos = [PASSO_SO_MINUTO];
  return passos;
}

function tituloPedido(p) {
  const nome = p.lado == null ? "" : ` · ${p.lado === "nossa" ? equipa.nome_equipa : jogo.nome_adversario}`;
  return `${t(TIPOS[p.tipo].nome)}${nome}`;
}

async function registar(tipo, lado) {
  let min = manual() ? { minuto: ultimoMinutoManual?.minuto ?? null, minuto_extra: ultimoMinutoManual?.minuto_extra ?? null } : minutoAtual();
  if (manual() && tipo === "intervalo") min = { minuto: jogo.duracao_parte, minuto_extra: null };
  pedido = { tipo, lado, indice: 0, valores: {}, min };
  pedido.passos = calcularPassos(pedido, manual() ? min : null);
  if (!pedido.passos.length) {
    pedido = null;
    await gravar({ tipo, equipa: lado, ...min });
    return;
  }
  $("titulo-evento").textContent = tituloPedido(pedido);
  inputMinuto.value = min.minuto == null ? "" : textoMinuto(min).replace("'", "");
  inputSegundo.value = min.segundo == null ? "" : String(min.segundo).padStart(2, "0");
  minutoListado = min.minuto != null ? `${min.minuto}+${min.minuto_extra ?? 0}` : "";
  erroEvento.hidden = true;
  mostrarPasso();
  dialogoEvento.showModal();
}

function mostrarPasso() {
  // "In depth": os jogadores a escolher são os que estavam em campo no minuto escrito.
  if (manual()) {
    const min = lerMinuto(inputMinuto.value);
    pedido.passos = calcularPassos(pedido, min?.minuto != null ? min : null);
  }
  const passo = pedido.passos[pedido.indice];
  $("pergunta-evento").textContent = passo.pergunta;
  if (passo.entrada) {
    const entrada = el("input", { type: "text", maxLength: 140, placeholder: t("Ex.: Pressão alta que deu o golo"), autocomplete: "off" });
    const contador = el("span", { class: "contador" }, "0/140");
    entrada.addEventListener("input", () => (contador.textContent = `${entrada.value.length}/140`));
    const registarBtn = el("button", { type: "button", class: "btn primario" }, t("Registar"));
    const enviar = () => escolher(entrada.value.trim() || null);
    registarBtn.addEventListener("click", enviar);
    entrada.addEventListener("keydown", (e) => e.key === "Enter" && (e.preventDefault(), enviar()));
    escolhas.replaceChildren(el("div", { class: "entrada-momento" }, entrada, contador, registarBtn));
    btnSaltar.hidden = true;
    setTimeout(() => entrada.focus(), 0);
    return;
  }
  if (passo.textos) {
    escolhas.replaceChildren(
      ...passo.textos.map(({ valor, texto }) => {
        const b = el("button", { type: "button", class: `escolha-jogador escolha-texto resultado-${valor}` }, texto);
        b.addEventListener("click", () => escolher(valor));
        return b;
      })
    );
    btnSaltar.hidden = true;
    return;
  }
  const excluir = passo.excluir ? pedido.valores[passo.excluir] : null;
  const opcoes = passo.opcoes
    .filter((j) => j.id_jogador !== excluir)
    .sort((a, b) => (a.numero ?? 999) - (b.numero ?? 999));
  escolhas.replaceChildren(
    ...opcoes.map((j) => {
      const b = el(
        "button",
        { type: "button", class: "escolha-jogador" },
        camisolaJogador(equipa, j),
        el("span", { class: "nome-escolha" }, nomeMostrado(j))
      );
      b.addEventListener("click", () => escolher(j.id_jogador));
      return b;
    })
  );
  if (!opcoes.length) escolhas.append(el("p", { class: "nota" }, "Não há jogadores para escolher."));
  btnSaltar.hidden = !passo.saltar;
  btnSaltar.textContent = passo.saltar || "";
}

async function escolher(valor) {
  const min = lerMinuto(inputMinuto.value);
  if (!min || min.minuto == null) {
    erroEvento.textContent = "Escreve o minuto (ex.: 23 ou 45+2).";
    erroEvento.hidden = false;
    inputMinuto.focus();
    return;
  }
  const seg = inputSegundo.value.trim();
  const segundo = seg === "" ? null : /^\d{1,2}$/.test(seg) && Number(seg) < 60 ? Number(seg) : undefined;
  if (segundo === undefined) {
    erroEvento.textContent = t("Os segundos vão de 0 a 59.");
    erroEvento.hidden = false;
    inputSegundo.focus();
    return;
  }
  const passo = pedido.passos[pedido.indice];
  pedido.valores[passo.campo] = valor;
  pedido.indice++;
  // "Que golo foi?" → autogolo: passa a ser um autogolo da outra equipa (a favor desta).
  if (passo === PASSO_GOLO) {
    delete pedido.valores._golo;
    if (valor === "autogolo") {
      pedido.tipo = "autogolo";
      pedido.lado = pedido.lado === "nossa" ? "adversario" : "nossa";
      pedido.viaGolo = true;
      $("titulo-evento").textContent = tituloPedido(pedido);
    }
    pedido.passos = calcularPassos(pedido, manual() ? min : null);
  }
  if (pedido.indice < pedido.passos.length) {
    mostrarPasso();
    return;
  }
  const { tipo, lado, valores } = pedido;
  delete valores._;
  dialogoEvento.close();
  pedido = null;
  if (manual()) ultimoMinutoManual = min;
  await gravar({ tipo, equipa: lado, ...valores, ...min, segundo });
}

btnSaltar.addEventListener("click", () => escolher(null));
// "In depth": ao escrever o minuto, a lista passa a ter quem estava em campo nesse minuto
// (enquanto se escreve, para não mudar a lista no momento em que se toca num jogador).
let minutoListado = "";
inputMinuto.addEventListener("input", () => {
  if (!pedido || !manual()) return;
  const min = lerMinuto(inputMinuto.value);
  const chave = min?.minuto != null ? `${min.minuto}+${min.minuto_extra ?? 0}` : "";
  if (chave === minutoListado) return;
  minutoListado = chave;
  mostrarPasso();
});
$("btn-cancelar-evento").addEventListener("click", () => dialogoEvento.close());
$("form-evento").addEventListener("submit", (e) => e.preventDefault());

async function gravar(ev) {
  ev.id_jogo = jogo.game_id;
  if (ev.tipo === "substituicao" && ev.participante1 != null) {
    ev.posicao = onze(manual() ? ev : null).emCampo.get(ev.participante1) || null;
  }
  await adicionarEvento(ev);
  // Segundo amarelo: o jogador é expulso.
  if (ev.tipo === "amarelo" && ev.equipa === "nossa" && ev.participante1 != null) {
    const amarelos = listarEventos(jogo.game_id).filter(
      (e) => e.tipo === "amarelo" && e.equipa === "nossa" && e.participante1 === ev.participante1
    ).length;
    if (amarelos === 2) {
      await adicionarEvento({ ...ev, tipo: "encarnado", participante2: null });
    }
  }
  recarregar();
}

// ---------- Fim de jogo ----------

const dialogoFim = $("dialogo-fim");
const fimComPen = $("fim-com-penaltis");

function abrirFim() {
  const empate = jogo.golos_nossos === jogo.golos_adversario;
  $("form-fim").reset();
  $("texto-fim").textContent = t("Resultado: {x}. Depois de terminar já não dá para registar eventos.", { x: `${equipa.nome_equipa} ${jogo.golos_nossos}–${jogo.golos_adversario} ${jogo.nome_adversario}` });
  $("bloco-penaltis-fim").hidden = !empate;
  $("campos-penaltis-fim").hidden = true;
  $("erro-fim").hidden = true;
  dialogoFim.showModal();
}

fimComPen.addEventListener("change", () => ($("campos-penaltis-fim").hidden = !fimComPen.checked));
$("btn-cancelar-fim").addEventListener("click", () => dialogoFim.close());
$("form-fim").addEventListener("submit", async (e) => {
  e.preventDefault();
  const empate = jogo.golos_nossos === jogo.golos_adversario;
  let pen = {};
  if (empate && fimComPen.checked) {
    const n = (id) => Math.max(0, parseInt($(id).value, 10) || 0);
    pen = { penaltis_nossos: n("fim-pen-nossos"), penaltis_adversario: n("fim-pen-adv") };
    if (pen.penaltis_nossos === pen.penaltis_adversario) {
      $("erro-fim").textContent = "Nos penáltis tem de haver um vencedor.";
      $("erro-fim").hidden = false;
      return;
    }
  }
  const min = minutoAtual();
  if (manual()) {
    // O fim fica depois do último evento registado (pode haver compensação).
    const ultimo = [...eventos].sort(ordemTempo).pop();
    if (ultimo && ordemTempo(ultimo, { ...min, id_evento: Infinity }) > 0) Object.assign(min, { minuto: ultimo.minuto, minuto_extra: ultimo.minuto_extra });
  }
  await adicionarEvento({ id_jogo: jogo.game_id, tipo: "fim_jogo", ...min });
  await guardarRelogio(jogo.game_id, { periodo: "fim", aCorrer: false, inicioMs: null, acumulado: 0 });
  await terminarJogo(jogo.game_id, pen);
  dialogoFim.close();
  recarregar();
});

// ---------- Separadores (só no telemóvel) ----------

function mostrarAba(aba) {
  for (const b of document.querySelectorAll(".aba-jogo")) {
    const ativa = b.dataset.aba === aba;
    b.classList.toggle("ativa", ativa);
    b.setAttribute("aria-selected", ativa);
  }
  $("grelha-jogo").dataset.aba = aba;
}
for (const b of document.querySelectorAll(".aba-jogo")) b.addEventListener("click", () => mostrarAba(b.dataset.aba));

// ---------- Ecrã ----------

$("btn-apagar-jogo").addEventListener("click", async () => {
  if (!confirm(t("Apagar o jogo contra {x}? Os eventos do jogo também são apagados.", { x: jogo.nome_adversario }))) return;
  const team_id = jogo.team_id;
  await apagarJogo(jogo.game_id);
  // Os vídeos do jogo (análise de vídeo, só no PC) também saem.
  apagarVideosJogo(jogo.game_id).catch((e) => console.warn("Vídeos:", e));
  location.hash = `#/equipa/${team_id}`;
});

function recarregar() {
  jogo = obterJogo(jogo.game_id);
  eventos = listarEventos(jogo.game_id);
  desenharTudo();
}

function desenharTudo() {
  desenharPlacar();
  desenharRelogio();
  desenharControlos();
  desenharBotoes();
  desenharCronologia();
  desenharEstatisticas();
  desenharOnze();
}

export function mostrarJogo(game_id) {
  sairJogo();
  ultimoMinutoManual = null;
  jogo = obterJogo(game_id);
  if (!jogo) {
    location.hash = "#/";
    return;
  }
  equipa = obterEquipa(jogo.team_id);
  jogadores = new Map(listarJogadores(jogo.team_id).map((j) => [j.id_jogador, j]));
  eventos = listarEventos(game_id);
  $("voltar-jogo").href = `#/equipa/${jogo.team_id}`;
  mostrarAba("cronologia");
  document.title = `${equipa.nome_equipa} – ${jogo.nome_adversario} · FutTrack`;
  desenharTudo();
  temporizador = setInterval(() => {
    if (jogo && ao_vivo()) desenharRelogio();
  }, 250);
}

export function sairJogo() {
  clearInterval(temporizador);
  temporizador = null;
  if (dialogoEvento.open) dialogoEvento.close();
  if (dialogoFim.open) dialogoFim.close();
}
