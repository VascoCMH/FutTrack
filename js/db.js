// Camada de dados do FutTrack.
// A base de dados SQLite corre no browser (sql.js / WebAssembly) e o ficheiro
// completo é gravado depois de cada alteração (ver armazenamento.js: IndexedDB no browser,
// um ficheiro na app de Windows e de Android). Tudo fica nesse ficheiro, incluindo os
// logotipos e as fotos (tabela `imagens`), por isso uma cópia do ficheiro é uma cópia de tudo.

import { LUGARES, lugarParaPosicao } from "./lugares.js";
import { assinatura } from "./taticas.js";
import { lerBaseDados, escreverBaseDados, exportarFicheiro, idbOperacao, STORE_IMAGENS, eApp } from "./armazenamento.js";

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

// Grava o ficheiro e avisa a sincronização (sync.js) de que há alterações.
async function guardar({ silencioso = false } = {}) {
  await escreverBaseDados(db.export());
  if (!silencioso) window.dispatchEvent(new Event("futtrack:guardado"));
}

export async function iniciarBaseDados() {
  SQL = await initSqlJs({ locateFile: (f) => `vendor/${f}` });
  const guardado = await lerBaseDados();
  db = guardado ? new SQL.Database(guardado) : new SQL.Database();
  db.run("PRAGMA foreign_keys = ON;");
  db.run(SCHEMA);
  migrar();
  await migrarImagensAntigas();
  await guardar();

  // Pede ao browser para não apagar os dados automaticamente.
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
}

// ---------- Migrações (alterações à estrutura de bases de dados já existentes) ----------

// Tipos da versão 1 (não mudar: é a estrutura que a migração 1 cria).
const TIPOS_V1 = [
  "titular", "golo", "autogolo", "falta", "substituicao", "canto",
  "remate", "amarelo", "encarnado", "intervalo", "fim_jogo",
];
const TIPOS_EVENTO = [...TIPOS_V1, "suplente", "penalti"];
// Desde a migração 11: momento (um lance a rever no vídeo, com uma descrição curta).
const TIPOS_EVENTO_11 = [...TIPOS_EVENTO, "momento"];
const lista = (tipos) => tipos.map((t) => `'${t}'`).join(", ");

