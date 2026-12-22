// Os 24 lugares do campo onde se pode pôr um jogador (como no Football Manager).
// Cada lugar tem um número de 1 a 24, que é o que fica guardado na base de dados
// (eventos.lugar no onze de cada jogo, e tatica.lugar_com_bola / lugar_sem_bola).
//
//   1–3   pontas de lança (PL)
//   4–8   médios ofensivos (MOE, MOC ×3, MOD)
//   9–13  médios (ME, MC ×3, MD)
//   14–18 alas e médios defensivos (ALE, MDC ×3, ALD)
//   19–23 defesas (DE, DC ×3, DD)
//   24    guarda-redes (GR)
//
// x: profundidade, de 0 (a nossa baliza) a 50 (o meio-campo); y: largura, de 0 (esquerda) a 100 (direita).
// top: altura da linha na grelha de escolha (em %).
// Não mudar a ordem: os números já guardados deixavam de corresponder ao mesmo lugar.

const LINHAS = [
  { x: 49, top: 9, lugares: [null, "PL", "PL", "PL", null] },
  { x: 40, top: 25, lugares: ["MOE", "MOC", "MOC", "MOC", "MOD"] },
  { x: 31, top: 41, lugares: ["ME", "MC", "MC", "MC", "MD"] },
  { x: 22, top: 57, lugares: ["ALE", "MDC", "MDC", "MDC", "ALD"] },
  { x: 13, top: 73, lugares: ["DE", "DC", "DC", "DC", "DD"] },
  { x: 3, top: 89, lugares: [null, null, "GR", null, null] },
];
const COLUNAS = [10, 30, 50, 70, 90];

export const LUGARES = LINHAS.flatMap((linha) =>
  linha.lugares.map((pos, k) => (pos ? { pos, x: linha.x, y: COLUNAS[k], top: linha.top } : null)).filter(Boolean)
).map((l, i) => ({ ...l, num: i + 1 }));

export const TOTAL_LUGARES = LUGARES.length; // 24

export function lugar(num) {
  return LUGARES[num - 1] || null;
}

// Lugar livre mais adequado para uma posição: o da mesma posição mais perto de (x, y),
// ou, se não houver nenhum livre dessa posição, o lugar livre mais perto.
//   ocupados: Set de números de lugar já usados.
export function lugarParaPosicao(pos, ocupados = new Set(), x = null, y = null) {
  const livres = LUGARES.filter((l) => !ocupados.has(l.num));
  const ref = LUGARES.find((l) => l.pos === pos);
  const rx = x ?? ref?.x ?? 31;
  const ry = y ?? 50;
  const dist = (l) => (l.pos === pos ? 0 : 1000) + (l.x - rx) ** 2 + ((l.y - ry) * 0.65) ** 2;
  return livres.sort((a, b) => dist(a) - dist(b))[0] || null;
}
