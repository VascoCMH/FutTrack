// Onde fica o ficheiro da base de dados (futtrack.sqlite), conforme a app corre:
//  - app de Windows (Tauri): num ficheiro em Documentos\FutTrack, gravado a cada alteração,
//    com uma cópia por dia (as últimas 7) na pasta Cópias;
//  - app de Android (Capacitor): nos dados privados da app;
//  - browser: no IndexedDB (como sempre).
// As três têm a mesma interface: ler() devolve os bytes (ou null) e escrever(bytes) grava-os.
// Também exportar(bytes, nome), para guardar uma cópia num sítio à escolha.

const IDB_NAME = "futtrack";
const IDB_VERSION = 1;
const STORE_DB = "sqlite";
export const STORE_IMAGENS = "imagens"; // só para migrar imagens antigas (v6)
const DB_KEY = "futtrack.sqlite";

const PASTA = "FutTrack";
const FICHEIRO = "futtrack.sqlite";
const COPIAS = 7;

const tauri = globalThis.__TAURI__;
const capacitor = globalThis.Capacitor?.isNativePlatform?.() ? globalThis.Capacitor : null;

export const plataforma = tauri ? "windows" : capacitor ? "android" : "browser";
export const eApp = plataforma !== "browser";

// ---------- IndexedDB (browser) ----------