const MIGRACOES = [
  // 1: tabela eventos e jogos "in depth" (ao vivo com cronómetro).
  () => {
    db.run(`
      ALTER TABLE games ADD COLUMN modo TEXT NOT NULL DEFAULT 'simples';    -- 'simples' ou 'detalhado'
      ALTER TABLE games ADD COLUMN estado TEXT NOT NULL DEFAULT 'terminado'; -- 'em_curso' ou 'terminado'
      ALTER TABLE games ADD COLUMN duracao_parte INTEGER NOT NULL DEFAULT 45;
      ALTER TABLE games ADD COLUMN relogio TEXT;                             -- estado do cronómetro (JSON)

      CREATE TABLE IF NOT EXISTS eventos (
        id_evento      INTEGER PRIMARY KEY AUTOINCREMENT,
        id_jogo        INTEGER NOT NULL REFERENCES games(game_id) ON DELETE CASCADE,
        tipo           TEXT    NOT NULL CHECK (tipo IN (${lista(TIPOS_V1)})),
        equipa         TEXT    CHECK (equipa IN ('nossa', 'adversario')),   -- NULL no intervalo e fim de jogo
        participante1  INTEGER REFERENCES jogadores(id_jogador) ON DELETE SET NULL,
        participante2  INTEGER REFERENCES jogadores(id_jogador) ON DELETE SET NULL,
        posicao        TEXT,      -- só no 11 titular: posição onde o jogador começou
        minuto         INTEGER,   -- NULL quando não se sabe (ex.: jogos simples antigos)
        minuto_extra   INTEGER    -- compensação: 45+2 fica minuto 45, minuto_extra 2
      );
      CREATE INDEX IF NOT EXISTS idx_eventos_jogo ON eventos (id_jogo, minuto, minuto_extra, id_evento);
    `);
    // Converte os golos e expulsões dos jogos já registados em eventos (sem jogador nem minuto).
    for (const g of consultar("SELECT * FROM games")) {
      const repetir = (n, tipo, equipa) => {
        for (let i = 0; i < n; i++) db.run("INSERT INTO eventos (id_jogo, tipo, equipa) VALUES (?, ?, ?)", [g.game_id, tipo, equipa]);
      };
      repetir(g.golos_nossos, "golo", "nossa");
      repetir(g.golos_adversario, "golo", "adversario");
      repetir(g.expulsos_nossos, "encarnado", "nossa");
      repetir(g.expulsos_adversario, "encarnado", "adversario");
    }
  },
  // 2: penáltis (com resultado), suplentes convocados e formação do onze.
  // O CHECK do tipo não se pode alterar em SQLite, por isso a tabela eventos é refeita.
  () => {
    db.run(`
      ALTER TABLE games ADD COLUMN formacao TEXT;  -- já não é usada (desde a migração 3 o onze é livre)

      CREATE TABLE eventos_novo (
        id_evento      INTEGER PRIMARY KEY AUTOINCREMENT,
        id_jogo        INTEGER NOT NULL REFERENCES games(game_id) ON DELETE CASCADE,
        tipo           TEXT    NOT NULL CHECK (tipo IN (${lista(TIPOS_EVENTO)})),
        equipa         TEXT    CHECK (equipa IN ('nossa', 'adversario')),
        participante1  INTEGER REFERENCES jogadores(id_jogador) ON DELETE SET NULL,
        participante2  INTEGER REFERENCES jogadores(id_jogador) ON DELETE SET NULL,
        posicao        TEXT,
        minuto         INTEGER,
        minuto_extra   INTEGER,
        resultado      TEXT    CHECK (resultado IN ('golo', 'falhado', 'defendido'))  -- só nos penáltis
      );
      INSERT INTO eventos_novo (id_evento, id_jogo, tipo, equipa, participante1, participante2, posicao, minuto, minuto_extra)
        SELECT id_evento, id_jogo, tipo, equipa, participante1, participante2, posicao, minuto, minuto_extra FROM eventos;
      DROP TABLE eventos;
      ALTER TABLE eventos_novo RENAME TO eventos;
      CREATE INDEX IF NOT EXISTS idx_eventos_jogo ON eventos (id_jogo, minuto, minuto_extra, id_evento);
    `);
  },
  // 3: sítio no campo onde cada titular foi posto (a formação deixa de ser predefinida).
  () => {
    db.run(`
      ALTER TABLE eventos ADD COLUMN pos_x REAL;  -- 0 = a nossa baliza, 50 = meio-campo
      ALTER TABLE eventos ADD COLUMN pos_y REAL;  -- largura: 0 = esquerda, 100 = direita
    `);
  },
  // 4: remates com resultado: 'baliza' (à baliza) ou 'fora'. Os remates antigos ficam sem resultado.
  // O CHECK de resultado não se pode alterar em SQLite, por isso a tabela eventos é refeita.
  () => {
    db.run(`
      CREATE TABLE eventos_novo (
        id_evento      INTEGER PRIMARY KEY AUTOINCREMENT,
        id_jogo        INTEGER NOT NULL REFERENCES games(game_id) ON DELETE CASCADE,
        tipo           TEXT    NOT NULL CHECK (tipo IN (${lista(TIPOS_EVENTO)})),
        equipa         TEXT    CHECK (equipa IN ('nossa', 'adversario')),
        participante1  INTEGER REFERENCES jogadores(id_jogador) ON DELETE SET NULL,
        participante2  INTEGER REFERENCES jogadores(id_jogador) ON DELETE SET NULL,
        posicao        TEXT,
        minuto         INTEGER,
        minuto_extra   INTEGER,
        resultado      TEXT    CHECK (resultado IN ('golo', 'falhado', 'defendido', 'baliza', 'fora')),  -- penáltis e remates
        pos_x          REAL,
        pos_y          REAL
      );
      INSERT INTO eventos_novo SELECT id_evento, id_jogo, tipo, equipa, participante1, participante2, posicao, minuto, minuto_extra, resultado, pos_x, pos_y FROM eventos;
      DROP TABLE eventos;
      ALTER TABLE eventos_novo RENAME TO eventos;
      CREATE INDEX IF NOT EXISTS idx_eventos_jogo ON eventos (id_jogo, minuto, minuto_extra, id_evento);
    `);
  },
  // 5: cada titular guarda o número do lugar (1 a 24, ver js/lugares.js) em vez de pos_x/pos_y;
  //    nova tabela tatica (a tática da equipa: lugar com e sem bola e a função de cada jogador).
  () => {
    const titulares = consultar(
      "SELECT id_evento, id_jogo, posicao, pos_x, pos_y FROM eventos WHERE tipo = 'titular' ORDER BY id_jogo, id_evento"
    );
    db.run(`
      CREATE TABLE eventos_novo (
        id_evento      INTEGER PRIMARY KEY AUTOINCREMENT,
        id_jogo        INTEGER NOT NULL REFERENCES games(game_id) ON DELETE CASCADE,
        tipo           TEXT    NOT NULL CHECK (tipo IN (${lista(TIPOS_EVENTO)})),
        equipa         TEXT    CHECK (equipa IN ('nossa', 'adversario')),
        participante1  INTEGER REFERENCES jogadores(id_jogador) ON DELETE SET NULL,
        participante2  INTEGER REFERENCES jogadores(id_jogador) ON DELETE SET NULL,
        posicao        TEXT,
        minuto         INTEGER,
        minuto_extra   INTEGER,
        resultado      TEXT    CHECK (resultado IN ('golo', 'falhado', 'defendido', 'baliza', 'fora')),
        lugar          INTEGER CHECK (lugar BETWEEN 1 AND ${LUGARES.length})  -- só no titular
      );
      INSERT INTO eventos_novo (id_evento, id_jogo, tipo, equipa, participante1, participante2, posicao, minuto, minuto_extra, resultado)
        SELECT id_evento, id_jogo, tipo, equipa, participante1, participante2, posicao, minuto, minuto_extra, resultado FROM eventos;
      DROP TABLE eventos;
      ALTER TABLE eventos_novo RENAME TO eventos;
      CREATE INDEX IF NOT EXISTS idx_eventos_jogo ON eventos (id_jogo, minuto, minuto_extra, id_evento);

      CREATE TABLE tatica (
        team_id         INTEGER NOT NULL REFERENCES equipas(team_id) ON DELETE CASCADE,
        id_jogador      INTEGER NOT NULL REFERENCES jogadores(id_jogador) ON DELETE CASCADE,
        lugar_com_bola  INTEGER CHECK (lugar_com_bola BETWEEN 1 AND ${LUGARES.length}),
        lugar_sem_bola  INTEGER CHECK (lugar_sem_bola BETWEEN 1 AND ${LUGARES.length}),
        funcao          TEXT    CHECK (funcao IS NULL OR length(funcao) <= 300),
        PRIMARY KEY (team_id, id_jogador),
        UNIQUE (team_id, lugar_com_bola),
        UNIQUE (team_id, lugar_sem_bola)
      );
      -- No máximo 11 jogadores na tática de cada equipa.
      CREATE TRIGGER tatica_maximo_11 BEFORE INSERT ON tatica
      WHEN (SELECT COUNT(*) FROM tatica WHERE team_id = NEW.team_id) >= 11
      BEGIN
        SELECT RAISE(ABORT, 'A tática já tem 11 jogadores');
      END;
    `);
    // Converte os sítios antigos no lugar mais perto (de preferência da mesma posição).
    const porJogo = new Map();
    for (const t of titulares) {
      if (!porJogo.has(t.id_jogo)) porJogo.set(t.id_jogo, new Set());
      const usados = porJogo.get(t.id_jogo);
      const l = lugarParaPosicao(t.posicao || "MC", usados, t.pos_x, t.pos_y);
      if (!l) continue;
      usados.add(l.num);
      db.run("UPDATE eventos SET lugar = ? WHERE id_evento = ?", [l.num, t.id_evento]);
    }
  },
  // 6: as imagens (logotipos e fotos) passam para dentro da base de dados, para tudo ficar num
  // só ficheiro. As que estavam no IndexedDB são copiadas depois, em migrarImagensAntigas().
  () => {
    db.run(`CREATE TABLE IF NOT EXISTS imagens (
      nome  TEXT PRIMARY KEY,
      tipo  TEXT NOT NULL DEFAULT 'image/png',
      dados BLOB NOT NULL
    )`);
  },
  // 7: sincronização com a nuvem (ver sync.js). Cada linha ganha um id global (uid, UUID) e
  // triggers registam o que mudou (sync_fila) e o que foi apagado (sync_apagados).
  () => {
    const acrescentar = (t, coluna, tipo) => {
      const tem = consultar(`PRAGMA table_info(${t})`).some((c) => c.name === coluna);
      if (!tem) db.run(`ALTER TABLE ${t} ADD COLUMN ${coluna} ${tipo}`);
    };
    for (const t of ["equipas", "jogadores", "games", "eventos"]) {
      acrescentar(t, "uid", "TEXT");
      db.run(`UPDATE ${t} SET uid = ${UUID_SQL} WHERE uid IS NULL`);
      db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_${t}_uid ON ${t} (uid)`);
    }
    acrescentar("equipas", "nuvem", "INTEGER NOT NULL DEFAULT 0"); // 1 = sincroniza com a conta
    acrescentar("equipas", "na_nuvem", "INTEGER NOT NULL DEFAULT 0"); // 1 = já existe no servidor
    acrescentar("equipas", "papel", "TEXT"); // dono, treinador ou leitor (equipas da nuvem)
    db.run(SYNC_SCHEMA);
  },
  // 8: imagens na nuvem (Storage). sync_imagens: as que já estão no servidor e de que equipa são;
  // sync_imagens_apagar: ficheiros a apagar do servidor (preenchida por um trigger ao apagar uma imagem).
  () => {
    db.run(SYNC_IMAGENS_SCHEMA);
  },
  // 9: várias táticas. Nos titulares de cada jogo, lugar = com bola, mais lugar_sem_bola e funcao
  // (nos jogos antigos, lugar_sem_bola fica vazio e conta como igual ao lugar com bola).
  // taticas_perfil: táticas guardadas com nome, sem jogadores (de quem usa a app, não de uma equipa).
  () => {
    for (const [coluna, tipo] of [["lugar_sem_bola", "INTEGER"], ["funcao", "TEXT"]])
      if (!consultar("PRAGMA table_info(eventos)").some((c) => c.name === coluna)) db.run(`ALTER TABLE eventos ADD COLUMN ${coluna} ${tipo}`);
    db.run(taticasPerfilSchema());
  },
  // 10: segundo do evento (0-59), registado pelo cronómetro nos jogos ao vivo. Não aparece na app,
  // mas fica guardado (ex.: para ordenar dois eventos do mesmo minuto ou para estatísticas no futuro).
  () => {
    if (!consultar("PRAGMA table_info(eventos)").some((c) => c.name === "segundo")) db.run("ALTER TABLE eventos ADD COLUMN segundo INTEGER");
  },
  // 11: evento "momento" (um lance marcado para rever, com uma descrição curta) e coluna descricao.
  // O CHECK do tipo só muda refazendo a tabela: copia-se a definição atual com a lista nova, e os
  // índices e triggers (da sincronização) voltam a ser criados como estavam.
  () => {
    const def = consultar("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'eventos'")[0].sql;
    const temDescricao = () => consultar("PRAGMA table_info(eventos)").some((c) => c.name === "descricao");
    if (def.includes("'momento'")) {
      if (!temDescricao()) db.run("ALTER TABLE eventos ADD COLUMN descricao TEXT");
      return;
    }
    const extras = consultar("SELECT sql FROM sqlite_master WHERE tbl_name = 'eventos' AND type IN ('index', 'trigger') AND sql IS NOT NULL").map((r) => r.sql);
    const colunas = consultar("PRAGMA table_info(eventos)").map((c) => c.name).join(", ");
    const nova = def
      .replace(/^CREATE TABLE\s+"?eventos"?/i, "CREATE TABLE eventos_novo")
      .replace(/CHECK \(tipo IN \([^)]*\)\)/, `CHECK (tipo IN (${lista(TIPOS_EVENTO_11)}))`);
    if (!nova.includes("'momento'")) throw new Error("migração 11: não encontrei o CHECK do tipo");
    db.run(nova);
    db.run(`INSERT INTO eventos_novo (${colunas}) SELECT ${colunas} FROM eventos`);
    db.run("DROP TABLE eventos");
    db.run("ALTER TABLE eventos_novo RENAME TO eventos");
    if (!temDescricao()) db.run("ALTER TABLE eventos ADD COLUMN descricao TEXT");
    for (const sql of extras) db.run(sql);
  },
];

function taticasPerfilSchema() {
  return `
CREATE TABLE IF NOT EXISTS taticas_perfil (
  id_tatica  INTEGER PRIMARY KEY AUTOINCREMENT,
  uid        TEXT UNIQUE,
  nome       TEXT NOT NULL CHECK (length(nome) BETWEEN 1 AND 60),
  linhas     TEXT NOT NULL,   -- JSON: [{ "com": 1-24, "sem": 1-24, "funcao": "..." }]
  conta      TEXT             -- conta a que pertence (NULL: ainda só neste aparelho)
);
CREATE TRIGGER IF NOT EXISTS sync_taticas_perfil_uid AFTER INSERT ON taticas_perfil WHEN NEW.uid IS NULL
BEGIN UPDATE taticas_perfil SET uid = ${UUID_SQL} WHERE id_tatica = NEW.id_tatica; END;
CREATE TRIGGER IF NOT EXISTS sync_taticas_perfil_ins AFTER INSERT ON taticas_perfil WHEN (SELECT aplicar FROM sync_controlo) = 0
BEGIN INSERT INTO sync_fila (tabela, id_local) VALUES ('taticas_perfil', NEW.id_tatica)
  ON CONFLICT (tabela, id_local) DO UPDATE SET versao = versao + 1; END;
CREATE TRIGGER IF NOT EXISTS sync_taticas_perfil_upd AFTER UPDATE OF nome, linhas ON taticas_perfil WHEN (SELECT aplicar FROM sync_controlo) = 0
BEGIN INSERT INTO sync_fila (tabela, id_local) VALUES ('taticas_perfil', NEW.id_tatica)
  ON CONFLICT (tabela, id_local) DO UPDATE SET versao = versao + 1; END;
CREATE TRIGGER IF NOT EXISTS sync_taticas_perfil_del AFTER DELETE ON taticas_perfil
BEGIN
  DELETE FROM sync_fila WHERE tabela = 'taticas_perfil' AND id_local = OLD.id_tatica;
  INSERT OR IGNORE INTO sync_apagados (tabela, uid)
    SELECT 'taticas_perfil', OLD.uid WHERE OLD.uid IS NOT NULL AND OLD.conta IS NOT NULL AND (SELECT aplicar FROM sync_controlo) = 0;
END;`;
}

const SYNC_IMAGENS_SCHEMA = `
CREATE TABLE IF NOT EXISTS sync_imagens (nome TEXT PRIMARY KEY, team_uid TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sync_imagens_apagar (caminho TEXT PRIMARY KEY, team_uid TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS sync_imagens_del AFTER DELETE ON imagens BEGIN
  INSERT OR IGNORE INTO sync_imagens_apagar (caminho, team_uid)
    SELECT team_uid || '/' || nome, team_uid FROM sync_imagens
     WHERE nome = old.nome AND (SELECT aplicar FROM sync_controlo) = 0;
  DELETE FROM sync_imagens WHERE nome = old.nome;
END;`;

// UUID v4 aleatório, em SQL.
const UUID_SQL = `(lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
  substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) ||
  substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))))`;

// Tabelas e triggers da sincronização. Os triggers não fazem nada enquanto sync_controlo.aplicar = 1
// (quando é a própria sincronização a escrever o que veio do servidor).
const SYNC_TABELAS = { equipas: "team_id", jogadores: "id_jogador", games: "game_id", eventos: "id_evento" };
const SYNC_SCHEMA = `
CREATE TABLE IF NOT EXISTS sync_meta (chave TEXT PRIMARY KEY, valor TEXT);
CREATE TABLE IF NOT EXISTS sync_controlo (aplicar INTEGER NOT NULL);
INSERT INTO sync_controlo (aplicar) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM sync_controlo);
-- Linhas por enviar: tabela ('equipas', 'jogadores', 'games', 'eventos', 'tatica', 'quadro') e id local.
-- versao sobe a cada alteração, para não se perder uma alteração feita durante um envio.
CREATE TABLE IF NOT EXISTS sync_fila (tabela TEXT NOT NULL, id_local INTEGER NOT NULL, versao INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (tabela, id_local));
CREATE TABLE IF NOT EXISTS sync_apagados (tabela TEXT NOT NULL, uid TEXT NOT NULL, PRIMARY KEY (tabela, uid));
-- Até onde já se recebeu do servidor, por equipa (o maior atualizado_em visto).
CREATE TABLE IF NOT EXISTS sync_cursor (team_uid TEXT PRIMARY KEY, cursor TEXT NOT NULL);
${Object.entries(SYNC_TABELAS)
  .map(
    ([t, pk]) => `
CREATE TRIGGER IF NOT EXISTS sync_${t}_uid AFTER INSERT ON ${t} WHEN NEW.uid IS NULL
BEGIN UPDATE ${t} SET uid = ${UUID_SQL} WHERE ${pk} = NEW.${pk}; END;
CREATE TRIGGER IF NOT EXISTS sync_${t}_ins AFTER INSERT ON ${t} WHEN (SELECT aplicar FROM sync_controlo) = 0
BEGIN INSERT INTO sync_fila (tabela, id_local) VALUES ('${t}', NEW.${pk})
  ON CONFLICT (tabela, id_local) DO UPDATE SET versao = versao + 1; END;
CREATE TRIGGER IF NOT EXISTS sync_${t}_upd AFTER UPDATE ON ${t} WHEN (SELECT aplicar FROM sync_controlo) = 0
BEGIN INSERT INTO sync_fila (tabela, id_local) VALUES ('${t}', NEW.${pk})
  ON CONFLICT (tabela, id_local) DO UPDATE SET versao = versao + 1; END;
CREATE TRIGGER IF NOT EXISTS sync_${t}_del AFTER DELETE ON ${t}
BEGIN
  DELETE FROM sync_fila WHERE tabela = '${t}' AND id_local = OLD.${pk};
  INSERT OR IGNORE INTO sync_apagados (tabela, uid)
    SELECT '${t}', OLD.uid WHERE OLD.uid IS NOT NULL AND (SELECT aplicar FROM sync_controlo) = 0;
END;`
  )
  .join("\n")}
