// Separador "Análise de vídeo" da equipa: os jogos com e sem vídeo, associar vídeos a um jogo
// (1.ª e 2.ª parte, copiados para a pasta da app) e o leitor, com a cronologia ao lado para saltar
// para cada lance. Só funciona na app de Windows; no browser aparece um aviso para instalar a app
// e na app de Android o separador nem aparece (ver vista-equipa.js).
import { el, formatarData } from "./util.js";
import { listarJogos, listarEventos, listarJogadores, obterJogo } from "./db.js";
import { TIPOS, iconeEvento, textoMinuto } from "./eventos.js";
import { nomeMostrado } from "./vista-plantel.js";
import { plataforma } from "./armazenamento.js";
import { t } from "./i18n.js";
import * as V from "./videos.js";

const $ = (id) => document.getElementById(id);
const secao = $("secao-video");
const blocoInstalar = $("video-instalar");
const blocoJogos = $("video-jogos");
const listaEl = $("lista-video");
const vazioEl = $("vazio-video");
const leitorEl = $("video-leitor");
const dialogo = $("dialogo-video");

const ANTECEDENCIA = 30; // ao carregar num evento, o vídeo começa 30 s antes, para se ver a jogada
const ICONE_LINK =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/></svg>';
const ICONE_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
const ICONE_PAUSA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';
const ICONE_LIXO =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';

let equipa = null;
let linhaJogo = null;
let filtro = "todos";
let geracao = 0; // descarta desenhos antigos quando se muda de ecrã a meio
let aCopiar = false;
let mudouNoDialogo = false; // vídeos copiados ou tirados: o leitor aberto tem de se refazer

const NOME_PARTE = { 1: "1.ª parte", 2: "2.ª parte" };

function botaoIcone(classe, icone, rotulo, onclick) {
  const b = el("button", { type: "button", class: `btn-icone-video ${classe}`, title: rotulo, "aria-label": rotulo, onclick });
  b.innerHTML = icone;
  return b;
}

