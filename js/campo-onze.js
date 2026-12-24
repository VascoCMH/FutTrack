// Meio-campo com os lugares do onze (para escolher os titulares e para ver quem está em campo).
import { el, camisolaJogador } from "./util.js";
import { POSICOES, NIVEIS } from "./posicoes.js";
import { nomeMostrado } from "./vista-plantel.js";
import { lugar as lugarNum } from "./lugares.js";
import { t, pos } from "./i18n.js";

// x (0 = a nossa baliza, 50 = meio-campo) passa a "top"; y (largura) passa a "left".
function topo(x) {
  return 92 - (Math.min(x, 50) / 50) * 84;
}

// Os 24 lugares da grelha de escolha do onze estão em lugares.js (cada um com o número de 1 a 24).
export { LUGARES as LUGARES_ONZE } from "./lugares.js";

export function nivelNaPosicao(jogador, pos) {
  return jogador?.posicoes?.find((p) => p.posicao === pos)?.nivel || 0;
}

// lugares: [{ pos, x, y, jogador }]
// opções: equipa, ativo (índice do lugar escolhido), aoClicar(índice), mostrarNivel,
//         simbolos(lugar) -> elementos a mostrar no canto superior direito do jogador
//         simbolosEsq(lugar) -> elementos a mostrar no canto superior esquerdo (golos e assistências)
export function campoOnze(lugares, { equipa, ativo = null, aoClicar = null, mostrarNivel = false, simbolos = null, simbolosEsq = null } = {}) {
  const campo = el(
    "div",
    { class: `campo-onze${aoClicar ? " editavel" : ""}` },
    el("div", { class: "co-meio" }),
    el("div", { class: "co-circulo" }),
    el("div", { class: "co-area" }),
    el("div", { class: "co-pequena-area" }),
    el("div", { class: "co-baliza" }),
    el("div", { class: "co-arco" })
  );
  lugares.forEach((l, i) => {
    const j = l.jogador;
    const nivel = j ? nivelNaPosicao(j, l.pos) : 0;
    const props = {
      class: `lugar${j ? " ocupado" : " vazio"}${i === ativo ? " ativo" : ""}`,
      "--l": `${l.y}%`,
      "--t": `${topo(l.x)}%`,
      title: j
        ? `${pos(l.pos)}: ${nomeMostrado(j)}${mostrarNivel ? ` (${t(nivel ? NIVEIS[nivel] : "fora de posição")})` : ""}`
        : `${pos(l.pos)}: ${t("lugar vazio")}`,
    };
    const filhos = [
      j
        ? camisolaJogador(equipa, j)
        : el("span", { class: "lugar-vazio" }, "+"),
      mostrarNivel && j ? el("span", { class: `nivel-lugar nivel-${nivel}`, title: nivel ? NIVEIS[nivel] : "Fora de posição" }) : null,
      el("span", { class: "lugar-pos" }, pos(l.pos)),
      j ? el("span", { class: "lugar-nome" }, nomeMostrado(j)) : null,
    ];
    const sim = simbolos ? (simbolos(l) || []).filter(Boolean) : [];
    if (sim.length) filhos.push(el("span", { class: "simbolos-lugar" }, ...sim));
    const simEsq = simbolosEsq ? (simbolosEsq(l) || []).filter(Boolean) : [];
    if (simEsq.length) filhos.push(el("span", { class: "simbolos-lugar esq" }, ...simEsq));
    let no;
    if (aoClicar) {
      no = el("button", { type: "button", ...props }, ...filhos);
      no.addEventListener("click", () => aoClicar(i));
    } else {
      no = el("div", props, ...filhos);
    }
    campo.append(no);
  });
  return campo;
}

// Coordenadas de uma posição quando não está na formação (POSICOES usa o campo inteiro, de pé).
export function lugarPorDefeito(pos) {
  const p = POSICOES.find((q) => q.id === pos) || POSICOES.find((q) => q.id === "MC");
  return { x: (100 - p.y) / 2, y: p.x };
}

// Separa jogadores que ficaram no mesmo sítio (ex.: dois DC sem coordenadas).
export function afastar(lugares) {
  const todos = lugares.map((l) => ({ ...l }));
  const desvios = [0, 16, -16, 32, -32, 8, -8, 24, -24];
  for (let i = 0; i < todos.length; i++) {
    const base = todos[i].y;
    for (const d of desvios) {
      const y = Math.max(6, Math.min(94, base + d));
      const perto = todos.slice(0, i).some((o) => Math.abs(todos[i].x - o.x) < 4 && Math.abs(y - o.y) < 12);
      if (!perto) {
        todos[i].y = y;
        break;
      }
    }
  }
  return todos;
}

// Lugares do onze inicial a partir dos eventos "titular" (cada um com o número do lugar onde foi posto).
export function lugaresTitulares(titulares, jogadores) {
  return afastar(
    titulares
      .filter((ev) => jogadores.get(ev.participante1))
      .map((ev) => {
        const pos = ev.posicao || "MC";
        const l = ev.lugar != null ? lugarNum(ev.lugar) : null;
        const c = l ? { x: l.x, y: l.y } : lugarPorDefeito(pos);
        return { pos, x: c.x, y: c.y, jogador: jogadores.get(ev.participante1) };
      })
  );
}
