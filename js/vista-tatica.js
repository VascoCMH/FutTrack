// Separador "Tactics board": campo com ímanes que se arrastam.
// Cada equipa tem sempre pelo menos 18 ímanes. Os nossos usam os jogadores do plantel;
// se o plantel tiver menos de 18, os restantes ímanes ficam sem nome.
import { listarJogadores, obterQuadro, guardarQuadro, ultimoOnze, listarJogos, listarTatica } from "./db.js";
import { el, corTexto, formatarData, corGuardaRedes, eGuardaRedes } from "./util.js";
import { lugar as lugarNum } from "./lugares.js";
import { FORMACOES } from "./formacoes.js";

const IMANES_POR_EQUIPA = 18;

// Coordenadas do campo: x de 0 (a nossa baliza) a 100 (baliza adversária),
// y de 0 a 100 (de um lado ao outro). Os bancos ficam fora do campo.
const X_MIN = -14, X_MAX = 114, Y_MIN = -8, Y_MAX = 106;
const M_X = 1.05, M_Y = 0.68; // metros por unidade (campo de 105 × 68 m)

// As formações (FORMACOES) estão em formacoes.js: [posição, x, y], com a nossa equipa a atacar para a direita.

const quadro = document.getElementById("quadro");
const selFormacao = document.getElementById("tatica-formacao");
const selFormacaoAdv = document.getElementById("tatica-formacao-adv");
const corAdv1 = document.getElementById("tatica-cor-adv1");
const corAdv2 = document.getElementById("tatica-cor-adv2");

for (const sel of [selFormacao, selFormacaoAdv]) {
  sel.replaceChildren(...Object.keys(FORMACOES).map((f) => el("option", { value: f }, f)));
}
// Opção extra da nossa formação: o onze e os lugares do último jogo in depth.
// Opções extra da nossa formação: o onze do último jogo in depth e a tática da equipa.
const opcaoUltimo = el("option", { value: "ultimo" }, "Último onze");
const opcaoTatica = el("option", { value: "tatica" }, "Tática da equipa");
selFormacao.append(opcaoTatica, opcaoUltimo);
const btnUltimoOnze = document.getElementById("tatica-ultimo-onze");
const btnUsarTatica = document.getElementById("tatica-usar-tatica");
const textoUltimoOnze = document.getElementById("texto-ultimo-onze");
let onzeAnterior = []; // titulares do último jogo in depth
let taticaEquipa = []; // linhas da tabela tatica

let equipa = null;
let jogadores = [];
let estado = null;
let imanes = []; // { id, lado: "nos" | "adv", jogador? }

const areaQuadro = document.getElementById("area-quadro");
// O campo fica deitado ou de pé, conforme o que der um quadro maior no espaço disponível.
let eVertical = false;

// ---------- Coordenadas ----------

function paraEcra(x, y) {
  if (eVertical) {
    return {
      left: ((y - Y_MIN) / (Y_MAX - Y_MIN)) * 100,
      top: ((X_MAX - x) / (X_MAX - X_MIN)) * 100,
    };
  }
  return {
    left: ((x - X_MIN) / (X_MAX - X_MIN)) * 100,
    top: ((y - Y_MIN) / (Y_MAX - Y_MIN)) * 100,
  };
}

function doEcra(clientX, clientY) {
  const r = quadro.getBoundingClientRect();
  const fx = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  const fy = Math.min(1, Math.max(0, (clientY - r.top) / r.height));
  if (eVertical) {
    return { x: X_MAX - fy * (X_MAX - X_MIN), y: Y_MIN + fx * (Y_MAX - Y_MIN) };
  }
  return { x: X_MIN + fx * (X_MAX - X_MIN), y: Y_MIN + fy * (Y_MAX - Y_MIN) };
}

// ---------- Posições iniciais ----------

function nivelEm(jogador, posicao) {
  return jogador.posicoes.find((p) => p.posicao === posicao)?.nivel || 0;
}

function posicoesBanco(n, x) {
  const passo = Math.min(13, 92 / Math.max(1, n));
  const inicio = 50 - ((n - 1) * passo) / 2;
  return Array.from({ length: n }, (_, i) => ({ x, y: inicio + i * passo }));
}

