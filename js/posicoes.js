// Posições do campo e níveis de competência de cada jogador.
import { el } from "./util.js";
import { t, pos } from "./i18n.js";

// x e y em percentagem do campo (o ataque é para cima).
export const POSICOES = [
  { id: "PL", nome: "Ponta de lança", x: 50, y: 10 },
  { id: "MOE", nome: "Médio ofensivo esquerdo", x: 16, y: 26 },
  { id: "MOC", nome: "Médio ofensivo centro", x: 50, y: 26 },
  { id: "MOD", nome: "Médio ofensivo direito", x: 84, y: 26 },
  { id: "ME", nome: "Médio esquerdo", x: 16, y: 45 },
  { id: "MC", nome: "Médio centro", x: 50, y: 45 },
  { id: "MD", nome: "Médio direito", x: 84, y: 45 },
  { id: "ALE", nome: "Ala esquerdo", x: 16, y: 62 },
  { id: "MDC", nome: "Médio defensivo", x: 50, y: 62 },
  { id: "ALD", nome: "Ala direito", x: 84, y: 62 },
  { id: "DE", nome: "Defesa esquerdo", x: 16, y: 77 },
  { id: "DC", nome: "Defesa central", x: 50, y: 77 },
  { id: "DD", nome: "Defesa direito", x: 84, y: 77 },
  { id: "GR", nome: "Guarda-redes", x: 50, y: 93 },
];

export const NIVEIS = {
  4: "Natural",
  3: "Eficiente",
  2: "Competente",
  1: "Pouco eficaz",
};

// Ordem usada para mostrar as posições em texto (da baliza para o ataque).
export const ORDEM = ["GR", "DD", "DC", "DE", "ALD", "ALE", "MDC", "MD", "MC", "ME", "MOD", "MOC", "MOE", "PL"];

export function nomePosicao(id) {
  return POSICOES.find((p) => p.id === id)?.nome || id;
}

// "DC, MDC": posições onde o jogador é Natural (ou as melhores, se não tiver nenhuma Natural).
export function resumoPosicoes(posicoes) {
  if (!posicoes.length) return "Sem posição";
  const melhor = Math.max(...posicoes.map((p) => p.nivel));
  return posicoes
    .filter((p) => p.nivel === melhor)
    .map((p) => p.posicao)
    .sort((a, b) => ORDEM.indexOf(a) - ORDEM.indexOf(b))
    .map(pos)
    .join(", ");
}

// Desenha o campo com as posições.
//   niveis: objeto { "DC": 4, ... }
//   aoClicar(id): se for dado, o campo fica editável.
export function campoPosicoes(niveis, aoClicar = null) {
  const campo = el("div", { class: `campo-posicoes${aoClicar ? " editavel" : ""}` });
  campo.append(
    el("div", { class: "linha-meio" }),
    el("div", { class: "circulo-central" }),
    el("div", { class: "area area-cima" }),
    el("div", { class: "area area-baixo" })
  );
  for (const p of POSICOES) {
    const nivel = niveis[p.id] || 0;
    const titulo = `${t(p.nome)}: ${t(nivel ? NIVEIS[nivel] : "Não joga")}`;
    const ponto = el(
      aoClicar ? "button" : "span",
      {
        class: `ponto nivel-${nivel}`,
        title: titulo,
        "aria-label": titulo,
        style: { left: `${p.x}%`, top: `${p.y}%` },
      },
      pos(p.id)
    );
    if (aoClicar) {
      ponto.type = "button";
      ponto.addEventListener("click", () => aoClicar(p.id));
    }
    campo.append(ponto);
  }
  return campo;
}

export function legendaNiveis() {
  return el(
    "div",
    { class: "legenda-niveis" },
    ...[4, 3, 2, 1].map((n) =>
      el("span", { class: "item-legenda" }, el("span", { class: `ponto-legenda nivel-${n}` }), NIVEIS[n])
    )
  );
}
