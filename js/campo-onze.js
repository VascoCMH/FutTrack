// Meio-campo com os lugares do onze (para escolher os titulares e para ver quem está em campo).
import { el, corTexto } from "./util.js";
import { POSICOES, NIVEIS } from "./posicoes.js";
import { nomeMostrado } from "./vista-plantel.js";

// x (0 = a nossa baliza, 50 = meio-campo) passa a "top"; y (largura) passa a "left".
function topo(x) {
  return 92 - (Math.min(x, 50) / 50) * 84;
}

export function nivelNaPosicao(jogador, pos) {
  return jogador?.posicoes?.find((p) => p.posicao === pos)?.nivel || 0;
}

// lugares: [{ pos, x, y, jogador }]
// opções: equipa, ativo (índice do lugar escolhido), aoClicar(índice), mostrarNivel, extra(lugar) -> elemento
export function campoOnze(lugares, { equipa, ativo = null, aoClicar = null, mostrarNivel = false, extra = null } = {}) {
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
      mostrarNivel && j ? el("span", { class: `nivel-lugar nivel-${nivel}` }) : null,
      el("span", { class: "lugar-pos" }, l.pos),
      j ? el("span", { class: "lugar-nome" }, nomeMostrado(j)) : null,
      extra ? extra(l) : null,
    ];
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

// Põe os jogadores em campo nos lugares da formação; os que sobram vão para o lugar normal da posição.
//   emCampo: Map id_jogador -> posição ; jogadores: Map id -> jogador ; formacao: [[pos, x, y], ...] ou null
export function lugaresEmCampo(emCampo, jogadores, formacao) {
  const livres = (formacao || []).map(([pos, x, y]) => ({ pos, x, y, jogador: null }));
  const resto = [];
  for (const [id, pos] of emCampo) {
    const j = jogadores.get(id);
    if (!j) continue;
    const lugar = livres.find((l) => !l.jogador && l.pos === pos);
    if (lugar) lugar.jogador = j;
    else resto.push({ pos: pos || "MC", jogador: j });
  }
  // Os que não têm lugar na formação vão para um lugar vazio, se houver; senão, para o lugar da posição.
  const ocupados = livres.filter((l) => l.jogador);
  const vazios = livres.filter((l) => !l.jogador);
  const extra = [];
  for (const r of resto) {
    const v = vazios.shift();
    if (v) extra.push({ ...v, pos: r.pos, jogador: r.jogador });
    else extra.push({ ...lugarPorDefeito(r.pos), pos: r.pos, jogador: r.jogador });
  }
  // Separa jogadores que ficaram no mesmo sítio.
  const todos = [...ocupados, ...extra];
  for (let i = 0; i < todos.length; i++) {
    for (let k = 0; k < i; k++) {
      if (Math.abs(todos[i].x - todos[k].x) < 3 && Math.abs(todos[i].y - todos[k].y) < 8) {
        todos[i] = { ...todos[i], y: Math.min(94, todos[i].y + 16) };
      }
    }
  }
  return todos;
}