function duracaoTexto(s) {
  if (!Number.isFinite(s) || s <= 0) return "";
  s = Math.floor(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

function tamanhoTexto(bytes) {
  const gb = bytes / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(1).replace(".", ",")} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

// ---------- Entrada ----------

export async function mostrarVideo(eq, opcoes, id_jogo = null) {
  equipa = eq;
  linhaJogo = opcoes.linhaJogo;
  const g = ++geracao;
  const app = plataforma === "windows";
  blocoInstalar.hidden = app;
  blocoJogos.hidden = !app || id_jogo != null;
  leitorEl.hidden = !app || id_jogo == null;
  if (!app) return;
  if (id_jogo != null) await abrirLeitor(id_jogo, g);
  else {
    pararLeitor();
    await desenharLista(g);
  }
}

export function sairVideo() {
  geracao++;
  pararLeitor();
}

// ---------- Lista de jogos ----------

for (const r of document.querySelectorAll('input[name="filtro-video"]')) {
  r.addEventListener("change", () => {
    filtro = r.value;
    desenharLista(++geracao);
  });
}

async function desenharLista(g) {
  const jogos = listarJogos(equipa.team_id, 100000);
  let contas;
  try {
    contas = await V.contarVideos();
  } catch (e) {
    console.error(e);
    contas = new Map();
  }
  if (g !== geracao) return;
  const visiveis = jogos.filter((j) => (filtro === "com" ? contas.has(j.game_id) : filtro === "sem" ? !contas.has(j.game_id) : true));
  listaEl.replaceChildren(
    ...visiveis.map((j) => {
      const n = contas.get(j.game_id) || 0;
      const li = linhaJogo(j, equipa);
      li.classList.add("com-acoes-video");
      li.append(
        el(
          "div",
          { class: "acoes-video" },
          n ? el("span", { class: "n-videos" }, n === 1 ? t("1 vídeo") : t("{n} vídeos", { n })) : null,
          n ? el("button", { type: "button", class: "btn secundario pequeno sincronizar", onclick: () => abrirSincronizar(j) }, t("Sincronizar começo")) : null,
          botaoIcone("link", ICONE_LINK, n ? t("Vídeos do jogo") : t("Associar vídeo"), () => abrirDialogo(j)),
          n ? botaoIcone("play", ICONE_PLAY, t("Ver vídeo"), () => (location.hash = `#/equipa/${equipa.team_id}/video/${j.game_id}`)) : null
        )
      );
      return li;
    })
  );
  vazioEl.hidden = visiveis.length > 0;
  vazioEl.textContent = !jogos.length
    ? t("Ainda não há jogos desta equipa.")
    : filtro === "com"
      ? t("Nenhum jogo tem vídeo. Carrega no botão de ligação de um jogo para lhe associar vídeos.")
      : t("Todos os jogos têm vídeo.");
}

// ---------- Associar vídeos (diálogo) ----------

let jogoDialogo = null;
let originais = []; // [{ origem, copia }] copiados nesta janela, para se poderem apagar
const partesEl = $("partes-video");
const copiaEl = $("copia-video");
const textoCopia = $("texto-copia-video");
const barraCopia = $("barra-copia-video");
const msgEl = $("msg-video");
const fecharBtn = $("btn-fechar-video");

$("btn-cancelar-copia").addEventListener("click", () => V.cancelarCopia());
// Enquanto copia, a janela não fecha (nem com Esc).
dialogo.addEventListener("cancel", (e) => aCopiar && e.preventDefault());
dialogo.addEventListener("close", () => {
  if (secao.hidden) return;
  if (!blocoJogos.hidden) desenharLista(++geracao);
  else if (L && mudouNoDialogo) abrirLeitor(L.jogo.game_id, ++geracao);
});

function descricaoJogo(j) {
  const d = formatarData(j.data);
  return `${equipa.nome_equipa} ${j.golos_nossos}–${j.golos_adversario} ${j.nome_adversario} · ${d.dia} ${d.mes} ${d.ano}`;
}

async function abrirDialogo(j) {
  jogoDialogo = j;
  originais = [];
  mudouNoDialogo = false;
  $("jogo-dialogo-video").textContent = descricaoJogo(j);
  msgEl.replaceChildren();
  copiaEl.hidden = true;
  await desenharPartes();
  if (!dialogo.open) dialogo.showModal();
}

async function desenharPartes() {
  const id = jogoDialogo.game_id;
  const [videos, info] = await Promise.all([V.videosDoJogo(id), V.lerInfo(id)]);
  // Duração dos vídeos novos (só os metadados: é instantâneo), para aparecer já aqui.
  let mudou = false;
  for (const v of [...videos[1], ...videos[2]]) {
    if (info.duracoes[v.rel] > 0) continue;
    info.duracoes[v.rel] = await medirDuracao(await V.urlVideo(id, v));
    mudou = true;
  }
  if (mudou) await V.gravarInfo(id, info).catch((e) => console.warn(e));
  partesEl.replaceChildren(
    ...[1, 2].map((p) =>
      el(
        "section",
        { class: "parte-video" },
        el("h3", {}, NOME_PARTE[p]),
        videos[p].length
          ? el(
              "ol",
              { class: "lista-videos-parte" },
              ...videos[p].map((v, i) =>
                el(
                  "li",
                  {},
                  el("span", { class: "nome-video" }, t("Vídeo {n}", { n: i + 1 })),
                  el("span", { class: "dur-video" }, duracaoTexto(info.duracoes[v.rel])),
                  botaoIcone("tirar", ICONE_LIXO, t("Tirar este vídeo"), () => tirar(v, i + 1, p))
                )
              )
            )
          : el("p", { class: "sem-videos-parte" }, t("Sem vídeo")),
        el(
          "button",
          { type: "button", class: "btn secundario adicionar-video", disabled: aCopiar, onclick: () => adicionar(p, videos[p]) },
          videos[p].length ? t("Juntar mais vídeos") : t("Escolher vídeos")
        )
      )
    )
  );
}

async function tirar(v, n, p) {
  if (aCopiar) return;
  if (!confirm(t("Tirar o vídeo {n} da {x}? A cópia na pasta da app é apagada (o original, se ainda existir, não).", { n, x: t(NOME_PARTE[p]) }))) return;
  try {
    await V.tirarVideo(jogoDialogo.game_id, v);
    const info = await V.lerInfo(jogoDialogo.game_id);
    delete info.duracoes[v.rel];
    await V.gravarInfo(jogoDialogo.game_id, info);
    mudouNoDialogo = true;
  } catch (e) {
    msgEl.replaceChildren(el("span", { class: "erro" }, t("Não foi possível tirar o vídeo: {x}", { x: String(e?.message || e) })));
  }
  await desenharPartes();
}

const nomeFicheiro = (c) => c.split(/[\\/]/).pop();

async function adicionar(p, existentes) {
  const escolhidos = await V.escolherVideos(t("Vídeos da {x}", { x: t(NOME_PARTE[p]) }));
  if (!escolhidos.length) return;
  // Vários de uma vez: pela ordem do nome (VID_0001, VID_0002…), que é a ordem em que foram gravados.
  escolhidos.sort((a, b) => nomeFicheiro(a).localeCompare(nomeFicheiro(b), undefined, { numeric: true }));
  let n = Math.max(0, ...existentes.map((v) => v.numero)) + 1;
  aCopiar = true;
  fecharBtn.disabled = true;
  copiaEl.hidden = false;
  msgEl.replaceChildren();
  for (const b of partesEl.querySelectorAll("button")) b.disabled = true;
  let erro = null;
  let feitos = 0;
  for (const [i, origem] of escolhidos.entries()) {
    const nome = nomeFicheiro(origem);
    const prefixo = escolhidos.length > 1 ? `(${i + 1}/${escolhidos.length}) ` : "";
    textoCopia.textContent = `${prefixo}${t("A copiar {x}…", { x: nome })}`;
    barraCopia.value = 0;
    try {
      const copia = await V.copiarVideo(origem, jogoDialogo.game_id, p, n, ({ copiados, total }) => {
        barraCopia.value = total ? copiados / total : 1;
        textoCopia.textContent = `${prefixo}${t("A copiar {x}…", { x: nome })} ${Math.floor((copiados / (total || 1)) * 100)}% · ${tamanhoTexto(copiados)} / ${tamanhoTexto(total)}`;
      });
      originais.push({ origem, copia });
      mudouNoDialogo = true;
      feitos++;
      n++;
    } catch (e) {
      erro = String(e?.message || e);
      break;
    }
  }
  aCopiar = false;
  fecharBtn.disabled = false;
  copiaEl.hidden = true;
  await desenharPartes();
  const linhas = [];
  if (erro === "cancelado") linhas.push(el("span", {}, t("Cópia cancelada.")));
  else if (erro) linhas.push(el("span", { class: "erro" }, t("Não foi possível copiar o vídeo: {x}", { x: erro })));
  if (feitos) linhas.push(el("span", { class: "ok" }, feitos === 1 ? t("Vídeo copiado para a pasta da app.") : t("{n} vídeos copiados para a pasta da app.", { n: feitos })));
  if (originais.length) {
    linhas.push(
      el(
        "span",
        { class: "originais" },
        t("Os originais continuam onde estavam e ocupam espaço a dobrar."),
        " ",
        el("button", { type: "button", class: "btn-ligacao", onclick: apagarOriginais }, originais.length === 1 ? t("Apagar o original") : t("Apagar os {n} originais", { n: originais.length }))
      )
    );
  }
  msgEl.replaceChildren(...linhas.flatMap((l, i) => (i ? [el("br"), l] : [l])));
}

async function apagarOriginais() {
  const lista = originais.map((o) => o.origem).join("\n");
  if (!confirm(`${t("Apagar estes ficheiros? As cópias ficam na pasta da app.")}\n\n${lista}`)) return;
  const falhados = [];
  for (const o of originais) {
    try {
      await V.apagarOriginal(o.origem, o.copia);
    } catch (e) {
      falhados.push(`${nomeFicheiro(o.origem)}: ${e?.message || e}`);
    }
  }
  originais = [];
  msgEl.replaceChildren(
    falhados.length
      ? el("span", { class: "erro" }, `${t("Não foi possível apagar:")} ${falhados.join("; ")}`)
      : el("span", { class: "ok" }, t("Originais apagados."))
  );
}

// ---------- Sequência de vídeos (leitor e sincronização) ----------
// Os vídeos de um jogo formam uma só linha de tempo: os da 1.ª parte e depois os da 2.ª. Quando um
// acaba começa o seguinte. A posição é sempre em segundos nessa linha de tempo.

// Duração de um vídeo (só os metadados: é instantâneo).
function medirDuracao(url) {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const fim = (d) => {
      v.removeAttribute("src");
      v.load();
      resolve(d);
    };
    v.onloadedmetadata = () => fim(Number.isFinite(v.duration) ? v.duration : 0);
    v.onerror = () => fim(0);
    v.src = url;
  });
}

