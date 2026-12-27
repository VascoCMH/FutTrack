// Sincronização entre a base de dados do aparelho (sql.js) e o Supabase.
//
// - Só as equipas com nuvem = 1 sincronizam (as criadas com sessão iniciada, ou juntadas à conta).
// - Enviar: o que está em sync_fila (posto lá pelos triggers de db.js) vai com upsert; o que está
//   em sync_apagados é marcado como apagado no servidor.
// - Receber: para cada equipa de que se é membro, pede-se o que mudou desde o último cursor.
//   Uma linha alterada aqui e ainda não enviada não é substituída pela do servidor.
// - Os ids locais (inteiros) não saem do aparelho: no servidor usa-se o uid (UUID) de cada linha.
import { paraSync as bd } from "./db.js";
import { sb, sessaoAtual, mensagemErro, apagarPasta } from "./nuvem.js";

const LOTE = 500;
const MARGEM_MS = 2 * 60 * 1000; // pede-se sempre um pouco antes do cursor (relógios e transações lentas)
const INTERVALO_MS = 30 * 1000;

let aCorrer = null;
let deNovo = false;
let espera = null;
let estado = { fase: "parado", quando: null, erro: null, pendentes: 0 };
const ouvintes = new Set();

export function estadoSync() {
  return { ...estado, pendentes: contarPendentes() };
}
export function aoMudarSync(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}
function mudar(novo) {
  estado = { ...estado, ...novo };
  for (const fn of ouvintes) fn(estadoSync());
}

const um = (sql, p) => bd.consultar(sql, p)[0];
const meta = (chave) => um("SELECT valor FROM sync_meta WHERE chave = ?", [chave])?.valor ?? null;
const definirMeta = (chave, valor) =>
  valor == null
    ? bd.executar("DELETE FROM sync_meta WHERE chave = ?", [chave])
    : bd.executar("INSERT INTO sync_meta (chave, valor) VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor", [chave, valor]);

function contarPendentes() {
  try {
    return (
      um(`SELECT COUNT(*) AS n FROM sync_fila f WHERE ${equipaDaFila("f")} IN (SELECT team_id FROM equipas WHERE nuvem = 1)`).n +
      um("SELECT COUNT(*) AS n FROM sync_apagados").n +
      um("SELECT COUNT(*) AS n FROM sync_fila WHERE tabela = 'taticas_perfil'").n +
      um(`SELECT COUNT(*) AS n FROM (${IMAGENS_POR_ENVIAR})`).n
    );
  } catch {
    return 0;
  }
}

// Equipa (id local) de uma linha da fila.
function equipaDaFila(f) {
  return `CASE ${f}.tabela
    WHEN 'equipas' THEN ${f}.id_local
    WHEN 'tatica' THEN ${f}.id_local
    WHEN 'quadro' THEN ${f}.id_local
    WHEN 'jogadores' THEN (SELECT team_id FROM jogadores WHERE id_jogador = ${f}.id_local)
    WHEN 'games' THEN (SELECT team_id FROM games WHERE game_id = ${f}.id_local)
    WHEN 'eventos' THEN (SELECT g.team_id FROM eventos e JOIN games g ON g.game_id = e.id_jogo WHERE e.id_evento = ${f}.id_local)
  END`;
}

// ---------- Conta ----------

// Chamado quando se entra na conta: lembra-se de quem é, e se for outra pessoa que não a última,
// as equipas da nuvem da pessoa anterior saem deste aparelho (estão na nuvem dela).
export function contaEntrou(userId) {
  const anterior = meta("ultima_conta");
  if (anterior && anterior !== userId) {
    const deOutro = bd.consultar("SELECT team_id FROM equipas WHERE nuvem = 1");
    bd.aplicar(() => {
      for (const { team_id } of deOutro) bd.executar("DELETE FROM equipas WHERE team_id = ?", [team_id]);
      bd.executar("DELETE FROM sync_fila");
      bd.executar("DELETE FROM sync_apagados");
      bd.executar("DELETE FROM sync_cursor");
      bd.executar("DELETE FROM sync_imagens_apagar");
      bd.executar("DELETE FROM taticas_perfil WHERE conta IS NOT NULL");
      limparImagens();
    });
  }
  // As táticas guardadas só neste aparelho passam para a conta.
  bd.executar("INSERT OR IGNORE INTO sync_fila (tabela, id_local) SELECT 'taticas_perfil', id_tatica FROM taticas_perfil WHERE conta IS NULL");
  definirMeta("conta", userId);
  definirMeta("ultima_conta", userId);
  bd.guardar();
}