// ---------- Modos: padrão, a atacar e a defender ----------
// Padrão: cada equipa no seu meio-campo. A atacar: temos a bola, a nossa equipa sobe (com a tática com bola)
// e o adversário defende perto da sua baliza. A defender: o contrário (com a tática sem bola).
//   d: profundidade de um jogador na sua formação, de 0 (a própria baliza) a ~50 (o meio-campo).
const MODOS = {
  padrao: { nos: (d) => d, adv: (d) => d, bola: 50 },
  atacar: { nos: (d) => 5 + (d - 5) * 1.8, adv: (d) => 5 + (d - 5) * 0.85, bola: 75 },
  defender: { nos: (d) => 5 + (d - 5) * 0.85, adv: (d) => 5 + (d - 5) * 1.8, bola: 25 },
};
const modo = () => MODOS[estado.modo] || MODOS.padrao;

// Profundidade de um dos 24 lugares (lugares.js), na mesma escala das formações.
const profundidade = (l) => 3 + l.x * 0.86;

// Formação predefinida: escolhe para cada lugar o jogador com melhor nível.
// Devolve [{ im, d, y, gr }].
function daFormacao(lugares) {
  const livres = imanes.filter((i) => i.lado === "nos" && i.jogador);
  const semNome = imanes.filter((i) => i.lado === "nos" && !i.jogador);
  const escolhidos = new Array(lugares.length).fill(null);

  // 1.ª volta: só jogadores que sabem jogar naquela posição.
  lugares.forEach(([pos], k) => {
    let melhor = null, nivelMelhor = 0;
    for (const im of livres) {
      const n = nivelEm(im.jogador, pos);
      if (n > nivelMelhor) [melhor, nivelMelhor] = [im, n];
    }
    if (melhor) {
      escolhidos[k] = melhor;
      livres.splice(livres.indexOf(melhor), 1);
    }
  });
  // 2.ª volta: lugares vazios com os jogadores que sobram (menos o guarda-redes) e depois ímanes sem nome.
  lugares.forEach(([pos], k) => {
    if (escolhidos[k]) return;
    // Guarda-redes de raiz não vão para o campo noutra posição: ficam no banco se houver ímanes sem nome.
    let candidato = pos === "GR" ? livres[0] : livres.find((im) => nivelEm(im.jogador, "GR") < 4);
    if (!candidato && !semNome.length) candidato = livres[0];
    if (candidato) livres.splice(livres.indexOf(candidato), 1);
    escolhidos[k] = candidato || semNome.shift();
  });
  return lugares.map(([pos, x, y], k) => ({ im: escolhidos[k], d: x, y, gr: pos === "GR" }));
}

// Jogadores nos lugares guardados (último onze ou tática): [{ id_jogador, lugar }].
function dosLugares(lista) {
  return lista
    .map((t) => ({ t, im: imanes.find((i) => i.jogador?.id_jogador === t.id_jogador), l: lugarNum(t.lugar) }))
    .filter((x) => x.im && x.l)
    .map(({ im, l }) => ({ im, d: profundidade(l), y: l.y, gr: l.pos === "GR" }));
}

// Coloca a nossa equipa: formação predefinida, o último onze ou a tática da equipa.
// A defender, a tática usa os lugares sem bola; nos outros modos, os lugares com bola.
function formarNos(formacao) {
  let colocados = null;
  if (formacao === "ultimo") colocados = dosLugares(onzeAnterior);
  else if (formacao === "tatica") {
    const semBola = estado.modo === "defender";
    colocados = dosLugares(taticaEquipa.map((t) => ({
      id_jogador: t.id_jogador,
      lugar: semBola ? t.lugar_sem_bola ?? t.lugar_com_bola : t.lugar_com_bola ?? t.lugar_sem_bola,
    })));
  }
  if (!colocados?.length) colocados = daFormacao(FORMACOES[formacao] || FORMACOES["4-3-3"]);

  const m = modo();
  estado.gr = null;
  for (const c of colocados) {
    estado.pos[c.im.id] = { x: m.nos(c.d), y: c.y };
    if (c.gr) estado.gr = c.im.id;
  }
  const emCampo = new Set(colocados.map((c) => c.im.id));
  const banco = imanes.filter((i) => i.lado === "nos" && !emCampo.has(i.id));
  posicoesBanco(banco.length, -7).forEach((p, i) => (estado.pos[banco[i].id] = p));
}

