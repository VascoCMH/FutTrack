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

CREATE TABLE IF NOT EXISTS jogadores (
  id_jogador    INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id       INTEGER NOT NULL REFERENCES equipas(team_id) ON DELETE CASCADE,
  nome_jogador  TEXT    NOT NULL,
  numero        INTEGER CHECK (numero BETWEEN 0 AND 99),
  nome_foto     TEXT,             -- nome do ficheiro da foto (guardada no IndexedDB)
  alcunha       TEXT              -- se for NULL mostra-se o nome
);

CREATE INDEX IF NOT EXISTS idx_jogadores_team ON jogadores (team_id);

-- Posições em que cada jogador pode jogar e com que nível.
-- nivel: 4 = Natural, 3 = Eficiente, 2 = Competente, 1 = Pouco eficaz
CREATE TABLE IF NOT EXISTS jogador_posicoes (
  id_jogador  INTEGER NOT NULL REFERENCES jogadores(id_jogador) ON DELETE CASCADE,
  posicao     TEXT    NOT NULL CHECK (posicao IN (
                'GR', 'DD', 'DC', 'DE', 'ALD', 'ALE', 'MDC',
                'MD', 'MC', 'ME', 'MOD', 'MOC', 'MOE', 'PL')),
  nivel       INTEGER NOT NULL CHECK (nivel BETWEEN 1 AND 4),
  PRIMARY KEY (id_jogador, posicao)
);

-- Estado do quadro tático de cada equipa (posições dos ímanes em JSON).
CREATE TABLE IF NOT EXISTS quadros_taticos (
  team_id  INTEGER PRIMARY KEY REFERENCES equipas(team_id) ON DELETE CASCADE,
  estado   TEXT    NOT NULL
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

// ---------- Jogadores ----------

function jogadorComPosicoes(j) {
  j.posicoes = consultar(
    `SELECT posicao, nivel FROM jogador_posicoes
      WHERE id_jogador = ? ORDER BY nivel DESC`,
    [j.id_jogador]
  );
  return j;
}

// Plantel da equipa, ordenado pelo número da camisola (sem número no fim).
export function listarJogadores(team_id) {
  return consultar(
    `SELECT * FROM jogadores
      WHERE team_id = ?
      ORDER BY numero IS NULL, numero, COALESCE(alcunha, nome_jogador) COLLATE NOCASE`,
    [team_id]
  ).map(jogadorComPosicoes);
}

export function obterJogador(id_jogador) {
  const j = consultar("SELECT * FROM jogadores WHERE id_jogador = ?", [id_jogador])[0];
  return j ? jogadorComPosicoes(j) : null;
}

// posicoes: objeto { "DC": 4, "MDC": 3, ... }
export async function criarJogador({ team_id, nome_jogador, numero, alcunha, foto, posicoes }) {
  let nome_foto = null;
  if (foto) {
    nome_foto = `foto_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;
    await guardarImagem(nome_foto, foto);
  }
  db.run("BEGIN");
  try {
    db.run(
      `INSERT INTO jogadores (team_id, nome_jogador, numero, nome_foto, alcunha)
       VALUES (?, ?, ?, ?, ?)`,
      [team_id, nome_jogador, numero ?? null, nome_foto, alcunha || null]
    );
    const [{ id }] = consultar("SELECT last_insert_rowid() AS id");
    for (const [posicao, nivel] of Object.entries(posicoes || {})) {
      db.run("INSERT INTO jogador_posicoes (id_jogador, posicao, nivel) VALUES (?, ?, ?)", [id, posicao, nivel]);
    }
    db.run("COMMIT");
    await guardar();
    return id;
  } catch (e) {
    db.run("ROLLBACK");
    throw e;
  }
}

// Atualiza um jogador. Se fotoAlterada for true, troca (ou remove, se foto for null) a foto.
export async function atualizarJogador({ id_jogador, nome_jogador, numero, alcunha, foto, fotoAlterada, posicoes }) {
  const atual = obterJogador(id_jogador);
  if (!atual) throw new Error("Jogador não existe");
  let nome_foto = atual.nome_foto;
  if (fotoAlterada) {
    nome_foto = null;
    if (foto) {
      nome_foto = `foto_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;
      await guardarImagem(nome_foto, foto);
    }
  }
  db.run("BEGIN");
  try {
    db.run(
      `UPDATE jogadores SET nome_jogador = ?, numero = ?, nome_foto = ?, alcunha = ?
        WHERE id_jogador = ?`,
      [nome_jogador, numero ?? null, nome_foto, alcunha || null, id_jogador]
    );
    db.run("DELETE FROM jogador_posicoes WHERE id_jogador = ?", [id_jogador]);
    for (const [posicao, nivel] of Object.entries(posicoes || {})) {
      db.run("INSERT INTO jogador_posicoes (id_jogador, posicao, nivel) VALUES (?, ?, ?)", [id_jogador, posicao, nivel]);
    }
    db.run("COMMIT");
  } catch (e) {
    db.run("ROLLBACK");
    throw e;
  }
  await guardar();
  if (fotoAlterada && atual.nome_foto) await apagarImagem(atual.nome_foto);
}

export async function apagarJogador(id_jogador) {
  const atual = obterJogador(id_jogador);
  if (!atual) return;
  db.run("DELETE FROM jogadores WHERE id_jogador = ?", [id_jogador]); // as posições apagam-se em cascata
  await guardar();
  if (atual.nome_foto) await apagarImagem(atual.nome_foto);
}

// ---------- Quadro tático ----------

export function obterQuadro(team_id) {
  const linha = consultar("SELECT estado FROM quadros_taticos WHERE team_id = ?", [team_id])[0];
  if (!linha) return null;
  try {
    return JSON.parse(linha.estado);
  } catch {
    return null;
  }
}

export async function guardarQuadro(team_id, estado) {
  db.run(
    `INSERT INTO quadros_taticos (team_id, estado) VALUES (?, ?)
     ON CONFLICT (team_id) DO UPDATE SET estado = excluded.estado`,
    [team_id, JSON.stringify(estado)]
  );
  await guardar();
}

// ---------- Imagens ----------

export async function guardarImagem(nome, blob) {
  await idbOperacao(STORE_IMAGENS, "readwrite", (s) => s.put(blob, nome));
}

export async function apagarImagem(nome) {
  await idbOperacao(STORE_IMAGENS, "readwrite", (s) => s.delete(nome));
}

export async function obterImagem(nome) {
  if (!nome) return null;
  return idbOperacao(STORE_IMAGENS, "readonly", (s) => s.get(nome));
}