-- As posições contam como alteração do jogador; a tática e o quadro, como alteração da equipa.
CREATE TRIGGER IF NOT EXISTS sync_posicoes_ins AFTER INSERT ON jogador_posicoes WHEN (SELECT aplicar FROM sync_controlo) = 0
BEGIN INSERT INTO sync_fila (tabela, id_local) VALUES ('jogadores', NEW.id_jogador)
  ON CONFLICT (tabela, id_local) DO UPDATE SET versao = versao + 1; END;
CREATE TRIGGER IF NOT EXISTS sync_posicoes_del AFTER DELETE ON jogador_posicoes WHEN (SELECT aplicar FROM sync_controlo) = 0
  AND EXISTS (SELECT 1 FROM jogadores WHERE id_jogador = OLD.id_jogador)
BEGIN INSERT INTO sync_fila (tabela, id_local) VALUES ('jogadores', OLD.id_jogador)
  ON CONFLICT (tabela, id_local) DO UPDATE SET versao = versao + 1; END;
CREATE TRIGGER IF NOT EXISTS sync_tatica_ins AFTER INSERT ON tatica WHEN (SELECT aplicar FROM sync_controlo) = 0
BEGIN INSERT INTO sync_fila (tabela, id_local) VALUES ('tatica', NEW.team_id)
  ON CONFLICT (tabela, id_local) DO UPDATE SET versao = versao + 1; END;
