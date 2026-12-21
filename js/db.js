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

CREATE TABLE IF NOT EXISTS games (
  game_id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id                     INTEGER NOT NULL REFERENCES equipas(team_id) ON DELETE CASCADE,
  data                        TEXT    NOT NULL,            -- AAAA-MM-DD
  competicao                  TEXT    NOT NULL,
  nome_adversario             TEXT    NOT NULL,
  cor_principal_adversario    TEXT    NOT NULL DEFAULT '#888888',
  cor_secundaria_adversario   TEXT    NOT NULL DEFAULT '#ffffff',
  local                       TEXT    NOT NULL CHECK (local IN ('casa', 'fora', 'neutro')),
  golos_nossos                INTEGER NOT NULL CHECK (golos_nossos >= 0),
  golos_adversario            INTEGER NOT NULL CHECK (golos_adversario >= 0),
  expulsos_nossos             INTEGER NOT NULL DEFAULT 0 CHECK (expulsos_nossos >= 0),
  expulsos_adversario         INTEGER NOT NULL DEFAULT 0 CHECK (expulsos_adversario >= 0),
  -- Penáltis: só preenchidos quando o jogo acabou empatado.
  penaltis_nossos             INTEGER CHECK (penaltis_nossos >= 0),
  penaltis_adversario         INTEGER CHECK (penaltis_adversario >= 0),
  CHECK (
    (penaltis_nossos IS NULL AND penaltis_adversario IS NULL)
    OR (golos_nossos = golos_adversario
        AND penaltis_nossos IS NOT NULL
        AND penaltis_adversario IS NOT NULL
        AND penaltis_nossos <> penaltis_adversario)
  )
);

CREATE INDEX IF NOT EXISTS idx_games_team_data ON games (team_id, data DESC);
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

export function obterEquipa(team_id) {
  return (
    consultar(
      `SELECT team_id, nome_equipa, cor_principal, cor_secundaria, nome_imagem
         FROM equipas WHERE team_id = ?`,
      [team_id]
    )[0] || null
  );
}

// ---------- Jogos ----------

export function listarJogos(team_id, limite = 50) {
  return consultar(
    `SELECT * FROM games
      WHERE team_id = ?
      ORDER BY data DESC, game_id DESC
      LIMIT ?`,
    [team_id, limite]
  );
}

export async function criarJogo(jogo) {
  db.run(
    `INSERT INTO games (
       team_id, data, competicao, nome_adversario,
       cor_principal_adversario, cor_secundaria_adversario, local,
       golos_nossos, golos_adversario, expulsos_nossos, expulsos_adversario,
       penaltis_nossos, penaltis_adversario)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      jogo.team_id, jogo.data, jogo.competicao, jogo.nome_adversario,
      jogo.cor_principal_adversario, jogo.cor_secundaria_adversario, jogo.local,
      jogo.golos_nossos, jogo.golos_adversario, jogo.expulsos_nossos, jogo.expulsos_adversario,
      jogo.penaltis_nossos ?? null, jogo.penaltis_adversario ?? null,
    ]
  );
  await guardar();
}

// Totais de todos os jogos da equipa (empates decididos nos penáltis contam como empate).
export function resumoJogos(team_id) {
  return consultar(
    `SELECT COUNT(*)                                                    AS jogos,
            COALESCE(SUM(golos_nossos > golos_adversario), 0)           AS vitorias,
            COALESCE(SUM(golos_nossos = golos_adversario), 0)           AS empates,
            COALESCE(SUM(golos_nossos < golos_adversario), 0)           AS derrotas,
            COALESCE(SUM(golos_nossos), 0)                              AS marcados,
            COALESCE(SUM(golos_adversario), 0)                          AS sofridos
       FROM games WHERE team_id = ?`,
    [team_id]
  )[0];
}

// Competições já usadas por esta equipa (para sugerir no formulário).
export function listarCompeticoes(team_id) {
  return consultar(
    `SELECT competicao FROM games WHERE team_id = ?
      GROUP BY competicao ORDER BY MAX(data) DESC`,
    [team_id]
  ).map((l) => l.competicao);
}

// Adversários já defrontados, com as cores usadas da última vez.
export function listarAdversarios(team_id) {
  return consultar(
    `SELECT g.nome_adversario, g.cor_principal_adversario, g.cor_secundaria_adversario
       FROM games g
      WHERE g.team_id = ?
        AND g.game_id = (SELECT MAX(game_id) FROM games
                          WHERE team_id = g.team_id AND nome_adversario = g.nome_adversario)
      ORDER BY g.nome_adversario COLLATE NOCASE`,
    [team_id]
  );
}

// ---------- Imagens ----------

export async function guardarImagem(nome, blob) {
  await idbOperacao(STORE_IMAGENS, "readwrite", (s) => s.put(blob, nome));
}

export async function obterImagem(nome) {
  if (!nome) return null;
  return idbOperacao(STORE_IMAGENS, "readonly", (s) => s.get(nome));
}
