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

const ANTECEDENCIA = 5; // segundos antes do lance, para se ver a jogada
const ICONE_LINK =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/></svg>';
const ICONE_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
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

// ---------- Leitor ----------

let L = null; // estado do leitor aberto

function pararLeitor() {
  if (!L) return;
  L.video.pause();
  L.video.removeAttribute("src");
  L.video.load();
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
    case "intervalo":
    case "fim_jogo":
      return [el("strong", {}, t(TIPOS[ev.tipo].nome))];
    default:
      return [`${t(`${TIPOS[ev.tipo].nome}@evento`)} · ${p1 || nomeEquipa}`];
  }
}

// Segundos desde o início da parte. 12:37 do cronómetro fica minuto 13, segundo 37 → 757 s.
// Sem segundos (jogos in depth), o início desse minuto.
function tempoNaParte(ev, dur) {
  if (ev.minuto == null) return null;
  const parte = ev.minuto <= dur ? 1 : 2;
  const decorrido = ev.minuto - (parte === 1 ? 0 : dur) + (ev.minuto_extra || 0);
  return { parte, s: Math.max(0, (decorrido - 1) * 60 + (ev.segundo ?? 0)) };
}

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

async function abrirLeitor(id_jogo, g) {
  pararLeitor();
  const jogo = obterJogo(id_jogo);
  if (!jogo || jogo.team_id !== equipa.team_id) {
    location.hash = `#/equipa/${equipa.team_id}/video`;
    return;
  }
  const [porParte, info] = await Promise.all([V.videosDoJogo(id_jogo), V.lerInfo(id_jogo)]);
  const lista = [...porParte[1], ...porParte[2]];
  for (const v of lista) v.url = await V.urlVideo(id_jogo, v);
  if (g !== geracao) return;
  if (!lista.length) {
    location.hash = `#/equipa/${equipa.team_id}/video`;
    return;
  }
  // Durações que ainda não se conhecem (vídeos novos): medem-se agora e ficam guardadas.
  let mudou = false;
  for (const v of lista) {
    if (!(info.duracoes[v.rel] > 0)) {
      info.duracoes[v.rel] = await medirDuracao(v.url);
      mudou = true;
    }
    v.dur = info.duracoes[v.rel] || 0;
  }
  if (mudou) V.gravarInfo(id_jogo, info).catch((e) => console.warn(e));
  if (g !== geracao) return;

  const jogadores = new Map(listarJogadores(equipa.team_id).map((j) => [j.id_jogador, j]));
  const eventos = listarEventos(id_jogo).filter((ev) => ev.tipo !== "titular" && ev.tipo !== "suplente");
  const inicioTimeline = [];
  let soma = 0;
  for (const v of lista) {
    inicioTimeline.push(soma);
    soma += v.dur;
  }
  L = { jogo, info, lista, inicioTimeline, total: soma, atual: -1, eventos, jogadores, video: null, botoesEv: [] };
  desenharLeitor();
  await carregar(0, 0, false);
}

// Início de cada parte no conjunto dos vídeos (segundos). A 1.ª parte começa no início do
// primeiro vídeo e a 2.ª no primeiro vídeo da 2.ª parte, até se marcar o apito com "Começa aqui".
function inicioParte(p) {
  if (L.info.inicio[p] != null) return L.info.inicio[p];
  if (p === 1) return 0;
  const i = L.lista.findIndex((v) => v.parte === 2);
  return i >= 0 ? L.inicioTimeline[i] : null;
}

const posicao = () => (L.atual >= 0 ? L.inicioTimeline[L.atual] + (L.video.currentTime || 0) : 0);

function carregar(i, t0, tocar) {
  return new Promise((resolve) => {
    const v = L.video;
    const seguir = () => {
      v.currentTime = Math.max(0, Math.min(t0, (v.duration || t0 + 1) - 0.05));
      if (tocar) v.play().catch(() => {});
      resolve();
    };
    if (L.atual === i && v.readyState >= 1) return seguir();
    L.atual = i;
    v.addEventListener("loadedmetadata", seguir, { once: true });
    v.src = L.lista[i].url;
    atualizarEstado();
  });
}

async function irPara(segundos, tocar = true) {
  if (!L) return;
  segundos = Math.max(0, Math.min(segundos, Math.max(0, L.total - 0.1)));
  let i = L.lista.length - 1;
  while (i > 0 && L.inicioTimeline[i] > segundos) i--;
  await carregar(i, segundos - L.inicioTimeline[i], tocar);
}

function alvoEvento(ev) {
  const tp = tempoNaParte(ev, L.jogo.duracao_parte);
  if (!tp) return null;
  const ini = inicioParte(tp.parte);
  return ini == null ? null : ini + tp.s;
}

