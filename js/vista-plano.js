// Separador "Tática": a tática da equipa, com três secções:
//   Com bola: o lugar de cada jogador quando temos a bola;
//   Sem bola: o lugar de cada jogador quando não temos a bola;
//   Funções: o que cada jogador tem de fazer (texto livre, até 300 caracteres).
// A tática tem no máximo 11 jogadores e fica na tabela `tatica`.
import { listarJogadores, listarTatica, guardarTatica } from "./db.js";
import { el, camisolaJogador } from "./util.js";
import { nomeMostrado } from "./vista-plantel.js";
import { criarEscolhaOnze } from "./escolha-onze.js";
import { lugar as lugarNum, lugarParaPosicao } from "./lugares.js";

const MAX = 11;
const MAX_FUNCAO = 300;

let equipa = null;
let plantel = [];
let linhas = new Map(); // id_jogador -> { id_jogador, com, sem, funcao }
let fase = "com"; // "com", "sem" ou "funcoes"

const $ = (id) => document.getElementById(id);
const contagem = $("contagem-plano");
const grelha = $("plano-grelha");
const blocoFuncoes = $("plano-funcoes");
const listaFuncoes = $("lista-funcoes");

const campoDaFase = () => (fase === "sem" ? "sem" : "com");
const outroCampo = (c) => (c === "com" ? "sem" : "com");

const escolha = criarEscolhaOnze({
  campo: $("plano-campo"),
  lista: $("plano-lista"),
  dica: $("plano-dica"),
  contagem: null,
  plantel: () => plantel,
  equipa: () => equipa,
  max: MAX,
  // Pode entrar quem já está na tática (ainda sem lugar nesta fase) ou, se houver espaço, um jogador novo.
  podeEntrar: (j) => linhas.has(j.id_jogador) || linhas.size < MAX,
  etiqueta: (j) => (linhas.has(j.id_jogador) ? "sem lugar" : null),
  textos: {
    cheio: "A tática já tem 11 jogadores. Tira um ou escolhe um lugar ocupado para trocar.",
    tirar: "Tirar da tática",
    nenhum: "Escolhe um jogador e depois o lugar no campo. As cores mostram onde ele joga melhor.",
    vazio: "O plantel está vazio. Adiciona jogadores no separador Plantel.",
  },
  aoMudar: (ocupados) => {
    const campo = campoDaFase();
    const outro = outroCampo(campo);
    const ids = new Set([...ocupados.values()].map((j) => j.id_jogador));
    // Quem saiu do campo nesta fase sai da tática.
    for (const [id, l] of linhas) if (l[campo] != null && !ids.has(id)) linhas.delete(id);
    for (const l of linhas.values()) if (!ids.has(l.id_jogador)) l[campo] = null;
    for (const [num, j] of ocupados) {
      const l = linhas.get(j.id_jogador);
      if (l) {
        l[campo] = num;
        continue;
      }
      // Jogador novo na tática: na outra fase fica no mesmo lugar, ou no mais parecido que estiver livre.
      const usados = new Set([...linhas.values()].map((x) => x[outro]).filter((n) => n != null));
      const nl = { id_jogador: j.id_jogador, com: null, sem: null, funcao: "" };
      nl[campo] = num;
      nl[outro] = !usados.has(num) ? num : lugarParaPosicao(lugarNum(num).pos, usados)?.num ?? null;
      linhas.set(j.id_jogador, nl);
    }
    guardar();
    atualizarContagem();
  },
});

// ---------- Gravar ----------

let fila = Promise.resolve();
function guardar() {
  const team_id = equipa.team_id;
  const dados = [...linhas.values()].map((l) => ({
    id_jogador: l.id_jogador,
    lugar_com_bola: l.com,
    lugar_sem_bola: l.sem,
    funcao: l.funcao?.trim() || null,
  }));
  fila = fila.then(() => guardarTatica(team_id, dados)).catch((e) => {
    console.error(e);
    alert("Não foi possível guardar a tática.");
  });
}