// O adversário fica espelhado, na outra metade, a atacar para a esquerda.
function formarAdv(formacao) {
  const lugares = FORMACOES[formacao] || FORMACOES["4-3-3"];
  const adv = imanes.filter((i) => i.lado === "adv");
  const m = modo();
  lugares.forEach(([, x, y], k) => (estado.pos[adv[k].id] = { x: 100 - m.adv(x), y: 100 - y }));
  estado.grAdv = adv[0].id;
  const banco = adv.slice(lugares.length);
  posicoesBanco(banco.length, 107).forEach((p, i) => (estado.pos[banco[i].id] = p));
}

function estadoNovo() {
  return {
    formacao: "4-3-3",
    formacaoAdv: "4-3-3",
    modo: "padrao",
    corAdv1: "#e8590c",
    corAdv2: "#111111",
    pos: {},
    nomes: {},
    bola: { x: 50, y: 50 },
    gr: null,
    grAdv: null,
    desenhos: [],
    destaques: [],
  };
}

// ---------- Desenho ----------

function svgCampo() {
  // Linhas de um campo de 105 × 68 m. Na vertical roda-se para a nossa baliza ficar em baixo.
  const t = eVertical ? ' transform="matrix(0 -1 1 0 0 105)"' : "";
  const vb = eVertical ? "0 0 68 105" : "0 0 105 68";
  return `<svg viewBox="${vb}" preserveAspectRatio="none" aria-hidden="true">
    <g${t} fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="0.35">
      <rect x="0" y="0" width="105" height="68" rx="0.5"/>
      <line x1="52.5" y1="0" x2="52.5" y2="68"/>
      <circle cx="52.5" cy="34" r="9.15"/>
      <circle cx="52.5" cy="34" r="0.4" fill="rgba(255,255,255,0.85)"/>
      <rect x="0" y="13.84" width="16.5" height="40.32"/>
      <rect x="88.5" y="13.84" width="16.5" height="40.32"/>
      <rect x="0" y="24.84" width="5.5" height="18.32"/>
      <rect x="99.5" y="24.84" width="5.5" height="18.32"/>
      <circle cx="11" cy="34" r="0.4" fill="rgba(255,255,255,0.85)"/>
      <circle cx="94" cy="34" r="0.4" fill="rgba(255,255,255,0.85)"/>
      <path d="M16.5 26.69 A9.15 9.15 0 0 1 16.5 41.31"/>
      <path d="M88.5 26.69 A9.15 9.15 0 0 0 88.5 41.31"/>
      <path d="M0 1 A1 1 0 0 0 1 0 M104 0 A1 1 0 0 0 105 1 M105 67 A1 1 0 0 0 104 68 M1 68 A1 1 0 0 0 0 67"/>
    </g>
  </svg>`;
}

function aplicarPosicao(elemento, p) {
  const { left, top } = paraEcra(p.x, p.y);
  elemento.style.left = `${left}%`;
  elemento.style.top = `${top}%`;
}

function nomeIman(im) {
  if (im.jogador) return im.jogador.alcunha || im.jogador.nome_jogador;
  return estado.nomes[im.id] || "";
}