function desenharLeitor() {
  const { jogo } = L;
  const video = el("video", { class: "video-jogo", controls: true, playsInline: true, preload: "auto" });
  L.video = video;
  video.addEventListener("ended", () => {
    if (L && L.atual < L.lista.length - 1) carregar(L.atual + 1, 0, true);
  });
  video.addEventListener("timeupdate", marcarAtual);
  video.addEventListener("error", () => {
    if (!L || !video.getAttribute("src")) return;
    $("erro-leitor").hidden = false;
  });

  const marcadores = el("div", { class: "marcar-partes" });
  L.marcadores = marcadores;
  const listaEv = el("ol", { class: "cronologia-video" });
  L.listaEv = listaEv;

  leitorEl.replaceChildren(
    el(
      "div",
      { class: "topo-leitor" },
      el("a", { class: "voltar-video", href: `#/equipa/${equipa.team_id}/video` }, "← ", t("Análise de vídeo")),
      el("h2", {}, descricaoJogo(jogo)),
      el("button", { type: "button", class: "btn secundario", onclick: () => abrirDialogo(jogo) }, t("Vídeos do jogo"))
    ),
    el(
      "div",
      { class: "corpo-leitor" },
      el(
        "div",
        { class: "palco-video" },
        video,
        el("p", { id: "erro-leitor", class: "erro-leitor", hidden: true }, t("Este vídeo não abre na app. Os vídeos em MP4 (H.264) abrem sempre; os de iPhone (HEVC) precisam da extensão HEVC do Windows.")),
        el("div", { class: "barra-leitor" }, el("span", { id: "estado-leitor", class: "estado-leitor" }), marcadores)
      ),
      el("aside", { class: "lado-cronologia" }, el("h3", {}, t("Cronologia")), listaEv)
    )
  );
  desenharMarcadores();
  desenharCronologia();
}

function atualizarEstado() {
  const e = $("estado-leitor");
  if (!e || !L) return;
  const v = L.lista[L.atual];
  const n = L.lista.filter((x) => x.parte === v.parte).indexOf(v) + 1;
  const total = L.lista.filter((x) => x.parte === v.parte).length;
  e.textContent = total > 1 ? `${t(NOME_PARTE[v.parte])} · ${t("vídeo {n} de {n2}", { n, n2: total })}` : t(NOME_PARTE[v.parte]);
  $("erro-leitor").hidden = true;
}

function desenharMarcadores() {
  const partes = [1, 2];
  L.marcadores.replaceChildren(
    ...partes.map((p) => {
      const ini = inicioParte(p);
      const marcado = L.info.inicio[p] != null;
      return el(
        "div",
        { class: `marcador-parte${marcado ? " marcado" : ""}` },
        el(
          "button",
          { type: "button", class: "btn-ligacao", disabled: ini == null, title: t("Ir para o início da {x}", { x: t(NOME_PARTE[p]) }), onclick: () => irPara(ini) },
          `${t(NOME_PARTE[p])}${ini != null ? ` · ${duracaoTexto(ini) || "0:00"}` : ""}`
        ),
        el(
          "button",
          { type: "button", class: "btn secundario pequeno", title: t("Pausa no apito do início da {x} e carrega aqui: os eventos passam a ir para o sítio certo.", { x: t(NOME_PARTE[p]) }), onclick: () => marcarInicio(p) },
          t("Começa aqui")
        )
      );
    }),
    ...(L.info.inicio[1] == null ? [el("p", { class: "dica-leitor" }, t("Pausa o vídeo no apito inicial e carrega em «Começa aqui»: assim, ao carregar num evento, o vídeo vai para o lance certo."))] : [])
  );
}

async function marcarInicio(p) {
  L.info.inicio[p] = Math.round(posicao() * 10) / 10;
  try {
    await V.gravarInfo(L.jogo.game_id, L.info);
  } catch (e) {
    console.warn(e);
  }
  desenharMarcadores();
  desenharCronologia();
}

function desenharCronologia() {
  L.botoesEv = [];
  if (!L.eventos.length) {
    L.listaEv.replaceChildren(el("li", { class: "sem-eventos" }, t("Este jogo não tem eventos registados.")));
    return;
  }
  L.listaEv.replaceChildren(
    ...L.eventos.map((ev) => {
      const alvo = alvoEvento(ev);
      const b = el(
        "button",
        {
          type: "button",
          class: `evento-video ${ev.equipa === "nossa" ? "nossa" : "adversario"}`,
          disabled: alvo == null,
          title: alvo == null ? (ev.minuto == null ? t("Sem minuto") : t("Marca o início da 2.ª parte")) : "",
          onclick: () => irPara(alvo - ANTECEDENCIA),
        },
        el("span", { class: "minuto-ev" }, textoMinuto(ev)),
        iconeEvento(ev.tipo, ev.resultado),
        el("span", { class: "texto-ev" }, ...textoEvento(ev, L.jogo, L.jogadores))
      );
      if (alvo != null) L.botoesEv.push({ b, alvo });
      return el("li", {}, b);
    })
  );
  marcarAtual();
}

// Destaca o lance que está a passar (desde os segundos antes dele, para onde o clique salta).
function marcarAtual() {
  if (!L) return;
  const pos = posicao();
  let atual = null;
  for (const x of L.botoesEv) if (x.alvo - ANTECEDENCIA <= pos + 0.5) atual = x;
  for (const x of L.botoesEv) x.b.classList.toggle("atual", x === atual);
}

// Teclas no leitor: espaço (tocar/pausar), ← → (5 s), J/L (10 s). No próprio vídeo, o browser já trata.
document.addEventListener("keydown", (e) => {
  if (!L || leitorEl.hidden || secao.hidden || dialogo.open) return;
  if (e.target.closest?.("input, textarea, select, video") || e.ctrlKey || e.metaKey || e.altKey) return;
  const v = L.video;
  const saltos = { ArrowLeft: -5, ArrowRight: 5, j: -10, J: -10, l: 10, L: 10 };
  if (e.key === " " || e.key === "k" || e.key === "K") {
    e.preventDefault();
    v.paused ? v.play().catch(() => {}) : v.pause();
  } else if (e.key in saltos) {
    e.preventDefault();
    irPara(posicao() + saltos[e.key], !v.paused);
  }
});
