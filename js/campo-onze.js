// Meio-campo com os lugares do onze (para escolher os titulares e para ver quem está em campo).
import { el, corTexto } from "./util.js";
import { POSICOES, NIVEIS } from "./posicoes.js";
import { nomeMostrado } from "./vista-plantel.js";

// x (0 = a nossa baliza, 50 = meio-campo) passa a "top"; y (largura) passa a "left".
function topo(x) {
  return 92 - (Math.min(x, 50) / 50) * 84;
}

// Todos os lugares possíveis para escolher o onze (como no Football Manager): 5 colunas por linha.
//   x, y: sítio guardado no evento "titular" (x de 0, a nossa baliza, a 50; y de 0 a 100, a largura)
//   top: altura da linha no campo de escolha (em %)
const LINHAS = [
  { x: 49, top: 9, lugares: [[null], ["PL"], ["PL"], ["PL"], [null]] },
  { x: 40, top: 25, lugares: [["MOE"], ["MOC"], ["MOC"], ["MOC"], ["MOD"]] },
  { x: 31, top: 41, lugares: [["ME"], ["MC"], ["MC"], ["MC"], ["MD"]] },
  { x: 22, top: 57, lugares: [["ALE"], ["MDC"], ["MDC"], ["MDC"], ["ALD"]] },
  { x: 13, top: 73, lugares: [["DE"], ["DC"], ["DC"], ["DC"], ["DD"]] },
  { x: 3, top: 89, lugares: [[null], [null], ["GR"], [null], [null]] },
];
const COLUNAS = [10, 30, 50, 70, 90];

export const LUGARES_ONZE = LINHAS.flatMap((linha) =>
  linha.lugares
    .map(([pos], k) => (pos ? { id: `${pos}-${COLUNAS[k]}`, pos, x: linha.x, y: COLUNAS[k], top: linha.top } : null))
    .filter(Boolean)
);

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
        ? `${l.pos}: ${nomeMostrado(j)}${mostrarNivel ? ` (${nivel ? NIVEIS[nivel] : "fora de posição"})` : ""}`
        : `${l.pos}: lugar vazio`,
    };
    const filhos = [
      j
        ? el(
            "span",
            { class: "camisola", "--cor1": equipa.cor_principal, "--cor2": equipa.cor_secundaria, "--texto": corTexto(equipa.cor_principal) },
            j.numero ?? "–"
          )
        : el("span", { class: "lugar-vazio" }, "+"),
      mostrarNivel && j ? el("span", { class: `nivel-lugar nivel-${nivel}`, title: nivel ? NIVEIS[nivel] : "Fora de posição" }) : null,
      el("span", { class: "lugar-pos" }, l.pos),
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

// Lugares do onze inicial a partir dos eventos "titular" (com as coordenadas onde foram postos).
export function lugaresTitulares(titulares, jogadores) {
  return afastar(
    titulares
      .filter((ev) => jogadores.get(ev.participante1))
      .map((ev) => {
        const pos = ev.posicao || "MC";
        const c = ev.pos_x != null ? { x: ev.pos_x, y: ev.pos_y } : lugarPorDefeito(pos);
        return { pos, x: c.x, y: c.y, jogador: jogadores.get(ev.participante1) };
      })
  );
}