function desenhar() {
  quadro.classList.toggle("vertical", eVertical);

  const campo = el("div", { class: "relvado" });
  campo.innerHTML = svgCampo();
  // Marca de água muito leve no meio do campo.
  campo.append(el("div", { class: "marca-agua", "aria-hidden": "true" }, el("img", { src: "icons/logo.png", alt: "" }), el("span", {}, "Fut", el("b", {}, "Track"))));
  const c0 = paraEcra(0, 0), c1 = paraEcra(100, 100);
  Object.assign(campo.style, {
    left: `${Math.min(c0.left, c1.left)}%`,
    top: `${Math.min(c0.top, c1.top)}%`,
    width: `${Math.abs(c1.left - c0.left)}%`,
    height: `${Math.abs(c1.top - c0.top)}%`,
  });

  const grNos = corGuardaRedes(equipa.cor_principal, ["#39d353", "#1ea7e1", "#facc15", "#e879f9"]);
  const grAdv = corGuardaRedes(estado.corAdv1, ["#1ea7e1", "#39d353", "#facc15", "#e879f9"]);
  quadro.style.setProperty("--nos1", equipa.cor_principal);
  quadro.style.setProperty("--nos2", equipa.cor_secundaria);
  quadro.style.setProperty("--nos-texto", corTexto(equipa.cor_principal));
  quadro.style.setProperty("--adv1", estado.corAdv1);
  quadro.style.setProperty("--adv2", estado.corAdv2);

  const elementos = imanes.map((im) => {
    // Guarda-redes: o que está na baliza e todos os que são Naturais na baliza (equipamento de guarda-redes).
    const gr = im.id === estado.gr || im.id === estado.grAdv || (im.lado === "nos" && eGuardaRedes(im.jogador));
    const nome = nomeIman(im);
    const e = el(
      "div",
      {
        class: `iman ${im.lado}${gr ? " gr" : ""}${estado.destaques.includes(im.id) ? " destacado" : ""}`,
        "data-id": im.id,
        role: "button",
        tabindex: "0",
        "aria-label": `${im.lado === "nos" ? equipa.nome_equipa : "Adversário"}: ${nome || "íman sem nome"}`,
      },
      el("span", { class: "disco" }, im.jogador?.numero ?? ""),
      nome ? el("span", { class: "rotulo-iman" }, nome) : null
    );
    if (gr) e.style.setProperty("--gr", im.lado === "nos" ? grNos : grAdv);
    aplicarPosicao(e, estado.pos[im.id]);
    return e;
  });

  const bola = el("div", { class: "iman bola-tatica", "data-id": "bola", role: "button", tabindex: "0", "aria-label": "Bola" },
    el("span", { class: "disco" }));
  aplicarPosicao(bola, estado.bola);

  const bancos = [["nos", -7], ["adv", 107]].map(([lado, x]) => {
    const e = el("div", { class: `banco ${lado}` }, el("span", {}, lado === "nos" ? "Banco" : "Banco adv."));
    const p0 = paraEcra(x, 0);
    if (eVertical) e.style.top = `${p0.top}%`;
    else e.style.left = `${p0.left}%`;
    return e;
  });

  camadaDesenhos = document.createElementNS(SVG_NS, "svg");
  camadaDesenhos.setAttribute("class", "camada-desenhos");
  camadaDesenhos.setAttribute("viewBox", eVertical ? `0 0 ${ALTURA} ${LARGURA}` : `0 0 ${LARGURA} ${ALTURA}`);
  camadaDesenhos.innerHTML = `<defs>${["#ffffff", "#facc15", "#ef4444", "#38bdf8"]
    .map((c) => `<marker id="ponta-${c.slice(1)}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${c}"/></marker>`)
    .join("")}</defs>`;
  for (const d of estado.desenhos) camadaDesenhos.append(formaSvg(d));

  quadro.replaceChildren(...bancos, campo, camadaDesenhos, ...elementos, bola);
  quadro.dataset.ferramenta = ferramenta;
}

// ---------- Desenhos (setas, círculos e quadrados) ----------

const SVG_NS = "http://www.w3.org/2000/svg";
let camadaDesenhos = null;
let ferramenta = "mover";
let corDesenho = "#ffffff";

// Coordenadas do campo → unidades do SVG (metros do quadro, já rodados se estiver de pé).
function paraSvg(x, y) {
  return eVertical
    ? { sx: (y - Y_MIN) * M_Y, sy: (X_MAX - x) * M_X }
    : { sx: (x - X_MIN) * M_X, sy: (y - Y_MIN) * M_Y };
}

function formaSvg(d) {
  const a = paraSvg(d.x1, d.y1), b = paraSvg(d.x2, d.y2);
  let e;
  if (d.tipo === "seta" || d.tipo === "linha") {
    e = document.createElementNS(SVG_NS, "line");
    e.setAttribute("x1", a.sx); e.setAttribute("y1", a.sy);
    e.setAttribute("x2", b.sx); e.setAttribute("y2", b.sy);
    if (d.tipo === "seta") e.setAttribute("marker-end", `url(#ponta-${d.cor.slice(1)})`);
  } else if (d.tipo === "circulo") {
    e = document.createElementNS(SVG_NS, "ellipse");
    e.setAttribute("cx", (a.sx + b.sx) / 2); e.setAttribute("cy", (a.sy + b.sy) / 2);
    e.setAttribute("rx", Math.abs(b.sx - a.sx) / 2); e.setAttribute("ry", Math.abs(b.sy - a.sy) / 2);
  } else {
    e = document.createElementNS(SVG_NS, "rect");
    e.setAttribute("x", Math.min(a.sx, b.sx)); e.setAttribute("y", Math.min(a.sy, b.sy));
    e.setAttribute("width", Math.abs(b.sx - a.sx)); e.setAttribute("height", Math.abs(b.sy - a.sy));
    e.setAttribute("rx", 0.6);
  }
  e.setAttribute("class", `desenho ${d.tipo}`);
  e.style.setProperty("--c", d.cor);
  e.dataset.id = d.id;
  return e;
}

