// Tipos de evento de um jogo, ícones e minutos (45+2).
import { el } from "./util.js";

export const TIPOS = {
  golo: { nome: "Golo", icone: "⚽" },
  autogolo: { nome: "Autogolo", icone: "⚽" },
  remate: { nome: "Remate", icone: "🎯" },
  canto: { nome: "Canto", icone: "⛳" },
  falta: { nome: "Falta", icone: "✋" },
  amarelo: { nome: "Amarelo", icone: "" },
  encarnado: { nome: "Vermelho", icone: "" },
  substituicao: { nome: "Substituição", icone: "⇄" },
  intervalo: { nome: "Intervalo", icone: "½" },
  fim_jogo: { nome: "Fim de jogo", icone: "🏁" },
  penalti: { nome: "Penálti", icone: "🥅" },
  titular: { nome: "Titular", icone: "" },
  suplente: { nome: "Suplente", icone: "" },
  momento: { nome: "Momento", icone: "★" },
};

// Imagens dos eventos (icons/eventos). Os outros (substituição, intervalo, fim) são texto.
const IMAGENS = {
  golo: "golo",
  autogolo: "autogolo",
  remate: "remate",
  canto: "canto",
  falta: "falta",
  amarelo: "amarelo",
  encarnado: "encarnado",
  penalti: "penalti",
  momento: "momento",
};

// Ícone de um evento. No penálti, o resultado escolhe a baliza: verde se marcado, vermelha se falhado ou defendido.
export function iconeEvento(tipo, resultado = null) {
  let imagem = IMAGENS[tipo];
  if (tipo === "penalti" && resultado) imagem = resultado === "golo" ? "penalti-marcado" : "penalti-falhado";
  if (imagem) {
    return el("span", { class: `icone-evento ${tipo}`, "aria-hidden": "true" }, el("img", { src: `icons/eventos/${imagem}.png`, alt: "", draggable: "false" }));
  }
  return el("span", { class: `icone-evento ${tipo}`, "aria-hidden": "true" }, TIPOS[tipo]?.icone || "");
}

// "45+2'" ; sem minuto devolve "".
export function textoMinuto(ev) {
  if (ev.minuto == null) return "";
  return ev.minuto_extra ? `${ev.minuto}+${ev.minuto_extra}'` : `${ev.minuto}'`;
}

// Lê "67" ou "45+2". Vazio dá { minuto: null }. Texto inválido dá null.
export function lerMinuto(texto) {
  const t = String(texto ?? "").trim().replace(/'$/, "");
  if (!t) return { minuto: null, minuto_extra: null };
  const m = t.match(/^(\d{1,3})(?:\s*\+\s*(\d{1,2}))?$/);
  if (!m) return null;
  return { minuto: Number(m[1]), minuto_extra: m[2] ? Number(m[2]) : null };
}

// Equipa que beneficia do evento no marcador: um autogolo conta para o outro lado; um penálti só se for golo.
export function equipaDoGolo(ev) {
  if (ev.tipo === "golo") return ev.equipa;
  if (ev.tipo === "penalti") return ev.resultado === "golo" ? ev.equipa : null;
  if (ev.tipo === "autogolo") return ev.equipa === "nossa" ? "adversario" : "nossa";
  return null;
}

export const RESULTADOS_PENALTI = { golo: "Golo", falhado: "Falhado (fora)", defendido: "Defendido" };
export const RESULTADOS_REMATE = { baliza: "À baliza", fora: "Para fora" };

// Remates à baliza: os remates com resultado "baliza", os golos e os penáltis marcados ou defendidos.
// Um remate à baliza é sempre um remate, mas nem todos os remates vão à baliza.
export function eRemate(ev) {
  return ev.tipo === "remate" || ev.tipo === "golo" || ev.tipo === "penalti";
}
export function eRemateBaliza(ev) {
  return (
    (ev.tipo === "remate" && ev.resultado === "baliza") ||
    ev.tipo === "golo" ||
    (ev.tipo === "penalti" && (ev.resultado === "golo" || ev.resultado === "defendido"))
  );
}