export function contaSaiu() {
  definirMeta("conta", null);
  bd.guardar();
  mudar({ fase: "parado", erro: null });
}

// A conta foi apagada: as equipas ficam no aparelho, mas só cá.
export function contaApagada() {
  bd.transacao(() => {
    bd.executar("UPDATE equipas SET nuvem = 0, na_nuvem = 0, papel = NULL");
    bd.executar("UPDATE taticas_perfil SET conta = NULL");
    bd.executar("DELETE FROM sync_fila");
    bd.executar("DELETE FROM sync_apagados");
    bd.executar("DELETE FROM sync_cursor");
    bd.executar("DELETE FROM sync_imagens");
    bd.executar("DELETE FROM sync_imagens_apagar");
    bd.executar("DELETE FROM sync_meta WHERE chave IN ('conta', 'ultima_conta')");
  });
  bd.guardar();
  mudar({ fase: "parado", erro: null, quando: null });
}

// Equipas que só estão neste aparelho (podem juntar-se à conta).
export function equipasSoNoAparelho() {
  return bd.consultar("SELECT team_id, nome_equipa FROM equipas WHERE nuvem = 0 ORDER BY nome_equipa");
}

// Junta equipas deste aparelho à conta: passam a sincronizar, com tudo o que têm.
export async function juntarEquipasAConta(ids) {
  bd.transacao(() => {
    for (const id of ids) {
      bd.executar("UPDATE equipas SET nuvem = 1, papel = 'dono' WHERE team_id = ? AND nuvem = 0", [id]);
      const fila = (t, sql) => bd.executar(`INSERT OR IGNORE INTO sync_fila (tabela, id_local) ${sql}`, [id]);
      fila("equipas", "SELECT 'equipas', team_id FROM equipas WHERE team_id = ?");
      fila("jogadores", "SELECT 'jogadores', id_jogador FROM jogadores WHERE team_id = ?");
      fila("games", "SELECT 'games', game_id FROM games WHERE team_id = ?");
      fila("eventos", "SELECT 'eventos', e.id_evento FROM eventos e JOIN games g ON g.game_id = e.id_jogo WHERE g.team_id = ?");
      fila("tatica", "SELECT 'tatica', team_id FROM equipas WHERE team_id = ?");
      fila("quadro", "SELECT 'quadro', team_id FROM quadros_taticos WHERE team_id = ?");
    }
  });
  await bd.guardar();
  sincronizar();
}

// ---------- Converter linhas (aparelho <-> servidor) ----------

const uidDe = (tabela, pk, id) => (id == null ? null : um(`SELECT uid FROM ${tabela} WHERE ${pk} = ?`, [id])?.uid ?? null);
const idDe = (tabela, pk, uid) => (uid == null ? null : um(`SELECT ${pk} AS id FROM ${tabela} WHERE uid = ?`, [uid])?.id ?? null);

const COLUNAS_JOGO = [
  "data", "competicao", "nome_adversario", "cor_principal_adversario", "cor_secundaria_adversario", "local",
  "golos_nossos", "golos_adversario", "expulsos_nossos", "expulsos_adversario", "penaltis_nossos", "penaltis_adversario",
  "modo", "estado", "duracao_parte",
];
const COLUNAS_EVENTO = ["tipo", "equipa", "posicao", "minuto", "minuto_extra", "resultado", "lugar", "lugar_sem_bola", "funcao", "segundo", "descricao"];

const lerJson = (t) => {
  if (t == null) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
};

// O quadro tático guarda os jogadores como "j<id local>": troca por "j<uid>" (e ao contrário).
function traduzirQuadro(estado, traduzir) {
  if (!estado || typeof estado !== "object") return estado;
  const chave = (k) => {
    if (typeof k !== "string" || !k.startsWith("j")) return k;
    const novo = traduzir(k.slice(1));
    return novo == null ? null : `j${novo}`;
  };
  const r = { ...estado };
  if (estado.pos) {
    r.pos = {};
    for (const [k, v] of Object.entries(estado.pos)) {
      const n = chave(k);
      if (n) r.pos[n] = v;
    }
  }
  if (estado.gr) r.gr = chave(estado.gr);
  if (Array.isArray(estado.destaques)) r.destaques = estado.destaques.map(chave).filter(Boolean);
  return r;
}