async function carregarLinha(id_jogo) {
  const [porParte, info] = await Promise.all([V.videosDoJogo(id_jogo), V.lerInfo(id_jogo)]);
  const lista = [...porParte[1], ...porParte[2]];
  let mudou = false;
  for (const v of lista) {
    v.url = await V.urlVideo(id_jogo, v);
    // Durações que ainda não se conhecem (vídeos novos): medem-se agora e ficam guardadas.
    if (!(info.duracoes[v.rel] > 0)) {
      info.duracoes[v.rel] = await medirDuracao(v.url);
      mudou = true;
    }
    v.dur = info.duracoes[v.rel] || 0;
  }
  if (mudou) V.gravarInfo(id_jogo, info).catch((e) => console.warn(e));
  const inicios = [];
  let total = 0;
  for (const v of lista) {
    inicios.push(total);
    total += v.dur;
  }
  return { lista, inicios, total, info };
}

function criarSequencia(linha, video, aoMudar) {
  const sq = { ...linha, video, atual: -1 };
  sq.posicao = () => (sq.atual >= 0 ? sq.inicios[sq.atual] + (video.currentTime || 0) : 0);
  // Só vale o último pedido: um vídeo que ainda estava a abrir não manda o novo para o início.
  // Quando o leitor se refaz (ex.: depois de sincronizar), a sequência antiga desliga-se do vídeo.
  let pendente = null;
  const largar = () => {
    if (pendente) video.removeEventListener("loadedmetadata", pendente.seguir);
    if (pendente) pendente.resolve();
    pendente = null;
  };
  sq.carregar = (i, t0, tocar) =>
    new Promise((resolve) => {
      largar();
      const seguir = () => {
        pendente = null;
        video.currentTime = Math.max(0, Math.min(t0, (video.duration || t0 + 1) - 0.05));
        if (tocar) video.play().catch(() => {});
        resolve();
      };
      if (sq.atual === i && video.readyState >= 1) return seguir();
      sq.atual = i;
      pendente = { seguir, resolve };
      video.addEventListener("loadedmetadata", seguir, { once: true });
      video.src = sq.lista[i].url;
      aoMudar?.();
    });
  sq.irPara = async (segundos, tocar = !video.paused) => {
    segundos = Math.max(0, Math.min(segundos, Math.max(0, sq.total - 0.1)));
    let i = sq.lista.length - 1;
    while (i > 0 && sq.inicios[i] > segundos) i--;
    await sq.carregar(i, segundos - sq.inicios[i], tocar);
  };
  sq.alternar = () => (video.paused ? video.play().catch(() => {}) : video.pause());
  const aoAcabar = () => {
    if (sq.atual >= 0 && sq.atual < sq.lista.length - 1) sq.carregar(sq.atual + 1, 0, true);
  };
  video.addEventListener("ended", aoAcabar);
  // Só pausar: carregar no vídeo põe a tocar ou pausa.
  video.addEventListener("click", sq.alternar);
  sq.parar = () => {
    largar();
    video.removeEventListener("ended", aoAcabar);
    video.removeEventListener("click", sq.alternar);
    video.pause();
    video.removeAttribute("src");
    video.load();
  };
  return sq;
}