function escolherFerramenta(nova) {
  ferramenta = nova;
  quadro.dataset.ferramenta = nova;
  for (const b of document.querySelectorAll(".ferramenta")) {
    const ativa = b.dataset.ferramenta === nova;
    b.classList.toggle("ativa", ativa);
    b.setAttribute("aria-checked", ativa);
  }
}
for (const b of document.querySelectorAll(".ferramenta")) {
  b.setAttribute("role", "radio");
  b.addEventListener("click", () => escolherFerramenta(b.dataset.ferramenta));
}
for (const b of document.querySelectorAll(".cor-desenho")) {
  b.setAttribute("role", "radio");
  b.addEventListener("click", () => {
    corDesenho = b.dataset.cor;
    for (const o of document.querySelectorAll(".cor-desenho")) {
      o.classList.toggle("ativa", o === b);
      o.setAttribute("aria-checked", o === b);
    }
    if (ferramenta === "mover" || ferramenta === "borracha") escolherFerramenta("seta");
  });
}
document.getElementById("tatica-limpar").addEventListener("click", () => {
  if (!estado.desenhos.length && !estado.destaques.length) return;
  estado.desenhos = [];
  estado.destaques = [];
  guardar();
  desenhar();
});

let traco = null; // desenho a ser feito agora

// inicio: ponto de partida (por omissão, onde se carregou); tipo: por omissão, a ferramenta escolhida.
function comecarDesenho(e, tipo = ferramenta, inicio = null) {
  const p = inicio || doEcra(e.clientX, e.clientY);
  const d = { id: `d${Date.now()}${Math.random().toString(36).slice(2, 5)}`, tipo, cor: corDesenho,
              x1: p.x, y1: p.y, x2: p.x, y2: p.y };
  const forma = formaSvg(d);
  camadaDesenhos.append(forma);
  quadro.setPointerCapture(e.pointerId);
  // Desenhos com a ferramenta escolhida (não o clique direito) voltam depois ao modo de mover.
  traco = { d, forma, voltarAMover: tipo === ferramenta };
}

function continuarDesenho(e) {
  const p = doEcra(e.clientX, e.clientY);
  traco.d.x2 = p.x;
  traco.d.y2 = p.y;
  const nova = formaSvg(traco.d);
  traco.forma.replaceWith(nova);
  traco.forma = nova;
}

function acabarDesenho() {
  const { d, forma, voltarAMover } = traco;
  traco = null;
  const a = paraSvg(d.x1, d.y1), b = paraSvg(d.x2, d.y2);
  // Ignora cliques sem arrastar (desenhos minúsculos).
  if (Math.hypot(b.sx - a.sx, b.sy - a.sy) < 1.5) {
    forma.remove();
    return;
  }
  estado.desenhos.push(d);
  guardar();
  // Normalmente só se faz um desenho de cada vez: volta-se logo a mover os ímanes.
  if (voltarAMover) escolherFerramenta("mover");
}

// ---------- Arrastar ----------

let arrasto = null;
let ultimoToque = { id: null, t: 0 };
let direito = null; // clique direito: destacar (sem arrastar) ou desenhar seta (a arrastar)

// Íman que está debaixo do ponteiro (funciona mesmo com outra ferramenta escolhida).
function imanNoPonto(clientX, clientY) {
  for (const e of [...quadro.querySelectorAll(".iman:not(.bola-tatica)")].reverse()) {
    const r = e.getBoundingClientRect();
    if (Math.hypot(clientX - (r.left + r.width / 2), clientY - (r.top + r.height / 2)) <= r.width / 2 + 2) return e;
  }
  return null;
}

