// Atualizações das apps, a partir das releases do GitHub (github.com/VascoCMH/FutTrack/releases).
//  - Windows (Tauri): o plugin updater lê latest.json da última release, confirma a assinatura,
//    instala e reabre a app.
//  - Android: vê a última release na API do GitHub; se for mais recente, mostra um aviso e o botão
//    abre o FutTrack.apk no browser. O Android pede para confirmar a instalação (fora da Play Store,
//    uma app não se pode atualizar sozinha).
//  - Browser: nada a fazer (o service worker já traz a versão nova).
// A verificação é feita ao abrir a app, no máximo uma vez a cada 6 horas.
import { plataforma } from "./armazenamento.js";
import { VERSAO } from "./versao.js";
import { el } from "./util.js";
import { t } from "./i18n.js";

const REPO = "VascoCMH/FutTrack";
const CHAVE = "futtrack:atualizacao-vista";
const INTERVALO = 6 * 3600 * 1000;

// "1.10.0" > "1.9.2"
export function maisRecente(a, b) {
  const pa = String(a).replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  }
  return false;
}

function mostrarAviso(versao, aoAtualizar) {
  const btn = el("button", { type: "button", class: "btn primario pequeno" }, t("Atualizar"));
  const fechar = el("button", { type: "button", class: "fechar-aviso", "aria-label": t("Agora não"), title: t("Agora não") }, "×");
  const aviso = el(
    "div",
    { class: "aviso-atualizacao", role: "status" },
    el("span", {}, t("Há uma versão nova do FutTrack ({x}).", { x: versao })),
    btn,
    fechar
  );
  fechar.addEventListener("click", () => aviso.remove());
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.textContent = t("A atualizar…");
    try {
      await aoAtualizar();
    } catch (e) {
      console.warn("Atualização:", e);
      btn.disabled = false;
      btn.textContent = t("Tentar outra vez");
    }
  });
  document.body.append(aviso);
}

async function windows() {
  const { check } = globalThis.__TAURI__?.updater || {};
  if (!check) return;
  const atualizacao = await check();
  if (!atualizacao) return;
  mostrarAviso(atualizacao.version, async () => {
    await atualizacao.downloadAndInstall();
    await globalThis.__TAURI__.process.relaunch();
  });
}

async function android() {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } });
  if (!r.ok) return;
  const release = await r.json();
  const apk = release.assets?.find((a) => a.name.endsWith(".apk"));
  if (!apk || !maisRecente(release.tag_name, VERSAO)) return;
  mostrarAviso(release.tag_name.replace(/^v/, ""), () =>
    globalThis.Capacitor.nativePromise("Browser", "open", { url: apk.browser_download_url })
  );
}

export async function verificarAtualizacoes() {
  if (plataforma === "browser" || !navigator.onLine) return;
  try {
    const ultima = Number(localStorage.getItem(CHAVE)) || 0;
    if (Date.now() - ultima < INTERVALO) return;
    localStorage.setItem(CHAVE, String(Date.now()));
    if (plataforma === "windows") await windows();
    else await android();
  } catch (e) {
    console.warn("Atualizações:", e);
  }
}