// Início de cada parte na linha de tempo (segundos). Por predefinição a 1.ª parte começa no 0 do
// primeiro vídeo e a 2.ª no 0 do primeiro vídeo da 2.ª parte; "Sincronizar começo" muda isso.
function inicioParte(sq, p) {
  if (sq.info.inicio[p] != null) return sq.info.inicio[p];
  if (p === 1) return 0;
  const i = sq.lista.findIndex((v) => v.parte === 2);
  return i >= 0 ? sq.inicios[i] : null;
}

// Segundos desde o início da parte. 12:37 do cronómetro fica minuto 12, segundo 37 → 757 s.
// Sem segundos (jogos in depth sem segundos), o início desse minuto.
function tempoNaParte(ev, dur) {
  if (ev.minuto == null) return null;
  const parte = ev.minuto <= dur ? 1 : 2;
  const decorrido = ev.minuto - (parte === 1 ? 0 : dur) + (ev.minuto_extra || 0);
  // O minuto é o do relógio: 12' com 7 s é o instante 12:07 da parte.
  return { parte, s: Math.max(0, decorrido * 60 + (ev.segundo ?? 0)) };
}

function alvoEvento(sq, ev, dur) {
  const tp = tempoNaParte(ev, dur);
  if (!tp) return null;
  const ini = inicioParte(sq, tp.parte);
  return ini == null ? null : ini + tp.s;
}