function apagarUltimoDesenho() {
  const ultimo = estado.desenhos.pop();
  if (!ultimo) return;
  camadaDesenhos.querySelector(`[data-id="${ultimo.id}"]`)?.remove();
  guardar();
}

function alternarDestaque(id) {
  const i = estado.destaques.indexOf(id);
  if (i >= 0) estado.destaques.splice(i, 1);
  else estado.destaques.push(id);
  quadro.querySelector(`.iman[data-id="${id}"]`)?.classList.toggle("destacado", i < 0);
  guardar();
}

quadro.addEventListener("contextmenu", (e) => e.preventDefault());

quadro.addEventListener("pointerdown", (e) => {
  if (e.button === 2) {
    e.preventDefault();
    const alvo = imanNoPonto(e.clientX, e.clientY);
    quadro.setPointerCapture(e.pointerId);
    direito = { id: alvo?.dataset.id || null, x0: e.clientX, y0: e.clientY };
    return;
  }
  if (e.button > 0) return;
  if (ferramenta === "borracha") {
    const forma = e.target.closest(".desenho");
    if (forma) {
      estado.desenhos = estado.desenhos.filter((d) => d.id !== forma.dataset.id);
      forma.remove();
      guardar();
    }
    return;
  }
  if (ferramenta !== "mover") {
    e.preventDefault();
    comecarDesenho(e);
    return;
  }
  const alvo = e.target.closest(".iman");
  if (!alvo || e.button > 0) return;
  e.preventDefault();
  alvo.setPointerCapture(e.pointerId);
  alvo.classList.add("a-mover");
  arrasto = { alvo, id: alvo.dataset.id, x0: e.clientX, y0: e.clientY, moveu: false, destacou: false };
  // No telemóvel não há clique direito: carregar sem mexer durante meio segundo destaca o jogador.
  if (e.pointerType !== "mouse" && arrasto.id !== "bola") {
    const atual = arrasto;
    atual.temporizador = setTimeout(() => {
      if (arrasto !== atual || atual.moveu) return;
      atual.destacou = true;
      alternarDestaque(atual.id);
    }, 500);
  }
});

quadro.addEventListener("pointermove", (e) => {
  if (traco) return continuarDesenho(e);
  if (direito) {
    if (Math.hypot(e.clientX - direito.x0, e.clientY - direito.y0) > 5) {
      // Começa uma seta: a partir do centro do jogador, se o clique foi num jogador.
      const inicio = direito.id ? { ...estado.pos[direito.id] } : doEcra(direito.x0, direito.y0);
      direito = null;
      comecarDesenho(e, "seta", inicio);
      continuarDesenho(e);
    }
    return;
  }
  if (!arrasto) return;
  if (Math.hypot(e.clientX - arrasto.x0, e.clientY - arrasto.y0) > 3) arrasto.moveu = true;
  if (!arrasto.moveu) return;
  const p = doEcra(e.clientX, e.clientY);
  if (arrasto.id === "bola") estado.bola = p;
  else estado.pos[arrasto.id] = p;
  aplicarPosicao(arrasto.alvo, p);
});

function largar() {
  if (traco) return acabarDesenho();
  if (direito) {
    // Clique direito sem arrastar: num jogador destaca-o (ou tira o destaque);
    // num sítio vazio apaga o último desenho.
    if (direito.id) alternarDestaque(direito.id);
    else apagarUltimoDesenho();
    direito = null;
    return;
  }
  if (!arrasto) return;
  const { alvo, id, moveu, destacou } = arrasto;
  clearTimeout(arrasto.temporizador);
  alvo.classList.remove("a-mover");
  arrasto = null;
  if (moveu) {
    guardar();
    return;
  }
  if (destacou) return;
  // Duplo toque (ou duplo clique) num íman sem jogador: dar-lhe um nome.
  const agora = Date.now();
  if (ultimoToque.id === id && agora - ultimoToque.t < 350) {
    ultimoToque = { id: null, t: 0 };
    renomear(id);
  } else {
    ultimoToque = { id, t: agora };
  }
}
quadro.addEventListener("pointerup", largar);
quadro.addEventListener("pointercancel", largar);