CREATE TRIGGER IF NOT EXISTS sync_tatica_del AFTER DELETE ON tatica WHEN (SELECT aplicar FROM sync_controlo) = 0
  AND EXISTS (SELECT 1 FROM equipas WHERE team_id = OLD.team_id)
BEGIN INSERT INTO sync_fila (tabela, id_local) VALUES ('tatica', OLD.team_id)
  ON CONFLICT (tabela, id_local) DO UPDATE SET versao = versao + 1; END;
CREATE TRIGGER IF NOT EXISTS sync_quadro_ins AFTER INSERT ON quadros_taticos WHEN (SELECT aplicar FROM sync_controlo) = 0
BEGIN INSERT INTO sync_fila (tabela, id_local) VALUES ('quadro', NEW.team_id)
  ON CONFLICT (tabela, id_local) DO UPDATE SET versao = versao + 1; END;
CREATE TRIGGER IF NOT EXISTS sync_quadro_upd AFTER UPDATE ON quadros_taticos WHEN (SELECT aplicar FROM sync_controlo) = 0
BEGIN INSERT INTO sync_fila (tabela, id_local) VALUES ('quadro', NEW.team_id)
  ON CONFLICT (tabela, id_local) DO UPDATE SET versao = versao + 1; END;
`;

function migrar() {
  let versao = consultar("PRAGMA user_version")[0].user_version;
  while (versao < MIGRACOES.length) {
    db.run("BEGIN");
    try {
      MIGRACOES[versao]();
      versao++;
      db.run(`PRAGMA user_version = ${versao}`);
      db.run("COMMIT");
    } catch (e) {
      db.run("ROLLBACK");
      throw e;
    }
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
    `INSERT INTO equipas (nome_equipa, cor_principal, cor_secundaria, nome_imagem, nuvem, papel)
     VALUES (?, ?, ?, ?, (SELECT COUNT(*) > 0 FROM sync_meta WHERE chave = 'conta'),
             CASE WHEN EXISTS (SELECT 1 FROM sync_meta WHERE chave = 'conta') THEN 'dono' END)`,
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

// Atualiza uma equipa. Se imagemAlterada for true, troca (ou remove, se imagem for null) o logotipo.
export async function atualizarEquipa({ team_id, nome_equipa, cor_principal, cor_secundaria, imagem, imagemAlterada }) {
  const atual = obterEquipa(team_id);
  if (!atual) throw new Error("Equipa não existe");
  let nome_imagem = atual.nome_imagem;
  if (imagemAlterada) {
    nome_imagem = null;
    if (imagem) {
      nome_imagem = `logo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`;
      await guardarImagem(nome_imagem, imagem);
    }
  }
  db.run(
    `UPDATE equipas SET nome_equipa = ?, cor_principal = ?, cor_secundaria = ?, nome_imagem = ?
      WHERE team_id = ?`,
    [nome_equipa, cor_principal, cor_secundaria, nome_imagem, team_id]
  );
  await guardar();
  if (imagemAlterada && atual.nome_imagem) await apagarImagem(atual.nome_imagem);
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

export function obterJogo(game_id) {
  const j = consultar("SELECT * FROM games WHERE game_id = ?", [game_id])[0];
  if (!j) return null;
  j.relogio = j.relogio ? JSON.parse(j.relogio) : null;
  return j;
}

function inserirJogo(jogo) {
  db.run(
    `INSERT INTO games (
       team_id, data, competicao, nome_adversario,
       cor_principal_adversario, cor_secundaria_adversario, local,
       golos_nossos, golos_adversario, expulsos_nossos, expulsos_adversario,
       penaltis_nossos, penaltis_adversario, modo, estado, duracao_parte, relogio, formacao)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?)`,
    [
      jogo.team_id, jogo.data, jogo.competicao, jogo.nome_adversario,
      jogo.cor_principal_adversario, jogo.cor_secundaria_adversario, jogo.local,
      jogo.penaltis_nossos ?? null, jogo.penaltis_adversario ?? null,
      jogo.modo || "simples", jogo.estado || "terminado", jogo.duracao_parte || 45,
      jogo.relogio ? JSON.stringify(jogo.relogio) : null,
      jogo.formacao ?? null,
    ]
  );
  return consultar("SELECT last_insert_rowid() AS id")[0].id;
}

function inserirEvento(ev) {
  db.run(
    `INSERT INTO eventos (id_jogo, tipo, equipa, participante1, participante2, posicao, minuto, minuto_extra, resultado, lugar,
                          lugar_sem_bola, funcao, segundo, descricao)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [ev.id_jogo, ev.tipo, ev.equipa ?? null, ev.participante1 ?? null, ev.participante2 ?? null,
     ev.posicao ?? null, ev.minuto ?? null, ev.minuto_extra ?? null, ev.resultado ?? null,
     ev.lugar ?? null, ev.lugar_sem_bola ?? null, ev.funcao ? String(ev.funcao).slice(0, 300) : null,
     Number.isInteger(ev.segundo) && ev.segundo >= 0 && ev.segundo < 60 ? ev.segundo : null,
     ev.descricao ? String(ev.descricao).trim().slice(0, 140) || null : null]
  );
  return consultar("SELECT last_insert_rowid() AS id")[0].id;
}