// ---------- Desenho ----------

function atualizarContagem() {
  contagem.textContent = `${linhas.size}/${MAX} jogadores`;
}

function ocupadosDaFase() {
  const campo = campoDaFase();
  const porId = new Map(plantel.map((j) => [j.id_jogador, j]));
  const m = new Map();
  for (const l of linhas.values()) if (l[campo] != null && porId.has(l.id_jogador)) m.set(l[campo], porId.get(l.id_jogador));
  return m;
}

function desenharFuncoes() {
  const porId = new Map(plantel.map((j) => [j.id_jogador, j]));
  const ordem = [...linhas.values()]
    .filter((l) => porId.has(l.id_jogador))
    .sort((a, b) => (a.com ?? 99) - (b.com ?? 99));
  $("sem-funcoes").hidden = ordem.length > 0;
  listaFuncoes.replaceChildren(
    ...ordem.map((l) => {
      const j = porId.get(l.id_jogador);
      const chip = (rotulo, num) =>
        el("span", { class: "fase-chip", title: rotulo }, `${rotulo}: `, el("strong", {}, num != null ? lugarNum(num).pos : "—"));
      const texto = el("textarea", {
        class: "texto-funcao",
        maxlength: String(MAX_FUNCAO),
        rows: "2",
        placeholder: "Ex.: Pressiona o central adversário, fecha por dentro sem bola, ataca a profundidade.",
        "aria-label": `Função de ${nomeMostrado(j)}`,
      });
      texto.value = l.funcao || "";
      const resto = el("span", { class: "resto-funcao" });
      const atualizarResto = () => (resto.textContent = `${texto.value.length}/${MAX_FUNCAO}`);
      atualizarResto();
      let espera = null;
      texto.addEventListener("input", () => {
        l.funcao = texto.value.slice(0, MAX_FUNCAO);
        atualizarResto();
        clearTimeout(espera);
        espera = setTimeout(guardar, 400);
      });
      texto.addEventListener("blur", () => {
        clearTimeout(espera);
        guardar();
      });
      return el(
        "li",
        { class: "linha-funcao" },
        camisolaJogador(equipa, j),
        el(
          "div",
          { class: "corpo-funcao" },
          el("div", { class: "cab-funcao" }, el("strong", {}, nomeMostrado(j)), chip("Com bola", l.com), chip("Sem bola", l.sem), resto),
          texto
        )
      );
    })
  );
}

function mostrarFase(nova) {
  fase = nova;
  for (const b of document.querySelectorAll(".aba-plano")) {
    const ativa = b.dataset.fase === nova;
    b.classList.toggle("ativa", ativa);
    b.setAttribute("aria-selected", ativa);
  }
  grelha.hidden = nova === "funcoes";
  blocoFuncoes.hidden = nova !== "funcoes";
  if (nova === "funcoes") desenharFuncoes();
  else escolha.definir(ocupadosDaFase());
}

for (const b of document.querySelectorAll(".aba-plano")) b.addEventListener("click", () => mostrarFase(b.dataset.fase));

$("btn-plano-limpar").addEventListener("click", () => {
  if (!linhas.size || !confirm("Tirar todos os jogadores da tática (com e sem bola) e apagar as funções?")) return;
  linhas = new Map();
  guardar();
  atualizarContagem();
  mostrarFase(fase);
});

// ---------- Ecrã ----------

export async function mostrarPlano(eq) {
  equipa = eq;
  plantel = listarJogadores(equipa.team_id);
  linhas = new Map(
    listarTatica(equipa.team_id).map((t) => [
      t.id_jogador,
      { id_jogador: t.id_jogador, com: t.lugar_com_bola, sem: t.lugar_sem_bola, funcao: t.funcao || "" },
    ])
  );
  atualizarContagem();
  mostrarFase("com"); // por predefinição mostra-se a tática com bola
}