// Teclado: setas movem o íman selecionado.
quadro.addEventListener("keydown", (e) => {
  const alvo = e.target.closest(".iman");
  if (!alvo) return;
  const passos = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (e.key === "Enter") return renomear(alvo.dataset.id);
  if (!passos[e.key]) return;
  e.preventDefault();
  let [dx, dy] = passos[e.key];
  if (eVertical) [dx, dy] = [-dy, dx];
  const id = alvo.dataset.id;
  const p = id === "bola" ? estado.bola : estado.pos[id];
  const novo = {
    x: Math.min(X_MAX, Math.max(X_MIN, p.x + dx * 2)),
    y: Math.min(Y_MAX, Math.max(Y_MIN, p.y + dy * 2)),
  };
  if (id === "bola") estado.bola = novo;
  else estado.pos[id] = novo;
  aplicarPosicao(alvo, novo);
  guardar();
});

function renomear(id) {
  const im = imanes.find((i) => i.id === id);
  if (!im || im.jogador) return; // os jogadores do plantel já têm nome
  const nome = prompt("Nome para este íman:", estado.nomes[id] || "");
  if (nome === null) return;
  if (nome.trim()) estado.nomes[id] = nome.trim().slice(0, 24);
  else delete estado.nomes[id];
  guardar();
  desenhar();
  quadro.querySelector(`[data-id="${id}"]`)?.focus();
}

// Grava logo cada alteração, uma de cada vez (por ordem), para não se perder nada ao sair da página.
let filaGravacao = Promise.resolve();
function guardar() {
  const team_id = equipa.team_id;
  const copia = JSON.parse(JSON.stringify(estado));
  filaGravacao = filaGravacao.then(() => guardarQuadro(team_id, copia)).catch(console.error);
}

// ---------- Controlos ----------

selFormacao.addEventListener("change", () => {
  estado.formacao = selFormacao.value;
  formarNos(estado.formacao);
  guardar();
  desenhar();
});
selFormacaoAdv.addEventListener("change", () => {
  estado.formacaoAdv = selFormacaoAdv.value;
  formarAdv(estado.formacaoAdv);
  guardar();
  desenhar();
});
for (const input of [corAdv1, corAdv2]) {
  input.addEventListener("input", () => {
    estado.corAdv1 = corAdv1.value;
    estado.corAdv2 = corAdv2.value;
    guardar();
    desenhar();
  });
}
function usarFormacao(f) {
  estado.formacao = f;
  selFormacao.value = f;
  formarNos(f);
  guardar();
  desenhar();
  fecharOpcoes();
}
btnUltimoOnze.addEventListener("click", () => usarFormacao("ultimo"));
btnUsarTatica.addEventListener("click", () => usarFormacao("tatica"));

// Modo: padrão, a atacar ou a defender. Muda as duas equipas (e a bola) de sítio.
const botoesModo = [...document.querySelectorAll(".modo-quadro")];
function marcarModo() {
  for (const b of botoesModo) {
    const ativo = b.dataset.modo === (estado.modo || "padrao");
    b.classList.toggle("ativo", ativo);
    b.setAttribute("aria-checked", ativo);
  }
}
for (const b of botoesModo) {
  b.setAttribute("role", "radio");
  b.addEventListener("click", () => {
    estado.modo = b.dataset.modo;
    formarNos(estado.formacao);
    formarAdv(estado.formacaoAdv);
    estado.bola = { x: modo().bola, y: 50 };
    marcarModo();
    guardar();
    desenhar();
  });
}

// Em ecrãs estreitos as opções abrem por cima do quadro.
const lateral = document.getElementById("lateral-tatica");
const btnOpcoes = document.getElementById("btn-opcoes-tatica");
function fecharOpcoes() {
  lateral.classList.remove("aberto");
  btnOpcoes.setAttribute("aria-expanded", "false");
}
btnOpcoes.addEventListener("click", () => {
  const aberto = lateral.classList.toggle("aberto");
  btnOpcoes.setAttribute("aria-expanded", aberto);
});
document.addEventListener("pointerdown", (e) => {
  if (lateral.classList.contains("aberto") && !lateral.contains(e.target) && !btnOpcoes.contains(e.target)) fecharOpcoes();
});

document.getElementById("tatica-repor").addEventListener("click", () => {
  estado.pos = {};
  estado.bola = { x: modo().bola, y: 50 };
  formarNos(estado.formacao);
  formarAdv(estado.formacaoAdv);
  guardar();
  desenhar();
});
// ---------- Tamanho: o quadro ocupa o espaço livre do ecrã, sem scroll ----------