export function abrirIDB() {
  return new Promise((resolve, reject) => {
    const pedido = indexedDB.open(IDB_NAME, IDB_VERSION);
    pedido.onupgradeneeded = () => {
      const idb = pedido.result;
      if (!idb.objectStoreNames.contains(STORE_DB)) idb.createObjectStore(STORE_DB);
      if (!idb.objectStoreNames.contains(STORE_IMAGENS)) idb.createObjectStore(STORE_IMAGENS);
    };
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

export async function idbOperacao(store, modo, fn) {
  const idb = await abrirIDB();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(store, modo);
    const resultado = fn(tx.objectStore(store));
    tx.oncomplete = () => {
      idb.close();
      resolve(resultado && "result" in resultado ? resultado.result : undefined);
    };
    tx.onerror = () => {
      idb.close();
      reject(tx.error);
    };
  });
}

const browser = {
  async ler() {
    const b = await idbOperacao(STORE_DB, "readonly", (s) => s.get(DB_KEY));
    return b ? new Uint8Array(b) : null;
  },
  async escrever(bytes) {
    await idbOperacao(STORE_DB, "readwrite", (s) => s.put(bytes, DB_KEY));
  },
  local: () => "neste browser",
  async exportar(bytes, nome) {
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.sqlite3" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: nome });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
  },
};

// ---------- Windows (Tauri, plugins fs, path e dialog) ----------

function windows() {
  const { fs, path, dialog } = tauri;
  const DIR = fs.BaseDirectory || path.BaseDirectory;
  // Em Documentos; se o sistema não tiver essa pasta, na pasta de dados da app.
  let base = { baseDir: DIR.Document };
  let pastaBase = () => path.documentDir();
  const ficheiro = `${PASTA}/${FICHEIRO}`;
  const hoje = () => new Date().toISOString().slice(0, 10);
  let copiaFeita = false;

  // Uma cópia por dia, ao abrir a app; ficam só as últimas.
  async function copiaDiaria(bytes) {
    copiaFeita = true;
    const pasta = `${PASTA}/Cópias`;
    await fs.mkdir(pasta, { ...base, recursive: true });
    await fs.writeFile(`${pasta}/futtrack-${hoje()}.sqlite`, bytes, base);
    const antigas = (await fs.readDir(pasta, base))
      .map((e) => e.name)
      .filter((n) => /^futtrack-\d{4}-\d{2}-\d{2}\.sqlite$/.test(n))
      .sort()
      .slice(0, -COPIAS);
    for (const n of antigas) await fs.remove(`${pasta}/${n}`, base);
  }

  return {
    async ler() {
      try {
        await path.documentDir();
      } catch {
        base = { baseDir: DIR.AppData };
        pastaBase = () => path.appDataDir();
      }
      await fs.mkdir(PASTA, { ...base, recursive: true });
      if (!(await fs.exists(ficheiro, base))) return null;
      const bytes = await fs.readFile(ficheiro, base);
      if (!copiaFeita && bytes.length) await copiaDiaria(bytes).catch((e) => console.warn("Cópia:", e));
      return bytes;
    },
    // Grava num ficheiro temporário e só depois troca: se o PC desligar a meio, o ficheiro bom fica.
    async escrever(bytes) {
      const tmp = `${ficheiro}.tmp`;
      await fs.writeFile(tmp, bytes, base);
      await fs.rename(tmp, ficheiro, { oldPathBaseDir: base.baseDir, newPathBaseDir: base.baseDir });
    },
    local: async () => await path.join(await pastaBase(), PASTA, FICHEIRO),
    async exportar(bytes, nome) {
      const destino = await dialog.save({ defaultPath: nome, filters: [{ name: "Base de dados FutTrack", extensions: ["sqlite"] }] });
      if (!destino) return false;
      await fs.writeFile(destino, bytes);
      return true;
    },
  };
}

// ---------- Android (Capacitor, plugins Filesystem e Share) ----------

function base64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function deBase64(texto) {
  const s = atob(texto);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

// Chama um plugin nativo diretamente pela ponte do Capacitor (sem a biblioteca @capacitor/core):
// plugin("Filesystem").readFile({...}) é o mesmo que Capacitor.nativePromise("Filesystem", "readFile", {...}).
const plugin = (nome) => new Proxy({}, { get: (_, metodo) => (opcoes = {}) => capacitor.nativePromise(nome, metodo, opcoes) });

function android() {
  const Filesystem = plugin("Filesystem");
  const Share = plugin("Share");
  const dir = { directory: "DATA" };
  return {
    async ler() {
      try {
        const { data } = await Filesystem.readFile({ path: FICHEIRO, ...dir });
        return deBase64(data);
      } catch {
        return null; // ainda não existe
      }
    },
    async escrever(bytes) {
      const data = base64(bytes);
      await Filesystem.writeFile({ path: `${FICHEIRO}.tmp`, data, ...dir });
      try {
        await Filesystem.rename({ from: `${FICHEIRO}.tmp`, to: FICHEIRO, directory: "DATA", toDirectory: "DATA" });
      } catch {
        await Filesystem.writeFile({ path: FICHEIRO, data, ...dir });
      }
    },
    local: () => "na memória da app",
    // Grava na cache e abre a janela de partilha do Android (Drive, Gmail, Ficheiros…).
    async exportar(bytes, nome) {
      const { uri } = await Filesystem.writeFile({ path: nome, data: base64(bytes), directory: "CACHE" });
      try {
        await Share.share({ title: nome, files: [uri] });
      } catch (e) {
        if (/cancel/i.test(e?.message || "")) return false;
        throw e;
      }
      return true;
    },
  };
}

// Escolhido só quando é preciso: assim, um erro aqui aparece no ecrã em vez de impedir a app de arrancar.
let _destino = null;
const destino = () => (_destino ||= tauri ? windows() : capacitor ? android() : browser);

// As gravações vão para uma fila: nunca há duas ao mesmo tempo, e se houver várias seguidas
// grava-se só a mais recente.
let pendente = null;
let emCurso = null;

export const lerBaseDados = () => destino().ler();
export const ondeEstaoOsDados = () => destino().local();
export const exportarFicheiro = (bytes, nome) => destino().exportar(bytes, nome);

export function escreverBaseDados(bytes) {
  pendente = bytes;
  if (!emCurso) {
    emCurso = (async () => {
      try {
        while (pendente) {
          const b = pendente;
          pendente = null;
          await destino().escrever(b);
        }
      } finally {
        emCurso = null;
      }
    })();
  }
  return emCurso;
}