function paraServidor(tabela, id) {
  if (tabela === "equipas") {
    const e = um("SELECT * FROM equipas WHERE team_id = ?", [id]);
    return e && { id: e.uid, nome_equipa: e.nome_equipa, cor_principal: e.cor_principal, cor_secundaria: e.cor_secundaria, nome_imagem: e.nome_imagem, apagado: false };
  }
  if (tabela === "jogadores") {
    const j = um("SELECT j.*, e.uid AS team_uid FROM jogadores j JOIN equipas e ON e.team_id = j.team_id WHERE j.id_jogador = ?", [id]);
    if (!j) return null;
    const posicoes = {};
    for (const p of bd.consultar("SELECT posicao, nivel FROM jogador_posicoes WHERE id_jogador = ?", [id])) posicoes[p.posicao] = p.nivel;
    return { id: j.uid, team_id: j.team_uid, nome_jogador: j.nome_jogador, numero: j.numero, alcunha: j.alcunha, nome_foto: j.nome_foto, posicoes, apagado: false };
  }
  if (tabela === "games") {
    const g = um("SELECT g.*, e.uid AS team_uid FROM games g JOIN equipas e ON e.team_id = g.team_id WHERE g.game_id = ?", [id]);
    if (!g) return null;
    const r = { id: g.uid, team_id: g.team_uid, relogio: lerJson(g.relogio), apagado: false };
    for (const c of COLUNAS_JOGO) r[c] = g[c];
    return r;
  }
  if (tabela === "eventos") {
    const ev = um(
      `SELECT ev.*, g.uid AS jogo_uid, e.uid AS team_uid FROM eventos ev
         JOIN games g ON g.game_id = ev.id_jogo JOIN equipas e ON e.team_id = g.team_id WHERE ev.id_evento = ?`,
      [id]
    );
    if (!ev) return null;
    const r = {
      id: ev.uid, team_id: ev.team_uid, id_jogo: ev.jogo_uid,
      participante1: uidDe("jogadores", "id_jogador", ev.participante1),
      participante2: uidDe("jogadores", "id_jogador", ev.participante2),
      apagado: false,
    };
    for (const c of COLUNAS_EVENTO) r[c] = ev[c];
    return r;
  }
  if (tabela === "tatica") {
    const team = uidDe("equipas", "team_id", id);
    if (!team) return null;
    const linhas = bd
      .consultar("SELECT t.*, j.uid FROM tatica t JOIN jogadores j ON j.id_jogador = t.id_jogador WHERE t.team_id = ?", [id])
      .map((t) => ({ jogador: t.uid, lugar_com_bola: t.lugar_com_bola, lugar_sem_bola: t.lugar_sem_bola, funcao: t.funcao }));
    return { team_id: team, linhas };
  }
  if (tabela === "quadro") {
    const q = um("SELECT q.estado, e.uid FROM quadros_taticos q JOIN equipas e ON e.team_id = q.team_id WHERE q.team_id = ?", [id]);
    if (!q) return null;
    return { team_id: q.uid, estado: traduzirQuadro(lerJson(q.estado), (n) => uidDe("jogadores", "id_jogador", Number(n))) };
  }
  return null;
}

// ---------- Enviar ----------

const NO_SERVIDOR = { taticas_perfil: "taticas_perfil", equipas: "equipas", jogadores: "jogadores", games: "jogos", eventos: "eventos", tatica: "taticas", quadro: "quadros_taticos" };
const ORDEM = ["equipas", "jogadores", "games", "eventos", "tatica", "quadro"];