// Relógio do jogo numa posição: "23:15" na 1.ª parte, "47:02" na 2.ª (conta a partir da duração da parte).
function relogioJogo(sq, pos, dur) {
  const i2 = inicioParte(sq, 2);
  const i1 = inicioParte(sq, 1);
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  if (i2 != null && pos >= i2) return { parte: 2, texto: mmss(dur * 60 + (pos - i2)) };
  if (pos >= i1) return { parte: 1, texto: mmss(pos - i1) };
  return { parte: 0, texto: "0:00" };
}

// ---------- Leitor ----------

let L = null; // estado do leitor aberto

function pararLeitor() {
  if (!L) return;
  L.sq.parar();
  L.ro?.disconnect();
  L = null;
  leitorEl.replaceChildren();
}

function nomeDe(jogadores, id) {
  if (id == null) return null;
  const j = jogadores.get(id);
  return j ? nomeMostrado(j) : t("Jogador removido");
}

function textoEvento(ev, jogo, jogadores) {
  const nossa = ev.equipa === "nossa";
  const nomeEquipa = nossa ? equipa.nome_equipa : jogo.nome_adversario;
  const p1 = nossa ? nomeDe(jogadores, ev.participante1) : null;
  const p2 = nomeDe(jogadores, ev.participante2);
  switch (ev.tipo) {
    case "golo":
      return [el("strong", {}, p1 ? t("Golo! {x}", { x: p1 }) : `${t("Golo")} · ${nomeEquipa}`), nossa && p2 ? el("span", { class: "secundario" }, t("Assistência: {x}", { x: p2 })) : null];
    case "autogolo":
      return [el("strong", {}, p1 ? t("Autogolo de {x}", { x: p1 }) : t("Autogolo")), el("span", { class: "secundario" }, nomeEquipa)];
    case "substituicao":
      return nossa ? [el("span", { class: "entra" }, `▲ ${p2 || "?"}`), el("span", { class: "sai" }, `▼ ${p1 || "?"}`)] : [`${t("Substituição")} · ${nomeEquipa}`];
    case "penalti": {
      const res = { golo: "Penálti marcado", falhado: "Penálti falhado", defendido: "Penálti defendido" }[ev.resultado] || "Penálti";
      return [`${t(res)} · ${p1 || nomeEquipa}`];
    }
    case "remate": {
      const onde = ev.resultado === "baliza" ? "Remate à baliza" : ev.resultado === "fora" ? "Remate para fora" : "Remate";
      return [`${t(onde)} · ${p1 || nomeEquipa}`];
    }
    case "momento":
      return [el("strong", {}, ev.equipa === "adversario" ? `${t("Momento")} · ${nomeEquipa}` : t("Momento")), ev.descricao ? el("span", { class: "secundario descricao-momento" }, ev.descricao) : null];
    case "intervalo":
    case "fim_jogo":
      return [el("strong", {}, t(TIPOS[ev.tipo].nome))];
    default:
      return [`${t(`${TIPOS[ev.tipo].nome}@evento`)} · ${p1 || nomeEquipa}`];
  }
}

const textoSimples = (partes) => partes.filter(Boolean).map((p) => (typeof p === "string" ? p : p.textContent)).join(" · ");

async function abrirLeitor(id_jogo, g) {
  pararLeitor();
  const jogo = obterJogo(id_jogo);
  if (!jogo || jogo.team_id !== equipa.team_id) {
    location.hash = `#/equipa/${equipa.team_id}/video`;
    return;
  }
  const linha = await carregarLinha(id_jogo);
  if (g !== geracao) return;
  if (!linha.lista.length) {
    location.hash = `#/equipa/${equipa.team_id}/video`;
    return;
  }
  const jogadores = new Map(listarJogadores(equipa.team_id).map((j) => [j.id_jogador, j]));
  const eventos = listarEventos(id_jogo).filter((ev) => ev.tipo !== "titular" && ev.tipo !== "suplente");
  const video = el("video", { class: "video-jogo", playsInline: true, preload: "auto" });
  L = { jogo, eventos, jogadores, botoesEv: [], marcas: [] };
  L.sq = criarSequencia(linha, video, () => ($("erro-leitor") ? ($("erro-leitor").hidden = true) : null));
  desenharLeitor();
  await L.sq.carregar(0, 0, false);
  atualizarBarra();
}

