// Página inicial: onde estão os dados, e cópias de segurança (guardar e abrir).
import { exportarCopia, lerCopia, importarCopia } from "./db.js";
import { plataforma, ondeEstaoOsDados } from "./armazenamento.js";
import { IDIOMAS, idioma, mudarIdioma, t } from "./i18n.js";
import { VERSAO } from "./versao.js";

const local = document.getElementById("local-dados");
const msg = document.getElementById("msg-dados");
const btnExportar = document.getElementById("btn-exportar");
const btnImportar = document.getElementById("btn-importar");
const ficheiro = document.getElementById("ficheiro-importar");

const plural = (n, um, varios) => `${n} ${t(n === 1 ? um : varios)}`;

function aviso(texto, erro = false) {
  msg.textContent = texto;
  msg.classList.toggle("erro", erro);
}

export async function iniciarDados() {
  document.getElementById("versao-app").textContent = t("Versão {x}", { x: VERSAO });
  const selIdioma = document.getElementById("sel-idioma");
  for (const [id, nome] of Object.entries(IDIOMAS)) selIdioma.append(new Option(nome, id, false, id === idioma));
  selIdioma.addEventListener("change", () => mudarIdioma(selIdioma.value));

  if (plataforma === "windows") {
    local.textContent = `Gravados automaticamente em ${await ondeEstaoOsDados()}. Há também uma cópia por dia na pasta Cópias, ao lado (ficam as últimas 7).`;
  } else if (plataforma === "android") {
    local.textContent = "Ficam guardados na app. Se a desinstalares, são apagados: guarda uma cópia de vez em quando (no Drive, por exemplo).";
  } else {
    local.textContent = "Ficam guardados neste browser. Se limpares os dados do browser, perdes-nos: guarda uma cópia de vez em quando.";
  }

  btnExportar.addEventListener("click", async () => {
    btnExportar.disabled = true;
    try {
      if (await exportarCopia()) aviso(plataforma === "android" ? "Cópia pronta para guardar." : "Cópia guardada.");
    } catch (e) {
      console.error(e);
      aviso("Não foi possível guardar a cópia.", true);
    } finally {
      btnExportar.disabled = false;
    }
  });

  btnImportar.addEventListener("click", () => ficheiro.click());
  ficheiro.addEventListener("change", async () => {
    const f = ficheiro.files[0];
    ficheiro.value = "";
    if (!f) return;
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const r = lerCopia(bytes);
      const resumo = `${plural(r.equipas, "equipa", "equipas")}, ${plural(r.jogadores, "jogador", "jogadores")} ${t("e@lista")} ${plural(r.jogos, "jogo", "jogos")}`;
      if (!confirm(`A cópia "${f.name}" tem ${resumo}.\n\nOs dados atuais vão ser substituídos por esta cópia. Continuar?`)) return;
      await importarCopia(bytes);
      location.hash = "#/";
      location.reload();
    } catch (e) {
      console.warn(e);
      aviso(e.message || "Não foi possível abrir a cópia.", true);
    }
  });
}