// Os totais da tabela games (golos e expulsões) são sempre calculados a partir dos eventos.
function recalcularResultado(id_jogo) {
  // Golo para a nossa equipa: golo nosso, penálti nosso marcado ou autogolo do adversário (e vice-versa).
  const golosDe = (lado, outro) => `(SELECT COUNT(*) FROM eventos WHERE id_jogo = :id AND (
        (tipo = 'golo' AND equipa = '${lado}') OR
        (tipo = 'penalti' AND resultado = 'golo' AND equipa = '${lado}') OR
        (tipo = 'autogolo' AND equipa = '${outro}')))`;
  db.run(
    `UPDATE games SET
       golos_nossos = ${golosDe("nossa", "adversario")},
       golos_adversario = ${golosDe("adversario", "nossa")},
       expulsos_nossos = (SELECT COUNT(*) FROM eventos WHERE id_jogo = :id AND tipo = 'encarnado' AND equipa = 'nossa'),
       expulsos_adversario = (SELECT COUNT(*) FROM eventos WHERE id_jogo = :id AND tipo = 'encarnado' AND equipa = 'adversario')
     WHERE game_id = :id`,
    { ":id": id_jogo }
  );
}

function transacao(fn) {
  db.run("BEGIN");
  try {
    const r = fn();
    db.run("COMMIT");
    return r;
  } catch (e) {
    db.run("ROLLBACK");
    throw e;
  }
}

