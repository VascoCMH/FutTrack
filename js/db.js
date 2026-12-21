// Camada de dados do FutTrack.
// A base de dados SQLite corre no browser (sql.js / WebAssembly) e o ficheiro
// completo é guardado no IndexedDB depois de cada alteração, para funcionar offline.
// As imagens dos logotipos ficam num armazém à parte no IndexedDB, identificadas
// pelo nome guardado na coluna `nome_imagem`.

const IDB_NAME = "futtrack";
const IDB_VERSION = 1;
const STORE_DB = "sqlite"; // guarda o ficheiro .sqlite inteiro
const STORE_IMAGENS = "imagens"; // guarda os ficheiros dos logotipos
const DB_KEY = "futtrack.sqlite";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS equipas (
  team_id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nome_equipa     TEXT    NOT NULL,
  cor_principal   TEXT    NOT NULL DEFAULT '#1e7a3c',
  cor_secundaria  TEXT    NOT NULL DEFAULT '#ffffff',
  nome_imagem     TEXT
);
`;

let SQL = null;
let db = null;

function abrirIDB() {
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

async function idbOperacao(store, modo, fn) {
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

async function guardar() {
  const bytes = db.export();
  await idbOperacao(STORE_DB, "readwrite", (s) => s.put(bytes, DB_KEY));
}

export async function iniciarBaseDados() {
  SQL = await initSqlJs({ locateFile: (f) => `vendor/${f}` });
  const guardado = await idbOperacao(STORE_DB, "readonly", (s) => s.get(DB_KEY));
  db = guardado ? new SQL.Database(new Uint8Array(guardado)) : new SQL.Database();
  db.run("PRAGMA foreign_keys = ON;");
  db.run(SCHEMA);
  await guardar();

  // Pede ao browser para não apagar os dados automaticamente.
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
}

function consultar(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const linhas = [];
  while (stmt.step()) linhas.push(stmt.getAsObject());
  stmt.free();
  return linhas;
}

// ---------- Equipas ----------

export function listarEquipas() {
  return consultar(
    `SELECT team_id, nome_equipa, cor_principal, cor_secundaria, nome_imagem
       FROM equipas
      ORDER BY nome_equipa COLLATE NOCASE`
  );
}

export async function criarEquipa({ nome_equipa, cor_principal, cor_secundaria, imagem }) {
  let nome_imagem = null;
  if (imagem) {
    nome_imagem = `logo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;
    await guardarImagem(nome_imagem, imagem);
  }
  db.run(
    `INSERT INTO equipas (nome_equipa, cor_principal, cor_secundaria, nome_imagem)
     VALUES (?, ?, ?, ?)`,
    [nome_equipa, cor_principal, cor_secundaria, nome_imagem]
  );
  const [{ id }] = consultar("SELECT last_insert_rowid() AS id");
  await guardar();
  return id;
}

// ---------- Imagens ----------

export async function guardarImagem(nome, blob) {
  await idbOperacao(STORE_IMAGENS, "readwrite", (s) => s.put(blob, nome));
}

export async function obterImagem(nome) {
  if (!nome) return null;
  return idbOperacao(STORE_IMAGENS, "readonly", (s) => s.get(nome));
}