function desenharLeitor() {
  const { jogo, sq } = L;
  const video = sq.video;
  video.addEventListener("timeupdate", atualizarBarra);
  video.addEventListener("play", atualizarBarra);
  video.addEventListener("pause", atualizarBarra);
  video.addEventListener("error", () => {
    if (L && video.getAttribute("src")) $("erro-leitor").hidden = false;
  });

  const btnTocar = el("button", { type: "button", class: "tocar-leitor", "aria-label": t("Tocar / pausar"), title: t("Tocar / pausar"), onclick: () => sq.alternar() });
  const relogio = el("span", { class: "relogio-leitor" });
  const parteEl = el("span", { class: "parte-leitor" });
  const faixa = el("div", { class: "faixa-leitor" });
  const progresso = el("div", { class: "progresso-leitor" });
  const cabeca = el("div", { class: "cabeca-leitor" });
  const marcas = el("div", { class: "marcas-leitor" });
  const linhaTempo = el("div", { class: "linha-tempo", role: "slider", "aria-label": t("Ir para outro momento do jogo"), tabIndex: 0 }, marcas, el("div", { class: "trilho-leitor" }, faixa, progresso, cabeca));
  Object.assign(L, { btnTocar, relogio, parteEl, faixa, progresso, cabeca, marcasEl: marcas, linhaTempo });

  // Viagem rápida: carregar (ou arrastar) na barra vai para esse momento.
  let arrastar = false;
  const irParaRato = (e) => {
    const r = linhaTempo.querySelector(".trilho-leitor").getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    L.arrastePos = f * sq.total;
    atualizarBarra();
    return f * sq.total;
  };
  linhaTempo.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".marca-ev")) return;
    arrastar = true;
    linhaTempo.setPointerCapture(e.pointerId);
    irParaRato(e);
  });
  linhaTempo.addEventListener("pointermove", (e) => arrastar && irParaRato(e));
  const largar = async (e) => {
    if (!arrastar) return;
    arrastar = false;
    const alvo = irParaRato(e);
    L.arrastePos = null;
    await sq.irPara(alvo);
  };
  linhaTempo.addEventListener("pointerup", largar);
  linhaTempo.addEventListener("pointercancel", () => ((arrastar = false), (L.arrastePos = null)));

  const listaEv = el("ol", { class: "cronologia-video" });
  L.listaEv = listaEv;

  leitorEl.replaceChildren(
    el(
      "div",
      { class: "topo-leitor" },
      el("a", { class: "voltar-video", href: `#/equipa/${equipa.team_id}/video` }, "← ", t("Análise de vídeo")),
      el("h2", {}, descricaoJogo(jogo)),
      el("button", { type: "button", class: "btn secundario", onclick: () => abrirSincronizar(jogo) }, t("Sincronizar começo")),
      el("button", { type: "button", class: "btn secundario", onclick: () => abrirDialogo(jogo) }, t("Vídeos do jogo"))
    ),
    el(
      "div",
      { class: "corpo-leitor" },
      el(
        "div",
        { class: "palco-video" },
        el("div", { class: "moldura-video" }, video),
        el("p", { id: "erro-leitor", class: "erro-leitor", hidden: true }, t("Este vídeo não abre na app. Os vídeos em MP4 (H.264) abrem sempre; os de iPhone (HEVC) precisam da extensão HEVC do Windows.")),
        el("div", { class: "barra-leitor" }, btnTocar, el("div", { class: "tempo-leitor" }, relogio, parteEl), linhaTempo)
      ),
      el("aside", { class: "lado-cronologia" }, el("h3", {}, t("Cronologia")), listaEv)
    )
  );
  desenharMarcas();
  desenharCronologia();
  // Os ícones dos eventos não se sobrepõem: com a barra mais estreita, passam para outra fila.
  L.ro = new ResizeObserver(() => L && desenharMarcas());
  L.ro.observe(linhaTempo);
}

const pct = (s) => `${L.sq.total ? (s / L.sq.total) * 100 : 0}%`;