async function enviar() {
  const nuvem = `(SELECT team_id FROM equipas WHERE nuvem = 1)`;
  for (const tabela of ORDEM) {
    const fila = bd.consultar(`SELECT f.id_local, f.versao FROM sync_fila f WHERE f.tabela = ? AND ${equipaDaFila("f")} IN ${nuvem}`, [tabela]);
    for (let i = 0; i < fila.length; i += LOTE) {
      const parte = fila.slice(i, i + LOTE);
      const linhas = parte.map((f) => paraServidor(tabela, f.id_local)).filter(Boolean);
      if (linhas.length) {
        const conflito = tabela === "tatica" || tabela === "quadro" ? "team_id" : "id";
        const { error } = await sb()
          .from(NO_SERVIDOR[tabela])
          // defaultToNull: false — as colunas que não vão (ex.: dono) ficam com o valor por omissão do servidor.
          .upsert(linhas, { onConflict: conflito, defaultToNull: false });
        if (error) throw error;
      }
      bd.aplicar(() => {
        for (const f of parte) bd.executar("DELETE FROM sync_fila WHERE tabela = ? AND id_local = ? AND versao = ?", [tabela, f.id_local, f.versao]);
        if (tabela === "equipas")
          for (const f of parte) bd.executar("UPDATE equipas SET na_nuvem = 1 WHERE team_id = ?", [f.id_local]);
      });
      await bd.guardar();
    }
    // As imagens vão logo a seguir às equipas (só se podem enviar para uma equipa que já existe no
    // servidor) e antes dos jogadores, para estarem lá quando outro aparelho receber quem as usa.
    if (tabela === "equipas") await enviarImagens();
  }
  await enviarTaticasPerfil();
  // Apagados: marcados no servidor (as linhas que nunca lá estiveram são ignoradas).
  for (const tabela of ["taticas_perfil", "eventos", "games", "jogadores", "equipas"]) {
    const uids = bd.consultar("SELECT uid FROM sync_apagados WHERE tabela = ?", [tabela]).map((l) => l.uid);
    for (let i = 0; i < uids.length; i += LOTE) {
      const parte = uids.slice(i, i + LOTE);
      if (tabela === "equipas") {
        // Só o dono apaga a equipa no servidor; para os outros, apagar no aparelho é só deixar de a ter cá.
        for (const uid of parte) {
          const { data, error } = await sb().from("equipas").update({ apagado: true }).eq("id", uid).select("id");
          if (error && !/dono/i.test(error.message)) throw error;
          // Era o dono: as imagens da equipa vão também. Se falhar, ficam lá (não pode travar a sincronização).
          if (!error && data?.length) await apagarPasta(uid).catch((e) => console.warn("Imagens da equipa apagada:", e));
        }
      } else {
        const { error } = await sb().from(NO_SERVIDOR[tabela]).update({ apagado: true }).in("id", parte);
        if (error) throw error;
      }
      bd.transacao(() => {
        for (const uid of parte) bd.executar("DELETE FROM sync_apagados WHERE tabela = ? AND uid = ?", [tabela, uid]);
      });
      await bd.guardar();
    }
  }
}

// Táticas guardadas com nome (são da conta, não de uma equipa).
async function enviarTaticasPerfil() {
  const eu = (await sessaoAtual())?.user?.id;
  if (!eu) return;
  const fila = bd.consultar(
    `SELECT f.id_local, f.versao, t.uid, t.nome, t.linhas FROM sync_fila f JOIN taticas_perfil t ON t.id_tatica = f.id_local
      WHERE f.tabela = 'taticas_perfil' AND (t.conta IS NULL OR t.conta = ?)`,
    [eu]
  );
  for (let i = 0; i < fila.length; i += LOTE) {
    const parte = fila.slice(i, i + LOTE);
    const { error } = await sb()
      .from("taticas_perfil")
      .upsert(parte.map((t) => ({ id: t.uid, nome: t.nome, linhas: lerJson(t.linhas) || [], apagado: false })), { onConflict: "id", defaultToNull: false });
    if (error) throw error;
    bd.aplicar(() => {
      for (const f of parte) {
        bd.executar("DELETE FROM sync_fila WHERE tabela = 'taticas_perfil' AND id_local = ? AND versao = ?", [f.id_local, f.versao]);
        bd.executar("UPDATE taticas_perfil SET conta = ? WHERE id_tatica = ?", [eu, f.id_local]);
      }
    });
    await bd.guardar();
  }
}

async function receberTaticasPerfil(eu) {
  const chave = `perfil:${eu}`;
  const cursor = um("SELECT cursor FROM sync_cursor WHERE team_uid = ?", [chave])?.cursor;
  const desde = cursor ? new Date(new Date(cursor).getTime() - MARGEM_MS).toISOString() : "1970-01-01T00:00:00Z";
  const linhas = await lerTudo(() => sb().from("taticas_perfil").select("*").eq("user_id", eu).gte("atualizado_em", desde).order("atualizado_em"));
  let mudou = false;
  let maior = cursor || "1970-01-01T00:00:00Z";
  bd.aplicar(() => {
    for (const t of linhas) {
      if (t.atualizado_em > maior) maior = t.atualizado_em;
      const local = um("SELECT id_tatica, nome, linhas FROM taticas_perfil WHERE uid = ?", [t.id]);
      if (t.apagado) {
        if (local) bd.executar("DELETE FROM taticas_perfil WHERE id_tatica = ?", [local.id_tatica]);
        mudou ||= !!local;
        continue;
      }
      if (local && sujo("taticas_perfil", local.id_tatica)) continue;
      if (local && local.nome === t.nome && estavel(lerJson(local.linhas)) === estavel(t.linhas)) continue;
      if (local) bd.executar("UPDATE taticas_perfil SET nome = ?, linhas = ?, conta = ? WHERE id_tatica = ?", [t.nome, JSON.stringify(t.linhas), eu, local.id_tatica]);
      else bd.executar("INSERT INTO taticas_perfil (uid, nome, linhas, conta) VALUES (?, ?, ?, ?)", [t.id, t.nome, JSON.stringify(t.linhas), eu]);
      mudou = true;
    }
    bd.executar("INSERT INTO sync_cursor (team_uid, cursor) VALUES (?, ?) ON CONFLICT (team_uid) DO UPDATE SET cursor = excluded.cursor", [chave, maior]);
  });
  return mudou;
}

