// Arranque da app e navegação entre ecrãs (#/, #/equipa/ID e #/jogo/ID).
import "./i18n.js"; // primeiro: traduz o ecrã antes de tudo o resto
import { iniciarBaseDados } from "./db.js";
import { mostrarEquipas } from "./vista-equipas.js";
import { mostrarEquipa, sairEquipa } from "./vista-equipa.js";
import { mostrarJogo, sairJogo } from "./vista-jogo.js";
import { iniciarDados } from "./vista-dados.js";
import { iniciarConta } from "./vista-conta.js";
import { eApp } from "./armazenamento.js";
import { verificarAtualizacoes } from "./atualizacoes.js";
import { iniciarBarraScroll } from "./barra-scroll.js";

const vistaEquipas = document.getElementById("vista-equipas");
const vistaEquipa = document.getElementById("vista-equipa");
const vistaJogo = document.getElementById("vista-jogo");

async function navegar(manterScroll = false) {
  const m = location.hash.match(/^#\/equipa\/(\d+)(?:\/(plantel|tatica|quadro|estatisticas|video)(?:\/(\d+))?)?$/);
  const mJogo = location.hash.match(/^#\/jogo\/(\d+)$/);
  if (!mJogo) sairJogo();
  if (!m) sairEquipa();
  vistaEquipas.hidden = !!(m || mJogo);
  vistaEquipa.hidden = !m;
  vistaJogo.hidden = !mJogo;
  if (m) {
    await mostrarEquipa(Number(m[1]), m[2] || "jogos", m[3] && m[2] === "video" ? Number(m[3]) : null);
  } else if (mJogo) {
    mostrarJogo(Number(mJogo[1]));
  } else {
    document.title = "FutTrack";
    await mostrarEquipas();
  }
  if (!manterScroll) window.scrollTo(0, 0);
}

// Chegaram alterações de outro aparelho: redesenha o ecrã atual (se não estiver uma janela aberta).
window.addEventListener("futtrack:dados-remotos", () => {
  if (document.querySelector("dialog[open]") || document.body.classList.contains("a-arrastar")) return;
  const y = window.scrollY;
  navegar(true).then(() => window.scrollTo(0, y));
});

(async () => {
  try {
    await iniciarBaseDados();
    await iniciarDados();
    // A conta é opcional: se falhar (ex.: sem internet), a app funciona na mesma.
    iniciarConta().catch((e) => console.warn("Conta:", e));
    verificarAtualizacoes();
    iniciarBarraScroll();
    window.addEventListener("hashchange", () => navegar());
    await navegar();
  } catch (err) {
    console.error(err);
    document.getElementById("estado").textContent = `Erro ao abrir a base de dados (${err?.message || err}).`;
  }
})();

// Nas apps de Windows e Android os ficheiros já estão instalados: não é preciso o service worker.
if (!eApp && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Service worker:", e));
  });
}
