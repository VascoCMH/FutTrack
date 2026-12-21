// Arranque da app e navegação entre ecrãs (#/ e #/equipa/ID).
import { iniciarBaseDados } from "./db.js";
import { mostrarEquipas } from "./vista-equipas.js";
import { mostrarEquipa, sairEquipa } from "./vista-equipa.js";

const vistaEquipas = document.getElementById("vista-equipas");
const vistaEquipa = document.getElementById("vista-equipa");

async function navegar() {
  const m = location.hash.match(/^#\/equipa\/(\d+)(?:\/(plantel|tatica))?$/);
  if (m) {
    vistaEquipas.hidden = true;
    vistaEquipa.hidden = false;
    await mostrarEquipa(Number(m[1]), m[2] || "jogos");
  } else {
    sairEquipa();
    vistaEquipa.hidden = true;
    vistaEquipas.hidden = false;
    document.title = "FutTrack";
    await mostrarEquipas();
  }
  window.scrollTo(0, 0);
}

(async () => {
  try {
    await iniciarBaseDados();
    window.addEventListener("hashchange", navegar);
    await navegar();
  } catch (err) {
    console.error(err);
    document.getElementById("estado").textContent = "Erro ao abrir a base de dados.";
  }
})();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Service worker:", e));
  });
}