// ---------- Receber ----------

async function lerTudo(consulta) {
  const linhas = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta().range(de, de + 999);
    if (error) throw error;
    linhas.push(...data);
    if (data.length < 1000) return linhas;
  }
}

// JSON com as chaves por ordem (o servidor guarda JSON noutra ordem).
function estavel(v) {
  if (v == null) return "null";
  if (Array.isArray(v)) return `[${v.map(estavel).join(",")}]`;
  if (typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${estavel(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

// A linha do servidor é igual à que já está no aparelho? (evita escrever e redesenhar à toa)
function igual(tabela, id, remoto) {
  const local = paraServidor(tabela, id);
  if (!local) return false;
  for (const [k, v] of Object.entries(local)) {
    if (k === "apagado") continue;
    if (estavel(v) !== estavel(remoto[k])) return false;
  }
  return true;
}

const sujo = (tabela, id) => !!um("SELECT 1 AS x FROM sync_fila WHERE tabela = ? AND id_local = ?", [tabela, id]);

async function receber() {
  const eu = (await sessaoAtual())?.user?.id;
  if (!eu) return false;
  const { data: membros, error } = await sb().from("membros").select("team_id, papel").eq("user_id", eu);
  if (error) throw error;
  const papelDe = new Map(membros.map((m) => [m.team_id, m.papel]));
  const equipasServidor = papelDe.size ? await lerTudo(() => sb().from("equipas").select("*").in("id", [...papelDe.keys()])) : [];
  let mudou = false;

  // Equipas: novas, alteradas, apagadas; e as que deixaram de ser nossas.
  bd.aplicar(() => {
    for (const e of equipasServidor) {
      const local = um("SELECT team_id FROM equipas WHERE uid = ?", [e.id]);
      if (e.apagado) {
        if (local) bd.executar("DELETE FROM equipas WHERE team_id = ?", [local.team_id]);
        mudou ||= !!local;
        continue;
      }
      if (!local) {
        bd.executar(
          `INSERT INTO equipas (uid, nome_equipa, cor_principal, cor_secundaria, nome_imagem, nuvem, na_nuvem, papel)
           VALUES (?, ?, ?, ?, ?, 1, 1, ?)`,
          [e.id, e.nome_equipa, e.cor_principal, e.cor_secundaria, e.nome_imagem, papelDe.get(e.id)]
        );
        mudou = true;
      } else {
        if (!sujo("equipas", local.team_id)) {
          const antes = um("SELECT nome_equipa, cor_principal, cor_secundaria, nome_imagem, papel FROM equipas WHERE team_id = ?", [local.team_id]);
          const papel = papelDe.get(e.id);
          if (antes.nome_equipa !== e.nome_equipa || antes.cor_principal !== e.cor_principal || antes.cor_secundaria !== e.cor_secundaria ||
              antes.nome_imagem !== e.nome_imagem || antes.papel !== papel) {
            bd.executar(
              "UPDATE equipas SET nome_equipa = ?, cor_principal = ?, cor_secundaria = ?, nome_imagem = ?, papel = ? WHERE team_id = ?",
              [e.nome_equipa, e.cor_principal, e.cor_secundaria, e.nome_imagem, papel, local.team_id]
            );
            mudou = true;
          }
        }
        bd.executar("UPDATE equipas SET nuvem = 1, na_nuvem = 1 WHERE team_id = ?", [local.team_id]);
      }
    }
    // Equipas que estavam na nuvem e de que já não se é membro (ou foram apagadas de vez).
    const noServidor = new Set(equipasServidor.filter((e) => !e.apagado).map((e) => e.id));
    for (const l of bd.consultar("SELECT team_id, uid FROM equipas WHERE nuvem = 1 AND na_nuvem = 1")) {
      if (!noServidor.has(l.uid)) {
        bd.executar("DELETE FROM equipas WHERE team_id = ?", [l.team_id]);
        bd.executar("DELETE FROM sync_cursor WHERE team_uid = ?", [l.uid]);
        mudou = true;
      }
    }
  });

  // Dados de cada equipa, desde o cursor.
  for (const e of equipasServidor.filter((x) => !x.apagado)) {
    const cursor = um("SELECT cursor FROM sync_cursor WHERE team_uid = ?", [e.id])?.cursor;
    const desde = cursor ? new Date(new Date(cursor).getTime() - MARGEM_MS).toISOString() : "1970-01-01T00:00:00Z";
    const pedir = (t) => lerTudo(() => sb().from(t).select("*").eq("team_id", e.id).gte("atualizado_em", desde).order("atualizado_em"));
    const [jogadores, jogos, eventos, taticas, quadros] = await Promise.all([
      pedir("jogadores"), pedir("jogos"), pedir("eventos"), pedir("taticas"), pedir("quadros_taticos"),
    ]);
    let maior = cursor || "1970-01-01T00:00:00Z";
    for (const l of [...jogadores, ...jogos, ...eventos, ...taticas, ...quadros]) if (l.atualizado_em > maior) maior = l.atualizado_em;
    bd.aplicar(() => {
      const team = idDe("equipas", "team_id", e.id);
      if (!team) return;
      for (const j of jogadores) mudou = aplicarJogador(team, j) || mudou;
      for (const g of jogos) mudou = aplicarJogo(team, g) || mudou;
      for (const ev of eventos) mudou = aplicarEvento(ev) || mudou;
      for (const t of taticas) mudou = aplicarTatica(team, t) || mudou;
      for (const q of quadros) mudou = aplicarQuadro(team, q) || mudou;
      bd.executar("INSERT INTO sync_cursor (team_uid, cursor) VALUES (?, ?) ON CONFLICT (team_uid) DO UPDATE SET cursor = excluded.cursor", [e.id, maior]);
    });
  }
  mudou = (await receberTaticasPerfil(eu)) || mudou;
  mudou = (await receberImagens()) || mudou;
  await bd.guardar();
  return mudou;
}

// ---------- Imagens (Storage, balde "imagens", em <uid da equipa>/<nome>) ----------

// Imagens usadas pelas equipas da nuvem: equipa, nome e papel.
const REFERENCIAS = `
  SELECT e.uid AS team_uid, e.nome_imagem AS nome, e.papel, e.na_nuvem FROM equipas e WHERE e.nuvem = 1 AND e.nome_imagem IS NOT NULL
  UNION
  SELECT e.uid, j.nome_foto, e.papel, e.na_nuvem FROM jogadores j JOIN equipas e ON e.team_id = j.team_id WHERE e.nuvem = 1 AND j.nome_foto IS NOT NULL`;
const IMAGENS_POR_ENVIAR = `
  SELECT r.team_uid, r.nome FROM (${REFERENCIAS}) r
   WHERE COALESCE(r.papel, 'dono') <> 'leitor' AND r.na_nuvem = 1
     AND r.nome IN (SELECT nome FROM imagens) AND r.nome NOT IN (SELECT nome FROM sync_imagens)`;
const tentarDepois = new Map(); // imagens que não se conseguiram descarregar: nome -> quando voltar a tentar
const semRede = (e) => !navigator.onLine || /fetch|network/i.test(e?.message || "");

async function enviarImagens() {
  const balde = sb().storage.from("imagens");
  for (const r of bd.consultar(IMAGENS_POR_ENVIAR)) {
    const img = um("SELECT tipo, dados FROM imagens WHERE nome = ?", [r.nome]);
    if (!img) continue;
    const { error } = await balde.upload(`${r.team_uid}/${r.nome}`, img.dados, { contentType: img.tipo, upsert: true });
    if (error) throw error;
    bd.aplicar(() => bd.executar("INSERT OR REPLACE INTO sync_imagens (nome, team_uid) VALUES (?, ?)", [r.nome, r.team_uid]));
    await bd.guardar();
  }
  // Imagens trocadas ou apagadas. (Se a equipa já não está cá, foi apagada ou deixada: isso trata-se à parte.)
  const apagar = bd.consultar("SELECT caminho, team_uid FROM sync_imagens_apagar");
  if (!apagar.length) return;
  const caminhos = apagar.filter((a) => um("SELECT 1 AS x FROM equipas WHERE uid = ? AND nuvem = 1", [a.team_uid])).map((a) => a.caminho);
  for (let i = 0; i < caminhos.length; i += LOTE) {
    const { error } = await balde.remove(caminhos.slice(i, i + LOTE));
    if (error) throw error;
  }
  bd.transacao(() => {
    for (const a of apagar) bd.executar("DELETE FROM sync_imagens_apagar WHERE caminho = ?", [a.caminho]);
  });
  await bd.guardar();
}

// Descarrega as imagens que as equipas da nuvem usam e que ainda não estão no aparelho.
async function receberImagens() {
  let mudou = false;
  const balde = sb().storage.from("imagens");
  const faltam = bd.consultar(`SELECT DISTINCT team_uid, nome FROM (${REFERENCIAS}) WHERE nome NOT IN (SELECT nome FROM imagens)`);
  for (const r of faltam) {
    if ((tentarDepois.get(r.nome) || 0) > Date.now()) continue;
    const { data, error } = await balde.download(`${r.team_uid}/${r.nome}`);
    if (error) {
      if (semRede(error)) throw error;
      // Ainda não chegou (o outro aparelho não a enviou) ou já não existe: tenta-se mais tarde.
      tentarDepois.set(r.nome, Date.now() + 60 * 1000);
      continue;
    }
    const bytes = new Uint8Array(await data.arrayBuffer());
    bd.aplicar(() => {
      bd.executar("INSERT OR REPLACE INTO imagens (nome, tipo, dados) VALUES (?, ?, ?)", [r.nome, data.type || "image/png", bytes]);
      bd.executar("INSERT OR REPLACE INTO sync_imagens (nome, team_uid) VALUES (?, ?)", [r.nome, r.team_uid]);
    });
    tentarDepois.delete(r.nome);
    mudou = true;
  }
  bd.aplicar(limparImagens);
  return mudou;
}

// Imagens que vieram da nuvem (ou para lá foram) e que já ninguém usa neste aparelho (trocadas
// noutro aparelho, ou de equipas que saíram): apagam-se só daqui. Chamar dentro de bd.aplicar.
function limparImagens() {
  bd.executar(`DELETE FROM imagens WHERE nome IN (SELECT nome FROM sync_imagens) AND nome NOT IN (
    SELECT nome_imagem FROM equipas WHERE nome_imagem IS NOT NULL UNION SELECT nome_foto FROM jogadores WHERE nome_foto IS NOT NULL)`);
  bd.executar("DELETE FROM sync_imagens WHERE nome NOT IN (SELECT nome FROM imagens)");
}

function aplicarJogador(team, j) {
  const id = idDe("jogadores", "id_jogador", j.id);
  if (j.apagado) {
    if (id) bd.executar("DELETE FROM jogadores WHERE id_jogador = ?", [id]);
    return !!id;
  }
  if (id && (sujo("jogadores", id) || igual("jogadores", id, j))) return false;
  let novo = id;
  if (id) {
    bd.executar("UPDATE jogadores SET nome_jogador = ?, numero = ?, alcunha = ?, nome_foto = ? WHERE id_jogador = ?",
      [j.nome_jogador, j.numero, j.alcunha, j.nome_foto, id]);
  } else {
    bd.executar("INSERT INTO jogadores (uid, team_id, nome_jogador, numero, alcunha, nome_foto) VALUES (?, ?, ?, ?, ?, ?)",
      [j.id, team, j.nome_jogador, j.numero, j.alcunha, j.nome_foto]);
    novo = idDe("jogadores", "id_jogador", j.id);
  }
  bd.executar("DELETE FROM jogador_posicoes WHERE id_jogador = ?", [novo]);
  for (const [posicao, nivel] of Object.entries(j.posicoes || {}))
    bd.executar("INSERT OR IGNORE INTO jogador_posicoes (id_jogador, posicao, nivel) VALUES (?, ?, ?)", [novo, posicao, nivel]);
  return true;
}

function aplicarJogo(team, g) {
  const id = idDe("games", "game_id", g.id);
  if (g.apagado) {
    if (id) bd.executar("DELETE FROM games WHERE game_id = ?", [id]);
    return !!id;
  }
  if (id && (sujo("games", id) || igual("games", id, g))) return false;
  const valores = [...COLUNAS_JOGO.map((c) => g[c]), g.relogio == null ? null : JSON.stringify(g.relogio)];
  if (id) {
    bd.executar(`UPDATE games SET ${COLUNAS_JOGO.map((c) => `${c} = ?`).join(", ")}, relogio = ? WHERE game_id = ?`, [...valores, id]);
  } else {
    bd.executar(`INSERT INTO games (uid, team_id, ${COLUNAS_JOGO.join(", ")}, relogio) VALUES (?, ?, ${COLUNAS_JOGO.map(() => "?").join(", ")}, ?)`,
      [g.id, team, ...valores]);
  }
  return true;
}

function aplicarEvento(ev) {
  const id = idDe("eventos", "id_evento", ev.id);
  if (ev.apagado) {
    if (id) bd.executar("DELETE FROM eventos WHERE id_evento = ?", [id]);
    return !!id;
  }
  if (id && (sujo("eventos", id) || igual("eventos", id, ev))) return false;
  const jogo = idDe("games", "game_id", ev.id_jogo);
  if (!jogo) return false; // jogo apagado ou ainda não recebido
  const valores = [
    jogo, idDe("jogadores", "id_jogador", ev.participante1), idDe("jogadores", "id_jogador", ev.participante2),
    ...COLUNAS_EVENTO.map((c) => ev[c]),
  ];
  if (id) {
    bd.executar(`UPDATE eventos SET id_jogo = ?, participante1 = ?, participante2 = ?, ${COLUNAS_EVENTO.map((c) => `${c} = ?`).join(", ")} WHERE id_evento = ?`,
      [...valores, id]);
  } else {
    bd.executar(`INSERT INTO eventos (uid, id_jogo, participante1, participante2, ${COLUNAS_EVENTO.join(", ")}) VALUES (?, ?, ?, ?, ${COLUNAS_EVENTO.map(() => "?").join(", ")})`,
      [ev.id, ...valores]);
  }
  return true;
}

function aplicarTatica(team, t) {
  if (sujo("tatica", team) || igual("tatica", team, t)) return false;
  bd.executar("DELETE FROM tatica WHERE team_id = ?", [team]);
  for (const l of (t.linhas || []).slice(0, 11)) {
    const jogador = idDe("jogadores", "id_jogador", l.jogador);
    if (!jogador) continue;
    bd.executar("INSERT OR IGNORE INTO tatica (team_id, id_jogador, lugar_com_bola, lugar_sem_bola, funcao) VALUES (?, ?, ?, ?, ?)",
      [team, jogador, l.lugar_com_bola ?? null, l.lugar_sem_bola ?? null, l.funcao ?? null]);
  }
  return true;
}

function aplicarQuadro(team, q) {
  if (sujo("quadro", team) || igual("quadro", team, q)) return false;
  const estado = traduzirQuadro(q.estado, (uid) => idDe("jogadores", "id_jogador", uid));
  bd.executar(`INSERT INTO quadros_taticos (team_id, estado) VALUES (?, ?) ON CONFLICT (team_id) DO UPDATE SET estado = excluded.estado`,
    [team, JSON.stringify(estado)]);
  return true;
}

// ---------- Ciclo ----------

// Envia e depois recebe. Se já estiver a correr, volta a correr no fim.
export function sincronizar() {
  if (aCorrer) {
    deNovo = true;
    return aCorrer;
  }
  aCorrer = (async () => {
    try {
      do {
        deNovo = false;
        // (Sem "return" aqui dentro: um pedido feito entretanto — deNovo — não se pode perder.)
        if (!meta("conta")) continue;
        const sessao = await Promise.race([sessaoAtual(), new Promise((r) => setTimeout(() => r("demorou"), 15000))]);
        if (sessao === "demorou") throw new Error("A ligação ao servidor está a demorar. Tenta outra vez.");
        if (!sessao) {
          mudar({ fase: "erro", erro: "A sessão terminou. Sai da conta e volta a entrar." });
          continue;
        }
        if (!navigator.onLine) {
          mudar({ fase: "sem-rede" });
          continue;
        }
        mudar({ fase: "a-sincronizar" });
        await enviar();
        const mudou = await receber();
        mudar({ fase: "feito", quando: new Date(), erro: null });
        if (mudou) window.dispatchEvent(new Event("futtrack:dados-remotos"));
      } while (deNovo);
    } catch (e) {
      console.warn("Sincronização:", e);
      const msg = mensagemErro(e);
      mudar({ fase: /internet/.test(msg) ? "sem-rede" : "erro", erro: msg });
    } finally {
      aCorrer = null;
    }
  })();
  return aCorrer;
}

let iniciado = false;
export function iniciarSync() {
  if (iniciado) return;
  iniciado = true;
  // Depois de cada alteração no aparelho, espera um pouco (juntam-se várias) e envia.
  window.addEventListener("futtrack:guardado", () => {
    clearTimeout(espera);
    espera = setTimeout(sincronizar, 1500);
    mudar({});
  });
  window.addEventListener("online", sincronizar);
  window.addEventListener("offline", () => mudar({ fase: "sem-rede" }));
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && sincronizar());
  setInterval(() => document.visibilityState === "visible" && sincronizar(), INTERVALO_MS);
}