// Jogo simples: o resultado já se sabe. `eventos` traz os golos e expulsões (com ou sem jogador).
export async function criarJogo(jogo, eventos = []) {
  const id = transacao(() => {
    const id = inserirJogo({ ...jogo, modo: "simples", estado: "terminado" });
    for (const ev of eventos) inserirEvento({ ...ev, id_jogo: id });
    recalcularResultado(id);
    return id;
  });
  await guardar();
  return id;
}

// Jogo com eventos: começa com o onze titular, os suplentes convocados e o cronómetro parado no minuto 0.
// Ao vivo usa o cronómetro; "in depth" (manual) regista os eventos depois do jogo, com o minuto escrito à mão.
export async function criarJogoDetalhado(jogo, titulares, suplentes = [], { manual = false } = {}) {
  const id = transacao(() => {
    const id = inserirJogo({
      ...jogo,
      modo: "detalhado",
      estado: "em_curso",
      relogio: manual
        ? { manual: true, periodo: 1, aCorrer: false, inicioMs: null, acumulado: 0 }
        : { periodo: 1, aCorrer: false, inicioMs: null, acumulado: 0 },
    });
    for (const t of titulares) {
      inserirEvento({
        id_jogo: id, tipo: "titular", equipa: "nossa", participante1: t.id_jogador,
        posicao: t.posicao, lugar: t.lugar ?? null, lugar_sem_bola: t.lugar_sem_bola ?? t.lugar ?? null,
        funcao: t.funcao || null, minuto: 0,
      });
    }
    // A tática da equipa passa a ser a deste jogo (a predefinida é sempre a última que se mexeu).
    const comLugar = titulares.filter((t) => t.id_jogador != null && t.lugar != null);
    if (comLugar.length) {
      db.run("DELETE FROM tatica WHERE team_id = ?", [jogo.team_id]);
      for (const t of comLugar)
        db.run(
          `INSERT OR IGNORE INTO tatica (team_id, id_jogador, lugar_com_bola, lugar_sem_bola, funcao) VALUES (?, ?, ?, ?, ?)`,
          [jogo.team_id, t.id_jogador, t.lugar, t.lugar_sem_bola ?? t.lugar, t.funcao ? String(t.funcao).slice(0, 300) : null]
        );
    }
    for (const id_jogador of suplentes) {
      inserirEvento({ id_jogo: id, tipo: "suplente", equipa: "nossa", participante1: id_jogador, minuto: 0 });
    }
    return id;
  });
  await guardar();
  return id;
}

// Onze inicial do último jogo in depth da equipa (para o repetir num jogo novo).
export function ultimoOnze(team_id) {
  return consultar(
    `SELECT e.participante1 AS id_jogador, e.posicao, e.lugar, COALESCE(e.lugar_sem_bola, e.lugar) AS lugar_sem_bola, e.funcao
       FROM eventos e
      WHERE e.tipo = 'titular' AND e.participante1 IS NOT NULL AND e.id_jogo = (
        SELECT game_id FROM games WHERE team_id = ? AND modo = 'detalhado'
         ORDER BY data DESC, game_id DESC LIMIT 1)
      ORDER BY e.id_evento`,
    [team_id]
  );
}

// Todos os eventos dos jogos de uma equipa, com os dados do jogo (para as estatísticas dos jogadores).
export function listarEventosEquipa(team_id) {
  return consultar(
    `SELECT e.*, g.modo, g.estado, g.duracao_parte
       FROM eventos e JOIN games g ON g.game_id = e.id_jogo
      WHERE g.team_id = ?
      ORDER BY e.id_jogo, e.id_evento`,
    [team_id]
  );
}

export function listarEventos(id_jogo) {
  return consultar(
    `SELECT * FROM eventos WHERE id_jogo = ?
      ORDER BY minuto IS NULL, minuto, COALESCE(minuto_extra, 0), COALESCE(segundo, 0), id_evento`,
    [id_jogo]
  );
}

export async function adicionarEvento(ev) {
  const id = transacao(() => {
    const id = inserirEvento(ev);
    recalcularResultado(ev.id_jogo);
    return id;
  });
  await guardar();
  return id;
}

export async function apagarEvento(id_evento) {
  const ev = consultar("SELECT id_jogo FROM eventos WHERE id_evento = ?", [id_evento])[0];
  if (!ev) return;
  transacao(() => {
    db.run("DELETE FROM eventos WHERE id_evento = ?", [id_evento]);
    recalcularResultado(ev.id_jogo);
  });
  await guardar();
}

export async function guardarRelogio(id_jogo, relogio) {
  db.run("UPDATE games SET relogio = ? WHERE game_id = ?", [JSON.stringify(relogio), id_jogo]);
  await guardar();
}

export async function terminarJogo(id_jogo, { penaltis_nossos = null, penaltis_adversario = null } = {}) {
  db.run(
    `UPDATE games SET estado = 'terminado', penaltis_nossos = ?, penaltis_adversario = ? WHERE game_id = ?`,
    [penaltis_nossos, penaltis_adversario, id_jogo]
  );
  await guardar();
}