const LARGURA = (X_MAX - X_MIN) * M_X;
const ALTURA = (Y_MAX - Y_MIN) * M_Y;

function ajustarTamanho() {
  if (!equipa || areaQuadro.closest("[hidden]")) return;
  const w = areaQuadro.clientWidth, h = areaQuadro.clientHeight;
  if (!w || !h) return;
  const escalaDeitado = Math.min(w / LARGURA, h / ALTURA);
  const escalaDePe = Math.min(w / ALTURA, h / LARGURA);
  const vertical = escalaDePe > escalaDeitado * 1.15;
  const escala = vertical ? escalaDePe : escalaDeitado;
  quadro.style.width = `${Math.floor((vertical ? ALTURA : LARGURA) * escala)}px`;
  quadro.style.height = `${Math.floor((vertical ? LARGURA : ALTURA) * escala)}px`;
  if (vertical !== eVertical || !quadro.childElementCount) {
    eVertical = vertical;
    desenhar();
  }
}
new ResizeObserver(ajustarTamanho).observe(areaQuadro);

// ---------- Ecrã ----------

export async function mostrarTatica(eq) {
  equipa = eq;
  jogadores = listarJogadores(equipa.team_id);

  const nos = jogadores.map((j) => ({ id: `j${j.id_jogador}`, lado: "nos", jogador: j }));
  for (let k = 0; nos.length < IMANES_POR_EQUIPA; k++) nos.push({ id: `n${k}`, lado: "nos" });
  const adv = Array.from({ length: IMANES_POR_EQUIPA }, (_, k) => ({ id: `a${k}`, lado: "adv" }));
  imanes = [...nos, ...adv];

  onzeAnterior = ultimoOnze(equipa.team_id);
  taticaEquipa = listarTatica(equipa.team_id);
  const jogoAnterior = listarJogos(equipa.team_id).find((j) => j.modo === "detalhado");
  btnUltimoOnze.hidden = !onzeAnterior.length;
  textoUltimoOnze.hidden = !onzeAnterior.length;
  opcaoUltimo.hidden = opcaoUltimo.disabled = !onzeAnterior.length;
  btnUsarTatica.hidden = !taticaEquipa.length;
  opcaoTatica.hidden = opcaoTatica.disabled = !taticaEquipa.length;
  if (jogoAnterior) {
    const { dia, mes, ano } = formatarData(jogoAnterior.data);
    textoUltimoOnze.textContent = `Do jogo com ${jogoAnterior.nome_adversario}, ${dia} ${mes} ${ano}.`;
  }
  fecharOpcoes();

  estado = obterQuadro(equipa.team_id) || estadoNovo();
  if (estado.formacao === "ultimo" && !onzeAnterior.length) estado.formacao = "4-3-3";
  if (estado.formacao === "tatica" && !taticaEquipa.length) estado.formacao = "4-3-3";
  estado.modo ||= "padrao";
  estado.desenhos ||= [];
  const ids = new Set(imanes.map((i) => i.id));
  estado.destaques = (estado.destaques || []).filter((id) => ids.has(id));
  // Esquece ímanes que já não existem (ex.: jogador apagado).
  for (const id of Object.keys(estado.pos)) if (!ids.has(id)) delete estado.pos[id];

  if (!Object.keys(estado.pos).length) {
    formarNos(estado.formacao);
    formarAdv(estado.formacaoAdv);
  } else {
    // Ímanes novos (ex.: jogador acabado de criar) vão para o banco.
    const novos = imanes.filter((i) => !estado.pos[i.id]);
    for (const lado of ["nos", "adv"]) {
      const doLado = novos.filter((i) => i.lado === lado);
      const x = lado === "nos" ? -10.5 : 110.5;
      posicoesBanco(doLado.length, x).forEach((p, k) => (estado.pos[doLado[k].id] = p));
    }
    if (!ids.has(estado.gr)) estado.gr = null;
  }

  selFormacao.value = estado.formacao;
  marcarModo();
  selFormacaoAdv.value = estado.formacaoAdv;
  corAdv1.value = estado.corAdv1;
  corAdv2.value = estado.corAdv2;
  desenhar();
  ajustarTamanho();
}
