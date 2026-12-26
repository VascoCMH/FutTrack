// Vídeos da análise de vídeo (só na app de Windows). Ficam no PC, nunca vão para a nuvem:
//   Documentos\FutTrack\Videos\jogo-<id>\parte-<1|2>\video-<n>.<ext>
//   Documentos\FutTrack\Videos\jogo-<id>\info.json   (início de cada parte e duração de cada vídeo)
// A cópia é feita pela app nativa (src-tauri/src/videos.rs), aos bocados e com progresso; os vídeos
// abrem diretamente do disco (protocolo asset do Tauri), por isso começam logo e saltar é imediato.
const tauri = globalThis.__TAURI__;
const PASTA = "FutTrack/Videos";
export const EXTENSOES = ["mp4", "m4v", "mov", "webm", "mkv", "avi"];

let base = null; // { fs: { baseDir }, abs: "C:\\Users\\…\\Documents" }

async function iniciar() {
  if (base) return base;
  const { fs, path } = tauri;
  const DIR = fs.BaseDirectory || path.BaseDirectory;
  // Como a base de dados (js/armazenamento.js): em Documentos, senão na pasta de dados da app.
  try {
    base = { fs: { baseDir: DIR.Document }, abs: await path.documentDir() };
  } catch {
    base = { fs: { baseDir: DIR.AppData }, abs: await path.appDataDir() };
  }
  return base;
}

const pastaJogo = (id) => `${PASTA}/jogo-${id}`;
const numero = (nome) => Number(nome.match(/^video-(\d+)\./)?.[1] || 0);
const eVideo = (nome) => /^video-\d+\.[a-z0-9]+$/i.test(nome) && !/\.parcial$/i.test(nome);

async function listarPasta(rel) {
  const { fs } = tauri;
  if (!(await fs.exists(rel, base.fs))) return [];
  return (await fs.readDir(rel, base.fs)).filter((e) => e.isFile !== false).map((e) => e.name);
}

// { 1: [{ parte, nome, rel }], 2: [...] }, pela ordem (video-1, video-2…).
export async function videosDoJogo(id) {
  await iniciar();
  const partes = { 1: [], 2: [] };
  for (const p of [1, 2]) {
    const nomes = (await listarPasta(`${pastaJogo(id)}/parte-${p}`)).filter(eVideo).sort((a, b) => numero(a) - numero(b));
    partes[p] = nomes.map((nome) => ({ parte: p, nome, rel: `parte-${p}/${nome}`, numero: numero(nome) }));
  }
  return partes;
}

// Map id do jogo → número de vídeos.
export async function contarVideos() {
  await iniciar();
  const contas = new Map();
  for (const nome of await tauri.fs.exists(PASTA, base.fs).then((ok) => (ok ? tauri.fs.readDir(PASTA, base.fs) : []))) {
    const id = Number(nome.name?.match(/^jogo-(\d+)$/)?.[1]);
    if (!id) continue;
    const v = await videosDoJogo(id);
    const n = v[1].length + v[2].length;
    if (n) contas.set(id, n);
  }
  return contas;
}

export async function urlVideo(id, video) {
  await iniciar();
  const caminho = await tauri.path.join(base.abs, "FutTrack", "Videos", `jogo-${id}`, `parte-${video.parte}`, video.nome);
  return tauri.core.convertFileSrc(caminho);
}

export async function lerInfo(id) {
  await iniciar();
  const rel = `${pastaJogo(id)}/info.json`;
  try {
    if (await tauri.fs.exists(rel, base.fs)) {
      const info = JSON.parse(new TextDecoder().decode(await tauri.fs.readFile(rel, base.fs)));
      return { inicio: info.inicio || {}, duracoes: info.duracoes || {} };
    }
  } catch (e) {
    console.warn("info.json:", e);
  }
  return { inicio: {}, duracoes: {} };
}

export async function gravarInfo(id, info) {
  await iniciar();
  await tauri.fs.mkdir(pastaJogo(id), { ...base.fs, recursive: true });
  await tauri.fs.writeFile(`${pastaJogo(id)}/info.json`, new TextEncoder().encode(JSON.stringify(info, null, 2)), base.fs);
}

// Escolher vídeos no PC (vários de uma vez). Devolve uma lista de caminhos (vazia se cancelar).
export async function escolherVideos(titulo) {
  const r = await tauri.dialog.open({ multiple: true, directory: false, title: titulo, filters: [{ name: "Vídeos", extensions: EXTENSOES }] });
  if (!r) return [];
  return (Array.isArray(r) ? r : [r]).map((x) => (typeof x === "string" ? x : x.path)).filter(Boolean);
}

// Copia um vídeo para a pasta do jogo, como o próximo vídeo da parte. aoProgresso({ copiados, total }).
export async function copiarVideo(origem, id, parte, n, aoProgresso) {
  const ext = (origem.match(/\.([a-z0-9]{1,5})$/i)?.[1] || "mp4").toLowerCase();
  const destino = `jogo-${id}/parte-${parte}/video-${n}.${ext}`;
  const desligar = await tauri.event.listen("copia-video", (e) => aoProgresso?.(e.payload));
  try {
    await tauri.core.invoke("copiar_video", { origem, destino });
  } finally {
    desligar();
  }
  return destino;
}

export const cancelarCopia = () => tauri.core.invoke("cancelar_copia");

// Apaga o ficheiro original (só se a cópia existir e estiver completa; verificado em Rust).
export const apagarOriginal = (origem, copia) => tauri.core.invoke("apagar_original", { origem, copia });

export async function tirarVideo(id, video) {
  await iniciar();
  await tauri.fs.remove(`${pastaJogo(id)}/${video.rel}`, base.fs);
}

// Ao apagar um jogo, os vídeos dele também saem do PC.
export async function apagarVideosJogo(id) {
  if (!tauri) return;
  await iniciar();
  if (await tauri.fs.exists(pastaJogo(id), base.fs)) await tauri.fs.remove(pastaJogo(id), { ...base.fs, recursive: true });
}