export async function apagarJogo(id_jogo) {
  db.run("DELETE FROM games WHERE game_id = ?", [id_jogo]); // os eventos apagam-se em cascata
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

// Apaga uma equipa e tudo o que é dela: jogadores, jogos, eventos, tática, quadro e imagens.
export async function apagarEquipa(team_id) {
  const imagens = consultar(
    `SELECT nome_imagem AS nome FROM equipas WHERE team_id = ? AND nome_imagem IS NOT NULL
     UNION SELECT nome_foto FROM jogadores WHERE team_id = ? AND nome_foto IS NOT NULL`,
    [team_id, team_id]
  ).map((l) => l.nome);
  transacao(() => {
    db.run("DELETE FROM equipas WHERE team_id = ?", [team_id]); // o resto apaga-se em cascata
    for (const nome of imagens) db.run("DELETE FROM imagens WHERE nome = ?", [nome]);
  });
  await guardar();
}

// ---------- Tática da equipa ----------

// [{ id_jogador, lugar_com_bola, lugar_sem_bola, funcao }] (no máximo 11)
export function listarTatica(team_id) {
  return consultar(
    `SELECT t.id_jogador, t.lugar_com_bola, t.lugar_sem_bola, t.funcao
       FROM tatica t JOIN jogadores j ON j.id_jogador = t.id_jogador
      WHERE t.team_id = ?
      ORDER BY t.lugar_com_bola IS NULL, t.lugar_com_bola`,
    [team_id]
  );
}

// Substitui a tática inteira da equipa.
export async function guardarTatica(team_id, linhas) {
  transacao(() => {
    db.run("DELETE FROM tatica WHERE team_id = ?", [team_id]);
    for (const l of linhas) {
      db.run(
        `INSERT INTO tatica (team_id, id_jogador, lugar_com_bola, lugar_sem_bola, funcao) VALUES (?, ?, ?, ?, ?)`,
        [team_id, l.id_jogador, l.lugar_com_bola ?? null, l.lugar_sem_bola ?? null, l.funcao ? l.funcao.slice(0, 300) : null]
      );
    }
  });
  await guardar();
}

// ---------- Várias táticas ----------

// Táticas usadas nos jogos in depth de uma equipa, agrupadas (iguais = mesmos pares com → sem bola).
// [{ assinatura, linhas: [{ id_jogador, com, sem, funcao }] (do jogo mais recente), jogos: [jogo, ...] }],
// a usada mais recentemente primeiro.
export function taticasUsadas(team_id) {
  const linhas = consultar(
    `SELECT g.game_id, g.data, g.nome_adversario, g.golos_nossos, g.golos_adversario, g.penaltis_nossos,
            g.penaltis_adversario, g.estado, g.local, g.competicao,
            e.participante1 AS id_jogador, e.lugar AS com, COALESCE(e.lugar_sem_bola, e.lugar) AS sem, e.funcao
       FROM eventos e JOIN games g ON g.game_id = e.id_jogo
      WHERE g.team_id = ? AND g.modo = 'detalhado' AND e.tipo = 'titular' AND e.equipa = 'nossa' AND e.lugar IS NOT NULL
      ORDER BY g.data DESC, g.game_id DESC, e.id_evento`,
    [team_id]
  );
  const porJogo = new Map();
  for (const l of linhas) {
    if (!porJogo.has(l.game_id)) {
      const { id_jogador, com, sem, funcao, ...jogo } = l;
      porJogo.set(l.game_id, { jogo, linhas: [] });
    }
    porJogo.get(l.game_id).linhas.push({ id_jogador: l.id_jogador, com: l.com, sem: l.sem, funcao: l.funcao });
  }
  const grupos = new Map();
  for (const { jogo, linhas: ls } of porJogo.values()) {
    const a = assinatura(ls);
    if (!grupos.has(a)) grupos.set(a, { assinatura: a, linhas: ls, jogos: [] });
    grupos.get(a).jogos.push(jogo);
  }
  return [...grupos.values()];
}

// Táticas guardadas com nome: [{ id_tatica, uid, nome, linhas: [{ com, sem, funcao }] }]
export function listarTaticasPerfil() {
  return consultar("SELECT id_tatica, uid, nome, linhas FROM taticas_perfil ORDER BY nome COLLATE NOCASE").map((t) => ({
    ...t,
    linhas: JSON.parse(t.linhas),
  }));
}

// Guarda uma tática com nome. Se já houver uma igual (mesmos pares com → sem), atualiza essa
// (nome e funções) em vez de criar outra. Devolve o id.
export async function guardarTaticaPerfil(nome, linhas) {
  nome = String(nome).trim().slice(0, 60);
  const limpas = linhas
    .filter((l) => l.com != null)
    .slice(0, 11)
    .map((l) => ({ com: l.com, sem: l.sem ?? l.com, funcao: l.funcao?.trim() ? l.funcao.trim().slice(0, 300) : null }));
  const igual = listarTaticasPerfil().find((t) => assinatura(t.linhas) === assinatura(limpas));
  let id;
  if (igual) {
    db.run("UPDATE taticas_perfil SET nome = ?, linhas = ? WHERE id_tatica = ?", [nome, JSON.stringify(limpas), igual.id_tatica]);
    id = igual.id_tatica;
  } else {
    const conta = consultar("SELECT valor FROM sync_meta WHERE chave = 'conta'")[0]?.valor ?? null;
    db.run("INSERT INTO taticas_perfil (nome, linhas, conta) VALUES (?, ?, ?)", [nome, JSON.stringify(limpas), conta]);
    id = consultar("SELECT last_insert_rowid() AS id")[0].id;
  }
  await guardar();
  return id;
}

export async function renomearTaticaPerfil(id_tatica, nome) {
  db.run("UPDATE taticas_perfil SET nome = ? WHERE id_tatica = ?", [String(nome).trim().slice(0, 60), id_tatica]);
  await guardar();
}

export async function apagarTaticaPerfil(id_tatica) {
  db.run("DELETE FROM taticas_perfil WHERE id_tatica = ?", [id_tatica]);
  await guardar();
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

async function bytesDe(blob) {
  return new Uint8Array(await blob.arrayBuffer());
}

export async function guardarImagem(nome, blob) {
  db.run("INSERT OR REPLACE INTO imagens (nome, tipo, dados) VALUES (?, ?, ?)", [nome, blob.type || "image/png", await bytesDe(blob)]);
  await guardar();
}

export async function apagarImagem(nome) {
  db.run("DELETE FROM imagens WHERE nome = ?", [nome]);
  await guardar();
}

export async function obterImagem(nome) {
  if (!nome) return null;
  const linha = consultar("SELECT tipo, dados FROM imagens WHERE nome = ?", [nome])[0];
  return linha ? new Blob([linha.dados], { type: linha.tipo }) : null;
}

// Até à versão 6, as imagens estavam num armazém à parte do IndexedDB (só no browser).
// Copia-as para a tabela imagens e esvazia o armazém antigo.
async function migrarImagensAntigas() {
  if (eApp || typeof indexedDB === "undefined") return;
  const antigas = [];
  await idbOperacao(STORE_IMAGENS, "readonly", (s) => {
    const c = s.openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (!cur) return;
      antigas.push([cur.key, cur.value]);
      cur.continue();
    };
  });
  if (!antigas.length) return;
  for (const [nome, blob] of antigas) {
    if (blob instanceof Blob) {
      db.run("INSERT OR IGNORE INTO imagens (nome, tipo, dados) VALUES (?, ?, ?)", [nome, blob.type || "image/png", await bytesDe(blob)]);
    }
  }
  await guardar();
  await idbOperacao(STORE_IMAGENS, "readwrite", (s) => s.clear());
}

// ---------- Cópias de segurança ----------

const nomeCopia = () => `futtrack-${new Date().toISOString().slice(0, 10)}.sqlite`;

// Guarda uma cópia de tudo (um ficheiro .sqlite) num sítio à escolha. Devolve false se cancelado.
export async function exportarCopia() {
  await guardar();
  return exportarFicheiro(db.export(), nomeCopia());
}

// Verifica um ficheiro de cópia sem mexer nos dados atuais. Devolve um resumo do que tem.
export function lerCopia(bytes) {
  let teste;
  try {
    teste = new SQL.Database(bytes);
    const tabelas = new Set(teste.exec("SELECT name FROM sqlite_master WHERE type = 'table'")[0]?.values.flat() || []);
    if (!tabelas.has("equipas") || !tabelas.has("jogadores")) throw new Error();
    const contar = (t) => (tabelas.has(t) ? teste.exec(`SELECT COUNT(*) FROM ${t}`)[0].values[0][0] : 0);
    const versao = teste.exec("PRAGMA user_version")[0].values[0][0];
    if (versao > MIGRACOES.length) {
      const erro = new Error("Esta cópia é de uma versão mais recente do FutTrack. Atualiza a app primeiro.");
      erro.nosso = true;
      throw erro;
    }
    return { equipas: contar("equipas"), jogadores: contar("jogadores"), jogos: contar("games") };
  } catch (e) {
    throw e.nosso ? e : new Error("Este ficheiro não é uma cópia do FutTrack.");
  } finally {
    teste?.close();
  }
}

// Substitui todos os dados pelos da cópia (atualizando-a, se for de uma versão antiga).
export async function importarCopia(bytes) {
  lerCopia(bytes);
  const anterior = db;
  try {
    db = new SQL.Database(bytes);
    db.run("PRAGMA foreign_keys = ON;");
    db.run(SCHEMA);
    migrar();
  } catch (e) {
    db = anterior;
    throw e;
  }
  anterior.close();
  reporSincronizacao();
  await guardar();
}

// Depois de abrir uma cópia: volta a receber tudo do servidor e põe na fila tudo o que é das equipas da nuvem.
function reporSincronizacao() {
  db.run("DELETE FROM sync_cursor");
  db.run("DELETE FROM sync_imagens"); // volta a enviar as imagens (o servidor substitui as que já lá estão)
  db.run("DELETE FROM sync_imagens_apagar");
  for (const [t, pk] of Object.entries(SYNC_TABELAS)) {
    const equipa = t === "equipas" ? "team_id" : t === "eventos" ? "(SELECT team_id FROM games g WHERE g.game_id = x.id_jogo)" : "team_id";
    db.run(`INSERT OR IGNORE INTO sync_fila (tabela, id_local)
            SELECT '${t}', ${pk} FROM ${t} x WHERE ${equipa} IN (SELECT team_id FROM equipas WHERE nuvem = 1)`);
  }
  db.run(`INSERT OR IGNORE INTO sync_fila (tabela, id_local) SELECT 'tatica', team_id FROM equipas WHERE nuvem = 1`);
  db.run(`INSERT OR IGNORE INTO sync_fila (tabela, id_local) SELECT 'taticas_perfil', id_tatica FROM taticas_perfil`);
  db.run(`INSERT OR IGNORE INTO sync_fila (tabela, id_local) SELECT 'quadro', team_id FROM quadros_taticos
          WHERE team_id IN (SELECT team_id FROM equipas WHERE nuvem = 1)`);
}

// Acesso direto à base de dados, só para a sincronização (sync.js).
export const paraSync = {
  consultar,
  executar: (sql, params = []) => db.run(sql, params),
  transacao,
  guardar: () => guardar({ silencioso: true }),
  avisarGuardado: () => window.dispatchEvent(new Event("futtrack:guardado")),
  // Enquanto corre fn, os triggers não registam nada (é a sincronização a escrever).
  aplicar(fn) {
    return transacao(() => {
      db.run("UPDATE sync_controlo SET aplicar = 1");
      try {
        return fn();
      } finally {
        db.run("UPDATE sync_controlo SET aplicar = 0");
      }
    });
  },
};