function desenharMarcas() {
  const { sq, jogo } = L;
  const dur = jogo.duracao_parte;
  const largura = L.linhaTempo.clientWidth || 600;
  // Zonas das partes na barra (o que fica antes do apito e no intervalo fica mais escuro).
  const i1 = inicioParte(sq, 1);
  const i2 = inicioParte(sq, 2);
  const fim1 = i2 != null ? i2 : sq.total;
  const zonas = [el("span", { class: "zona-parte", style: { left: pct(i1), width: pct(Math.max(0, fim1 - i1)) } })];
  if (i2 != null) zonas.push(el("span", { class: "zona-parte", style: { left: pct(i2), width: pct(sq.total - i2) } }), el("span", { class: "divisao-parte", style: { left: pct(i2) }, title: t("2.ª parte") }));
  L.faixa.replaceChildren(...zonas);

  const filas = []; // última posição (px) ocupada em cada fila
  L.marcas = [];
  const marcas = [];
  for (const ev of L.eventos) {
    const alvo = alvoEvento(sq, ev, dur);
    if (alvo == null || alvo > sq.total) continue;
    const x = (alvo / sq.total) * largura;
    let fila = filas.findIndex((ultimo) => x - ultimo >= 24);
    if (fila < 0) fila = filas.length < 3 ? filas.length : filas.indexOf(Math.min(...filas));
    filas[fila] = x;
    const b = el(
      "button",
      { type: "button", class: `marca-ev ${ev.equipa === "adversario" ? "adversario" : "nossa"} tipo-${ev.tipo}`, style: { left: pct(alvo), bottom: `${fila * 24}px` }, title: `${textoMinuto(ev)} ${textoSimples(textoEvento(ev, jogo, L.jogadores))}`, onclick: () => saltarPara(alvo) },
      iconeEvento(ev.tipo, ev.resultado)
    );
    L.marcas.push({ b, alvo });
    marcas.push(b);
  }
  L.marcasEl.style.height = `${Math.max(1, filas.length) * 24}px`;
  L.marcasEl.replaceChildren(...marcas);
  atualizarBarra();
}

function saltarPara(alvo) {
  L.sq.irPara(alvo - ANTECEDENCIA, true);
}

function atualizarBarra() {
  if (!L || !L.progresso) return;
  const { sq, jogo } = L;
  const pos = L.arrastePos ?? sq.posicao();
  L.progresso.style.width = pct(pos);
  L.cabeca.style.left = pct(pos);
  const r = relogioJogo(sq, pos, jogo.duracao_parte);
  L.relogio.textContent = r.texto;
  L.parteEl.textContent = r.parte ? t(NOME_PARTE[r.parte]) : t("Antes do apito");
  const tocar = !sq.video.paused;
  L.btnTocar.innerHTML = tocar ? ICONE_PAUSA : ICONE_PLAY;
  L.btnTocar.classList.toggle("a-tocar", tocar);
  marcarAtual(pos);
}

function desenharCronologia() {
  const { sq, jogo } = L;
  L.botoesEv = [];
  if (!L.eventos.length) {
    L.listaEv.replaceChildren(el("li", { class: "sem-eventos" }, t("Este jogo não tem eventos registados.")));
    return;
  }
  L.listaEv.replaceChildren(
    ...L.eventos.map((ev) => {
      const alvo = alvoEvento(sq, ev, jogo.duracao_parte);
      const b = el(
        "button",
        {
          type: "button",
          class: `evento-video ${ev.equipa === "nossa" ? "nossa" : "adversario"} tipo-${ev.tipo}`,
          disabled: alvo == null,
          title: alvo == null ? (ev.minuto == null ? t("Sem minuto") : t("Sincroniza o começo da 2.ª parte")) : "",
          onclick: () => saltarPara(alvo),
        },
        el("span", { class: "minuto-ev" }, textoMinuto(ev)),
        iconeEvento(ev.tipo, ev.resultado),
        el("span", { class: "texto-ev" }, ...textoEvento(ev, jogo, L.jogadores))
      );
      if (alvo != null) L.botoesEv.push({ b, alvo });
      return el("li", {}, b);
    })
  );
  atualizarBarra();
}

// Destaca o lance que está a passar (desde os segundos antes dele, para onde o clique salta).
function marcarAtual(pos) {
  let atual = null;
  for (const x of L.botoesEv) if (x.alvo - ANTECEDENCIA <= pos + 0.5) atual = x;
  for (const x of L.botoesEv) x.b.classList.toggle("atual", x === atual);
  for (const m of L.marcas) m.b.classList.toggle("atual", atual != null && m.alvo === atual.alvo);
}

// Teclas: espaço pausa ou põe a tocar (no leitor e na sincronização); na sincronização, ← → andam 1 s.
document.addEventListener("keydown", (e) => {
  if (e.target.closest?.("input, textarea, select") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (dialogoSinc.open && S) {
    if (e.key === " ") (e.preventDefault(), S.sq.alternar());
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") (e.preventDefault(), andarSinc(e.key === "ArrowLeft" ? -1 : 1));
    return;
  }
  if (!L || leitorEl.hidden || secao.hidden || dialogo.open) return;
  if (e.key === " " || e.key === "k" || e.key === "K") {
    e.preventDefault();
    L.sq.alternar();
  }
});

// ---------- Sincronizar começo ----------
// Para os eventos irem para o sítio certo: o apito do início de cada parte, no vídeo.

const dialogoSinc = $("dialogo-sincronizar");
let S = null;

dialogoSinc.addEventListener("close", () => {
  if (!S) return;
  S.sq.parar();
  const id = S.jogo.game_id;
  S = null;
  // O leitor aberto do mesmo jogo passa a usar os inícios novos.
  if (L && L.jogo.game_id === id) abrirLeitor(id, ++geracao);
});

async function abrirSincronizar(jogo) {
  const linha = await carregarLinha(jogo.game_id);
  if (!linha.lista.length) return;
  const video = $("video-sinc");
  S = { jogo };
  S.sq = criarSequencia(linha, video, desenharSinc);
  $("jogo-sinc").textContent = descricaoJogo(jogo);
  const barra = $("barra-sinc");
  barra.max = String(linha.total);
  barra.oninput = () => S.sq.irPara(Number(barra.value));
  video.ontimeupdate = desenharSinc;
  video.onplay = video.onpause = desenharSinc;
  dialogoSinc.showModal();
  await S.sq.carregar(0, 0, false);
  desenharSinc();
}

function andarSinc(s) {
  S.sq.irPara(S.sq.posicao() + s);
}

for (const b of document.querySelectorAll("[data-andar-sinc]")) b.addEventListener("click", () => S && andarSinc(Number(b.dataset.andarSinc)));
$("tocar-sinc").addEventListener("click", () => S?.sq.alternar());

function desenharSinc() {
  if (!S) return;
  const { sq } = S;
  const pos = sq.posicao();
  const v = sq.lista[sq.atual];
  const barra = $("barra-sinc");
  if (document.activeElement !== barra) barra.value = String(pos);
  const n = v ? sq.lista.filter((x) => x.parte === v.parte).indexOf(v) + 1 : 1;
  $("tempo-sinc").textContent = v ? `${duracaoTexto(pos) || "0:00"} · ${t(NOME_PARTE[v.parte])}, ${t("vídeo {n}", { n })} ${duracaoTexto(sq.video.currentTime) || "0:00"}` : "";
  $("tocar-sinc").innerHTML = sq.video.paused ? ICONE_PLAY : ICONE_PAUSA;
  $("partes-sinc").replaceChildren(
    ...[1, 2].map((p) => {
      const ini = inicioParte(sq, p);
      const marcado = sq.info.inicio[p] != null;
      return el(
        "div",
        { class: "parte-sinc" },
        el("span", { class: "nome-parte-sinc" }, t(NOME_PARTE[p])),
        el("span", { class: "valor-sinc" }, ini == null ? t("sem vídeo") : `${t("começa em")} ${duracaoTexto(ini) || "0:00"}${marcado ? "" : ` (${t("predefinido")})`}`),
        el("button", { type: "button", class: "btn primario pequeno", onclick: () => marcarSinc(p) }, t("Começa aqui")),
        marcado ? el("button", { type: "button", class: "btn secundario pequeno", onclick: () => marcarSinc(p, true) }, t("Repor")) : null
      );
    })
  );
}

async function marcarSinc(p, repor = false) {
  const { sq, jogo } = S;
  if (repor) delete sq.info.inicio[p];
  else sq.info.inicio[p] = Math.round(sq.posicao() * 10) / 10;
  try {
    await V.gravarInfo(jogo.game_id, sq.info);
  } catch (e) {
    console.warn(e);
  }
  desenharSinc();
}
