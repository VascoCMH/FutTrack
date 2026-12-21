// Página de uma equipa: cabeçalho nas cores da equipa, forma recente e últimos jogos.
import {
  obterEquipa,
  obterImagem,
  listarJogos,
  resumoJogos,
  criarJogo,
  criarJogoDetalhado,
  listarJogadores,
  ultimoOnze,
  listarCompeticoes,
  listarAdversarios,
} from "./db.js";
import { el, elementoLogo, corTexto, formatarData, hojeISO, UrlsImagens } from "./util.js";
import { mostrarPlantel } from "./vista-plantel.js";
import { mostrarTatica } from "./vista-tatica.js";
import { editarEquipa } from "./vista-equipas.js";
import { nomeMostrado } from "./vista-plantel.js";
import { nomePosicao, NIVEIS, legendaNiveis } from "./posicoes.js";
import { nivelNaPosicao, LUGARES_ONZE } from "./campo-onze.js";
import { lerMinuto } from "./eventos.js";

const urls = new UrlsImagens();
let equipaAtual = null;
let separadorAtual = "jogos";
let urlLogoAtual = null;

const cabecalho = document.getElementById("cabecalho-equipa");
const logoEquipa = document.getElementById("logo-equipa");
const nomeEquipa = document.getElementById("nome-equipa");
const forma = document.getElementById("forma");
const resumoNumeros = document.getElementById("resumo-numeros");
const listaJogos = document.getElementById("lista-jogos");
const estadoJogos = document.getElementById("estado-jogos");

// ---------- Desenho de um jogo ----------

// Resultado do ponto de vista da nossa equipa: "v", "e" ou "d".
function resultado(jogo) {
  if (jogo.golos_nossos > jogo.golos_adversario) return "v";
  if (jogo.golos_nossos < jogo.golos_adversario) return "d";
  return "e";
}

function ganhouPenaltis(jogo) {
  if (jogo.penaltis_nossos == null) return null;
  return jogo.penaltis_nossos > jogo.penaltis_adversario ? "nos" : "adv";
}

const NOMES_RESULTADO = { v: "Vitória", e: "Empate", d: "Derrota" };

function bola(jogo) {
  const r = resultado(jogo);
  let titulo = NOMES_RESULTADO[r];
  if (jogo.penaltis_nossos != null) {
    titulo += ganhouPenaltis(jogo) === "nos" ? " (ganhou nos penáltis)" : " (perdeu nos penáltis)";
  }
  return el("span", { class: `bola ${r}`, title: titulo, role: "img", "aria-label": titulo });
}

function cartoes(n) {
  if (!n) return null;
  const caixa = el("span", {
    class: "cartoes",
    title: `${n} ${n === 1 ? "expulsão" : "expulsões"}`,
    "aria-label": `${n} ${n === 1 ? "expulsão" : "expulsões"}`,
  });
  const mostrar = Math.min(n, 3);
  for (let i = 0; i < mostrar; i++) caixa.append(el("span", { class: "cartao" }));
  if (n > mostrar) caixa.append(el("span", { class: "cartoes-mais" }, `+${n - mostrar}`));
  return caixa;
}

function emblema(cor1, cor2) {
  return el("span", { class: "emblema", "--cor1": cor1, "--cor2": cor2, "aria-hidden": "true" });
}

function lado(nome, cor1, cor2, expulsos, nosso, alinhamento) {
  return el(
    "div",
    { class: `lado-jogo ${alinhamento}${nosso ? " nosso" : ""}` },
    emblema(cor1, cor2),
    el("span", { class: "nome-lado" }, nome),
    cartoes(expulsos)
  );
}

// clicavel: a linha abre o ecrã do jogo (não na pré-visualização do formulário).
export function linhaJogo(jogo, equipa, clicavel = false) {
  const nos = {
    nome: equipa.nome_equipa,
    cor1: equipa.cor_principal,
    cor2: equipa.cor_secundaria,
    golos: jogo.golos_nossos,
    exp: jogo.expulsos_nossos,
    pen: jogo.penaltis_nossos,
    nosso: true,
  };
  const adv = {
    nome: jogo.nome_adversario,
    cor1: jogo.cor_principal_adversario,
    cor2: jogo.cor_secundaria_adversario,
    golos: jogo.golos_adversario,
    exp: jogo.expulsos_adversario,
    pen: jogo.penaltis_adversario,
    nosso: false,
  };
  // A equipa da casa aparece à esquerda. Em campo neutro, a nossa fica à esquerda.
  const [esq, dir] = jogo.local === "fora" ? [adv, nos] : [nos, adv];
  const vencedorPen = ganhouPenaltis(jogo);
  const pEsq = vencedorPen && (vencedorPen === "nos") === esq.nosso;
  const pDir = vencedorPen && !pEsq;

  const marca = el(
    "div",
    { class: "marcador" },
    el("span", { class: `p p-esq${pEsq ? "" : " vazio"}`, title: pEsq ? "Ganhou nos penáltis" : "" }, "p"),
    el("span", { class: "golos golos-esq" }, `${esq.golos}`),
    el("span", { class: "traco" }, "–"),
    el("span", { class: "golos golos-dir" }, `${dir.golos}`),
    el("span", { class: `p p-dir${pDir ? "" : " vazio"}`, title: pDir ? "Ganhou nos penáltis" : "" }, "p")
  );
  const marcaWrap = el(
    "div",
    { class: "marcador-wrap" },
    marca,
    jogo.penaltis_nossos != null
      ? el("span", { class: "gp" }, `g.p. ${esq.pen}–${dir.pen}`)
      : null
  );

  const d = formatarData(jogo.data);
  const LOCAIS = { casa: ["C", "Casa"], fora: ["F", "Fora"], neutro: ["N", "Campo neutro"] };
  const [letra, local] = LOCAIS[jogo.local];

  const li = el(
    "li",
    { class: `jogo${clicavel ? " clicavel" : ""}${jogo.estado === "em_curso" ? " em-curso" : ""}` },
    jogo.estado === "em_curso" ? el("span", { class: "bola vivo", title: "Jogo a decorrer" }) : bola(jogo),
    el(
      "div",
      { class: "data-jogo" },
      el("span", { class: "dia" }, d.dia),
      el("span", { class: "mes" }, `${d.mes} ${d.ano.slice(2)}`)
    ),
    el(
      "div",
      { class: "corpo-jogo" },
      el(
        "div",
        { class: "meta-jogo" },
        el("span", { class: `local ${jogo.local}`, title: local }, letra),
        el("span", { class: "competicao" }, jogo.competicao),
        jogo.estado === "em_curso" ? el("span", { class: "ao-vivo" }, "Ao vivo") : null
      ),
      el(
        "div",
        { class: "confronto" },
        lado(esq.nome, esq.cor1, esq.cor2, esq.exp, esq.nosso, "esq"),
        marcaWrap,
        lado(dir.nome, dir.cor1, dir.cor2, dir.exp, dir.nosso, "dir")
      )
    )
  );
  if (clicavel) {
    const abrir = () => (location.hash = `#/jogo/${jogo.game_id}`);
    li.tabIndex = 0;
    li.setAttribute("role", "link");
    li.setAttribute("aria-label", `Abrir jogo contra ${jogo.nome_adversario}`);
    li.addEventListener("click", abrir);
    li.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        abrir();
      }
    });
  }
  return li;
}

// ---------- Ecrã ----------

const secaoJogos = document.getElementById("secao-jogos");
const secaoPlantel = document.getElementById("secao-plantel");
const sepJogos = document.getElementById("sep-jogos");
const sepPlantel = document.getElementById("sep-plantel");
const sepTatica = document.getElementById("sep-tatica");
const secaoTatica = document.getElementById("secao-tatica");
const btnNovoJogo = document.getElementById("btn-novo-jogo");
const btnNovoJogador = document.getElementById("btn-novo-jogador");

// separador: "jogos", "plantel" ou "tatica"
export async function mostrarEquipa(team_id, separador = "jogos") {
  const equipa = obterEquipa(team_id);
  if (!equipa) {
    location.hash = "#/";
    return;
  }
  equipaAtual = equipa;
  separadorAtual = separador;
  urls.libertar();
  urlLogoAtual = urls.criar(await obterImagem(equipa.nome_imagem));

  cabecalho.style.setProperty("--cor1", equipa.cor_principal);
  cabecalho.style.setProperty("--cor2", equipa.cor_secundaria);
  cabecalho.style.setProperty("--texto-cab", corTexto(equipa.cor_principal));
  logoEquipa.replaceChildren(
    elementoLogo(equipa.nome_equipa, equipa.cor_principal, equipa.cor_secundaria, urlLogoAtual, "logo grande")
  );
  nomeEquipa.textContent = equipa.nome_equipa;
  document.title = `${equipa.nome_equipa} · FutTrack`;

  sepJogos.href = `#/equipa/${equipa.team_id}`;
  sepPlantel.href = `#/equipa/${equipa.team_id}/plantel`;
  sepTatica.href = `#/equipa/${equipa.team_id}/tatica`;
  const secoes = {
    jogos: [sepJogos, secaoJogos, btnNovoJogo],
    plantel: [sepPlantel, secaoPlantel, btnNovoJogador],
    tatica: [sepTatica, secaoTatica, null],
  };
  for (const [nome, [sep, secao, fab]] of Object.entries(secoes)) {
    const ativo = nome === separador;
    sep.classList.toggle("ativo", ativo);
    sep.toggleAttribute("aria-current", ativo);
    secao.hidden = !ativo;
    if (fab) fab.hidden = !ativo;
  }

  // No Tactics board a página não faz scroll: o quadro ocupa o espaço que sobra.
  document.body.classList.toggle("sem-scroll", separador === "tatica");

  if (separador === "plantel") await mostrarPlantel(equipa);
  else if (separador === "tatica") await mostrarTatica(equipa);
  else desenharJogos();
}

function desenharJogos() {
  const equipa = equipaAtual;
  const jogos = listarJogos(equipa.team_id);
  listaJogos.replaceChildren(...jogos.map((j) => linhaJogo(j, equipa, true)));
  estadoJogos.hidden = jogos.length > 0;
  estadoJogos.innerHTML = "Ainda não há jogos registados.<br>Carrega no <strong>+</strong> para registar o primeiro.";

  // Forma: últimos 5 jogos terminados, do mais antigo (esquerda) para o mais recente (direita).
  const ultimos = jogos.filter((j) => j.estado !== "em_curso").slice(0, 5).reverse();
  forma.replaceChildren(
    ...ultimos.map((j) => {
      const b = bola(j);
      b.classList.add("grande");
      if (j.penaltis_nossos != null) b.textContent = "p";
      return b;
    })
  );
  if (ultimos.length === 0) forma.append(el("span", { class: "vazio" }, "—"));

  const r = resumoJogos(equipa.team_id);
  const dg = r.marcados - r.sofridos;
  const numeros = [
    ["J", r.jogos, "Jogos"],
    ["V", r.vitorias, "Vitórias"],
    ["E", r.empates, "Empates"],
    ["D", r.derrotas, "Derrotas"],
    ["GM", r.marcados, "Golos marcados"],
    ["GS", r.sofridos, "Golos sofridos"],
    ["DG", dg > 0 ? `+${dg}` : `${dg}`, "Diferença de golos"],
  ];
  resumoNumeros.replaceChildren(
    ...numeros.map(([sigla, valor, titulo]) =>
      el("div", { class: "numero", title: titulo }, el("span", { class: "valor" }, `${valor}`), el("span", { class: "sigla" }, sigla))
    )
  );
}

document.getElementById("btn-editar-equipa").addEventListener("click", () => {
  const equipa = equipaAtual;
  editarEquipa(equipa, () => mostrarEquipa(equipa.team_id, separadorAtual));
});

export function sairEquipa() {
  equipaAtual = null;
  document.body.classList.remove("sem-scroll");
}

// ---------- Formulário de novo jogo ----------
// Passo 1: escolher "Simples" ou "In depth". Passo 2: dados do jogo.

const dialogo = document.getElementById("dialogo-jogo");
const form = document.getElementById("form-jogo");
const f = {
  data: document.getElementById("jogo-data"),
  competicao: document.getElementById("jogo-competicao"),
  adversario: document.getElementById("jogo-adversario"),
  cor1: document.getElementById("jogo-cor1"),
  cor2: document.getElementById("jogo-cor2"),
  golosNossos: document.getElementById("jogo-golos-nossos"),
  golosAdv: document.getElementById("jogo-golos-adv"),
  expNossos: document.getElementById("jogo-exp-nossos"),
  expAdv: document.getElementById("jogo-exp-adv"),
  comPenaltis: document.getElementById("jogo-com-penaltis"),
  penNossos: document.getElementById("jogo-pen-nossos"),
  penAdv: document.getElementById("jogo-pen-adv"),
  duracao: document.getElementById("jogo-duracao"),
};
const tituloJogo = document.getElementById("titulo-jogo");
const escolhaModo = document.getElementById("escolha-modo");
const corpoForm = document.getElementById("corpo-form-jogo");
const parteSimples = document.getElementById("parte-simples");
const parteDetalhada = document.getElementById("parte-detalhada");
const detalheNossos = document.getElementById("detalhe-nossos");
const passosJogo = document.getElementById("passos-jogo");
const passoDados = document.getElementById("passo-dados");
const passoOnze = document.getElementById("passo-onze");
const passoSuplentes = document.getElementById("passo-suplentes");
const contagemOnze = document.getElementById("contagem-onze");
const btnOnzeUltimo = document.getElementById("btn-onze-ultimo");
const campoEscolha = document.getElementById("campo-escolha");
const listaEscolha = document.getElementById("lista-escolha");
const dicaOnze = document.getElementById("dica-onze");
const listaSuplentes = document.getElementById("lista-suplentes");
const blocoPenaltis = document.getElementById("bloco-penaltis");
const camposPenaltis = document.getElementById("campos-penaltis");
const erroJogo = document.getElementById("erro-jogo");
const previewJogo = document.getElementById("preview-jogo");
const btnGuardarJogo = document.getElementById("btn-guardar-jogo");
let adversariosConhecidos = [];
let plantel = [];
let modo = null; // "simples" ou "detalhado"
let passo = "dados"; // in depth: "dados", "onze" ou "suplentes"
let ocupados = new Map(); // onze: id do lugar -> jogador
let jogadorSel = null; // jogador escolhido na lista (ou no campo), à espera de um lugar
let suplentesDesmarcados = new Set(); // jogadores que não vão para o banco
// Escolhas de cada golo/expulsão, guardadas para não se perderem quando o número muda.
let infoGolos = [];
let infoExpulsoes = [];

function inteiro(input, max = 99) {
  const n = parseInt(input.value, 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0;
}

function lerFormulario() {
  const golosNossos = inteiro(f.golosNossos, 30);
  const golosAdv = inteiro(f.golosAdv, 30);
  const empate = golosNossos === golosAdv;
  const pen = empate && f.comPenaltis.checked;
  return {
    team_id: equipaAtual.team_id,
    data: f.data.value || hojeISO(),
    competicao: f.competicao.value.trim(),
    nome_adversario: f.adversario.value.trim(),
    cor_principal_adversario: f.cor1.value,
    cor_secundaria_adversario: f.cor2.value,
    local: form.elements.local.value,
    golos_nossos: golosNossos,
    golos_adversario: golosAdv,
    expulsos_nossos: inteiro(f.expNossos, 11),
    expulsos_adversario: inteiro(f.expAdv, 11),
    penaltis_nossos: pen ? inteiro(f.penNossos) : null,
    penaltis_adversario: pen ? inteiro(f.penAdv) : null,
    duracao_parte: Math.max(5, Math.min(60, inteiro(f.duracao, 60) || 45)),
  };
}

// <select> com os jogadores do plantel.
function seletorJogador(valor, primeiras, rotulo) {
  const sel = el("select", { "aria-label": rotulo });
  for (const [v, texto] of primeiras) sel.append(el("option", { value: v }, texto));
  for (const j of plantel) {
    sel.append(el("option", { value: String(j.id_jogador) }, `${j.numero != null ? j.numero + " · " : ""}${nomeMostrado(j)}`));
  }
  sel.value = valor ?? "";
  if (sel.selectedIndex < 0) sel.value = "";
  return sel;
}

function campoMinuto(valor, rotulo) {
  return el("input", {
    type: "text",
    class: "minuto-input",
    inputmode: "numeric",
    placeholder: "min",
    maxlength: "6",
    value: valor || "",
    "aria-label": rotulo,
    title: "Minuto (opcional). Ex.: 67 ou 45+2",
  });
}

// Guarda o que está escrito nas linhas antes de as redesenhar.
function lerDetalhe() {
  detalheNossos.querySelectorAll(".linha-golo").forEach((linha, i) => {
    const [marc, assist] = linha.querySelectorAll("select");
    infoGolos[i] = {
      marcador: marc.value,
      assistencia: assist.value,
      penalti: linha.querySelector(".pen-golo input").checked,
      minuto: linha.querySelector(".minuto-input").value,
    };
  });
  detalheNossos.querySelectorAll(".linha-expulsao").forEach((linha, i) => {
    infoExpulsoes[i] = { jogador: linha.querySelector("select").value, minuto: linha.querySelector(".minuto-input").value };
  });
}

// Uma linha por golo nosso (marcador + assistência) e por expulsão nossa (jogador).
function desenharDetalhe() {
  lerDetalhe();
  const golos = inteiro(f.golosNossos, 30);
  const expulsos = inteiro(f.expNossos, 11);
  const filhos = [];
  if (golos || expulsos) {
    filhos.push(el("span", { class: "rotulo" }, `${equipaAtual.nome_equipa}: quem marcou e quem foi expulso`));
    if (!plantel.length) {
      filhos.push(el("p", { class: "nota" }, "O plantel está vazio: adiciona jogadores no separador Plantel para os associar aos golos."));
    }
  }
  for (let i = 0; i < golos; i++) {
    const info = infoGolos[i] || {};
    filhos.push(
      el(
        "div",
        { class: "linha-golo" },
        el("span", { class: "icone-linha", title: `Golo ${i + 1}` }, "⚽"),
        seletorJogador(info.marcador, [["", "Marcador desconhecido"], ["autogolo", "Autogolo do adversário"]], `Marcador do golo ${i + 1}`),
        seletorJogador(info.assistencia, [["", "Sem assistência"]], `Assistência do golo ${i + 1}`),
        el(
          "label",
          { class: "pen-golo", title: "Golo de penálti" },
          el("input", { type: "checkbox", checked: !!info.penalti }),
          el("span", {}, "Pen.")
        ),
        campoMinuto(info.minuto, `Minuto do golo ${i + 1}`)
      )
    );
  }
  for (let i = 0; i < expulsos; i++) {
    const info = infoExpulsoes[i] || {};
    filhos.push(
      el(
        "div",
        { class: "linha-expulsao" },
        el("span", { class: "icone-linha", title: `Expulsão ${i + 1}` }, el("span", { class: "cartao-mini encarnado" })),
        seletorJogador(info.jogador, [["", "Jogador desconhecido"]], `Jogador expulso ${i + 1}`),
        campoMinuto(info.minuto, `Minuto da expulsão ${i + 1}`)
      )
    );
  }
  detalheNossos.replaceChildren(...filhos);
  detalheNossos.hidden = filhos.length === 0;
  atualizarAssistencias();
}

// Numa linha de golo, o marcador não pode ser também quem assistiu (e num autogolo não há assistência).
function atualizarAssistencias() {
  detalheNossos.querySelectorAll(".linha-golo").forEach((linha) => {
    const [marc, assist] = linha.querySelectorAll("select");
    const pen = linha.querySelector(".pen-golo input");
    pen.disabled = marc.value === "autogolo";
    if (pen.disabled) pen.checked = false;
    // Num golo de penálti não há assistência.
    assist.disabled = marc.value === "autogolo" || pen.checked;
    if (assist.disabled) assist.value = "";
    for (const op of assist.options) op.disabled = op.value !== "" && op.value === marc.value;
    if (assist.value && assist.value === marc.value) assist.value = "";
  });
}

// Eventos a gravar num jogo simples.
function eventosSimples(jogo) {
  lerDetalhe();
  const id = (v) => (v && v !== "autogolo" ? Number(v) : null);
  const eventos = [];
  for (let i = 0; i < jogo.golos_nossos; i++) {
    const info = infoGolos[i] || {};
    const min = lerMinuto(info.minuto);
    if (!min) throw new Error(`O minuto do golo ${i + 1} não é válido (ex.: 67 ou 45+2).`);
    if (info.marcador === "autogolo") eventos.push({ tipo: "autogolo", equipa: "adversario", ...min });
    else if (info.penalti) eventos.push({ tipo: "penalti", resultado: "golo", equipa: "nossa", participante1: id(info.marcador), ...min });
    else eventos.push({ tipo: "golo", equipa: "nossa", participante1: id(info.marcador), participante2: id(info.assistencia), ...min });
  }
  for (let i = 0; i < jogo.golos_adversario; i++) eventos.push({ tipo: "golo", equipa: "adversario" });
  for (let i = 0; i < jogo.expulsos_nossos; i++) {
    const info = infoExpulsoes[i] || {};
    const min = lerMinuto(info.minuto);
    if (!min) throw new Error(`O minuto da expulsão ${i + 1} não é válido (ex.: 67 ou 45+2).`);
    eventos.push({ tipo: "encarnado", equipa: "nossa", participante1: id(info.jogador), ...min });
  }
  for (let i = 0; i < jogo.expulsos_adversario; i++) eventos.push({ tipo: "encarnado", equipa: "adversario" });
  return eventos;
}

// ----- Onze titular no campo (modo in depth) -----
// O campo tem todos os lugares possíveis, vazios com um "+". Escolhe-se um jogador na lista:
// os lugares ficam com a cor do nível dele nessa posição (cinzento onde não sabe jogar).
// Depois carrega-se no lugar onde ele vai jogar.

const MAX_ONZE = 11;

function emCampoIds() {
  return new Set([...ocupados.values()].map((j) => j.id_jogador));
}

function lugarDe(id_jogador) {
  for (const [lugar, j] of ocupados) if (j.id_jogador === id_jogador) return lugar;
  return null;
}

function camisolaOnze(j) {
  return el(
    "span",
    { class: "camisola", "--cor1": equipaAtual.cor_principal, "--cor2": equipaAtual.cor_secundaria, "--texto": corTexto(equipaAtual.cor_principal) },
    j.numero ?? "–"
  );
}

function clicarLugar(lugar) {
  const ocupante = ocupados.get(lugar.id);
  if (jogadorSel) {
    const origem = lugarDe(jogadorSel.id_jogador);
    if (origem === lugar.id) {
      jogadorSel = null;
    } else {
      if (!origem && !ocupante && ocupados.size >= MAX_ONZE) {
        dicaOnze.textContent = "Já há 11 jogadores no onze. Tira um ou escolhe um lugar ocupado para trocar.";
        return;
      }
      // Se o jogador já estava noutro lugar, troca com quem lá estava.
      if (origem) {
        ocupados.delete(origem);
        if (ocupante) ocupados.set(origem, ocupante);
      }
      ocupados.set(lugar.id, jogadorSel);
      jogadorSel = null;
    }
  } else if (ocupante) {
    jogadorSel = ocupante; // escolher quem está no campo para o mudar de lugar
  } else {
    dicaOnze.textContent = "Escolhe primeiro um jogador na lista.";
    return;
  }
  desenharOnze();
}

function desenharCampoEscolha() {
  const campo = el(
    "div",
    { class: `campo-grelha${jogadorSel ? " a-escolher" : ""}` },
    el("div", { class: "co-meio" }),
    el("div", { class: "co-circulo" }),
    el("div", { class: "co-area" }),
    el("div", { class: "co-pequena-area" }),
    el("div", { class: "co-baliza" })
  );
  for (const lugar of LUGARES_ONZE) {
    const j = ocupados.get(lugar.id);
    // Cor do lugar: nível do jogador escolhido nessa posição; sem escolha, nível de quem lá está.
    const ref = jogadorSel || j;
    const nivel = ref ? nivelNaPosicao(ref, lugar.pos) : null;
    const filhos = j
      ? [
          camisolaOnze(j),
          el(
            "span",
            { class: "caixa-lugar" },
            el("span", { class: `faixa-pos nivel-${nivelNaPosicao(j, lugar.pos)}` }, lugar.pos),
            el("span", { class: "nome-lugar" }, nomeMostrado(j))
          ),
        ]
      : [el("span", { class: "caixa-lugar" }, el("span", { class: "mais-lugar" }, "+"))];
    const b = el(
      "button",
      {
        type: "button",
        class: `lugar-grelha${j ? " ocupado" : ""}${jogadorSel && j === jogadorSel ? " escolhido" : ""}`,
        "data-nivel": jogadorSel ? String(nivel) : "",
        "--l": `${lugar.y}%`,
        "--t": `${lugar.top}%`,
        title: `${nomePosicao(lugar.pos)}${j ? ": " + nomeMostrado(j) : ""}${jogadorSel ? ` · ${nomeMostrado(jogadorSel)}: ${nivel ? NIVEIS[nivel] : "não joga aqui"}` : ""}`,
        "aria-label": `${nomePosicao(lugar.pos)}${j ? ", " + nomeMostrado(j) : ", vazio"}`,
      },
      ...filhos
    );
    b.addEventListener("click", () => clicarLugar(lugar));
    campo.append(b);
  }
  const legenda = legendaNiveis();
  legenda.append(el("span", { class: "item-legenda" }, el("span", { class: "ponto-legenda nivel-0" }), "Não joga"));
  campoEscolha.replaceChildren(campo, legenda);
}

function desenharOnze() {
  desenharCampoEscolha();
  contagemOnze.textContent = `${ocupados.size}/${MAX_ONZE} no onze`;

  if (jogadorSel) {
    const noCampo = lugarDe(jogadorSel.id_jogador);
    const filhos = [
      noCampo
        ? `${nomeMostrado(jogadorSel)}: carrega noutro lugar para o mudar (num lugar ocupado, trocam).`
        : `${nomeMostrado(jogadorSel)}: carrega no lugar do campo onde vai jogar.`,
    ];
    if (noCampo) {
      const tirar = el("button", { type: "button", class: "btn secundario pequeno" }, "Tirar do onze");
      tirar.addEventListener("click", () => {
        ocupados.delete(noCampo);
        jogadorSel = null;
        desenharOnze();
      });
      filhos.push(" ", tirar);
    }
    dicaOnze.replaceChildren(...filhos);
  } else {
    dicaOnze.textContent = "Escolhe um jogador e depois o lugar no campo. As cores mostram onde ele joga melhor.";
  }

  const usados = emCampoIds();
  listaEscolha.replaceChildren(
    ...plantel.map((j) => {
      const lugar = lugarDe(j.id_jogador);
      const b = el(
        "button",
        {
          type: "button",
          class: `chip-jogador${jogadorSel === j ? " escolhido" : ""}${usados.has(j.id_jogador) ? " no-onze" : ""}`,
          "aria-pressed": String(jogadorSel === j),
        },
        el("span", { class: "num-chip" }, j.numero ?? "–"),
        el("span", { class: "nome-chip" }, nomeMostrado(j)),
        lugar ? el("span", { class: "pos-chip" }, LUGARES_ONZE.find((l) => l.id === lugar).pos) : null
      );
      b.addEventListener("click", () => {
        jogadorSel = jogadorSel === j ? null : j;
        desenharOnze();
      });
      return el("li", {}, b);
    })
  );
  if (!plantel.length) listaEscolha.append(el("li", { class: "nota" }, "O plantel está vazio. Podes começar o jogo na mesma; os eventos ficam sem jogador."));
}

// Repete o onze do último jogo in depth: cada jogador vai para o lugar livre mais perto de onde jogou.
btnOnzeUltimo.addEventListener("click", () => {
  const porId = new Map(plantel.map((j) => [j.id_jogador, j]));
  ocupados = new Map();
  for (const t of ultimoOnze(equipaAtual.team_id)) {
    const j = porId.get(t.id_jogador);
    if (!j || ocupados.size >= MAX_ONZE) continue;
    const livres = LUGARES_ONZE.filter((l) => !ocupados.has(l.id));
    const dist = (l) =>
      (l.pos === t.posicao ? 0 : 1000) + (t.pos_x != null ? (l.x - t.pos_x) ** 2 + ((l.y - t.pos_y) * 0.65) ** 2 : Math.abs(l.y - 50));
    const melhor = livres.sort((a, b) => dist(a) - dist(b))[0];
    if (melhor) ocupados.set(melhor.id, j);
  }
  jogadorSel = null;
  desenharOnze();
});
document.getElementById("btn-onze-limpar").addEventListener("click", () => {
  ocupados = new Map();
  jogadorSel = null;
  desenharOnze();
});

function lerTitulares() {
  return [...ocupados].map(([id, j]) => {
    const l = LUGARES_ONZE.find((x) => x.id === id);
    return { id_jogador: j.id_jogador, posicao: l.pos, x: l.x, y: l.y };
  });
}

// ----- Suplentes -----

function naoTitulares() {
  const usados = emCampoIds();
  return plantel.filter((j) => !usados.has(j.id_jogador));
}

function desenharSuplentes() {
  const lista = naoTitulares();
  document.getElementById("sem-suplentes").hidden = lista.length > 0;
  listaSuplentes.replaceChildren(
    ...lista.map((j) => {
      const caixa = el("input", { type: "checkbox", value: String(j.id_jogador), checked: !suplentesDesmarcados.has(j.id_jogador) });
      caixa.addEventListener("change", () => {
        if (caixa.checked) suplentesDesmarcados.delete(j.id_jogador);
        else suplentesDesmarcados.add(j.id_jogador);
        linha.classList.toggle("escolhido", caixa.checked);
      });
      const linha = el(
        "li",
        { class: `linha-titular${caixa.checked ? " escolhido" : ""}` },
        el(
          "label",
          { class: "checkbox" },
          caixa,
          el("span", { class: "num-titular" }, j.numero ?? "–"),
          el("span", { class: "nome-titular" }, nomeMostrado(j))
        ),
        el("span", { class: "pos-suplente" }, j.posicoes.filter((p) => p.nivel === j.posicoes[0]?.nivel).map((p) => p.posicao).join(", "))
      );
      return linha;
    })
  );
}

listaSuplentes.addEventListener("change", (e) => e.stopPropagation());
document.getElementById("btn-suplentes-todos").addEventListener("click", () => {
  const lista = naoTitulares();
  const todos = lista.every((j) => !suplentesDesmarcados.has(j.id_jogador));
  for (const j of lista) {
    if (todos) suplentesDesmarcados.add(j.id_jogador);
    else suplentesDesmarcados.delete(j.id_jogador);
  }
  desenharSuplentes();
});

function lerSuplentes() {
  return naoTitulares().filter((j) => !suplentesDesmarcados.has(j.id_jogador)).map((j) => j.id_jogador);
}

// ----- Passos do modo in depth -----

function mostrarPasso(p) {
  passo = p;
  passoDados.hidden = p !== "dados";
  passoOnze.hidden = p !== "onze";
  passoSuplentes.hidden = p !== "suplentes";
  dialogo.classList.toggle("onze-largo", p === "onze");
  for (const li of passosJogo.children) {
    li.classList.toggle("atual", li.dataset.passo === p);
    li.classList.toggle("feito", ["dados", "onze", "suplentes"].indexOf(li.dataset.passo) < ["dados", "onze", "suplentes"].indexOf(p));
  }
  erroJogo.hidden = true;
  if (modo === "detalhado") btnGuardarJogo.textContent = p === "suplentes" ? "Começar jogo" : "Seguinte";
  if (p === "onze") desenharOnze();
  if (p === "suplentes") desenharSuplentes();
  form.scrollTop = 0;
  dialogo.scrollTop = 0;
}

// ----- Abrir, passos e pré-visualização -----

function atualizarFormulario() {
  const empate = inteiro(f.golosNossos) === inteiro(f.golosAdv);
  blocoPenaltis.hidden = !empate;
  camposPenaltis.hidden = !(empate && f.comPenaltis.checked);

  document.getElementById("rotulo-adv").textContent = f.adversario.value.trim() || "Adversário";

  const jogo = lerFormulario();
  if (!jogo.competicao) jogo.competicao = "Competição";
  if (!jogo.nome_adversario) jogo.nome_adversario = "Adversário";
  previewJogo.replaceChildren(linhaJogo(jogo, equipaAtual));
}

function escolherModo(m) {
  modo = m;
  dialogo.classList.remove("onze-largo");
  escolhaModo.hidden = !!m;
  corpoForm.hidden = !m;
  if (!m) {
    tituloJogo.textContent = "Registar jogo";
    return;
  }
  const simples = m === "simples";
  tituloJogo.textContent = simples ? "Jogo simples" : "Jogo ao vivo";
  parteSimples.hidden = !simples;
  parteDetalhada.hidden = simples;
  passosJogo.hidden = simples;
  btnGuardarJogo.textContent = simples ? "Guardar jogo" : "Seguinte";
  if (simples) desenharDetalhe();
  mostrarPasso("dados");
  f.adversario.focus();
}

function abrirFormularioJogo() {
  form.reset();
  erroJogo.hidden = true;
  infoGolos = [];
  infoExpulsoes = [];
  detalheNossos.replaceChildren();
  f.data.value = hojeISO();
  document.getElementById("rotulo-nossa").textContent = equipaAtual.nome_equipa;
  plantel = listarJogadores(equipaAtual.team_id);

  const competicoes = listarCompeticoes(equipaAtual.team_id);
  document
    .getElementById("lista-competicoes")
    .replaceChildren(...competicoes.map((c) => el("option", { value: c })));
  if (competicoes[0]) f.competicao.value = competicoes[0];

  adversariosConhecidos = listarAdversarios(equipaAtual.team_id);
  document
    .getElementById("lista-adversarios")
    .replaceChildren(...adversariosConhecidos.map((a) => el("option", { value: a.nome_adversario })));

  // A duração da parte do último jogo in depth é a sugestão (camadas jovens jogam partes mais curtas).
  const ultimoDetalhado = listarJogos(equipaAtual.team_id).find((j) => j.modo === "detalhado");
  f.duracao.value = ultimoDetalhado?.duracao_parte || 45;
  ocupados = new Map();
  jogadorSel = null;
  btnOnzeUltimo.hidden = ultimoOnze(equipaAtual.team_id).length === 0;
  suplentesDesmarcados = new Set();

  escolherModo(null);
  atualizarFormulario();
  dialogo.showModal();
}

escolhaModo.addEventListener("click", (e) => {
  const botao = e.target.closest(".opcao-modo");
  if (botao) escolherModo(botao.dataset.modo);
});
document.getElementById("btn-voltar-modo").addEventListener("click", () => {
  if (passo === "suplentes") mostrarPasso("onze");
  else if (passo === "onze") mostrarPasso("dados");
  else escolherModo(null);
});

// Ao escolher um adversário já conhecido, preenche as cores dele.
f.adversario.addEventListener("input", () => {
  const nome = f.adversario.value.trim().toLowerCase();
  const conhecido = adversariosConhecidos.find((a) => a.nome_adversario.toLowerCase() === nome);
  if (conhecido) {
    f.cor1.value = conhecido.cor_principal_adversario;
    f.cor2.value = conhecido.cor_secundaria_adversario;
  }
});

form.addEventListener("input", (e) => {
  if (e.target === f.golosNossos || e.target === f.expNossos) desenharDetalhe();
  atualizarFormulario();
});
form.addEventListener("change", (e) => {
  if (detalheNossos.contains(e.target)) atualizarAssistencias();
  atualizarFormulario();
});

document.getElementById("btn-novo-jogo").addEventListener("click", abrirFormularioJogo);
document.getElementById("btn-cancelar-jogo").addEventListener("click", () => dialogo.close());
document.getElementById("btn-cancelar-modo").addEventListener("click", () => dialogo.close());

function mostrarErro(msg, campo) {
  erroJogo.textContent = msg;
  erroJogo.hidden = false;
  campo?.focus();
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!modo) return;
  document.getElementById("rotulo-adv").textContent = f.adversario.value.trim() || "Adversário";

  const jogo = lerFormulario();
  if (!jogo.competicao) return mostrarErro("Escreve a competição.", f.competicao);
  if (!jogo.nome_adversario) return mostrarErro("Escreve o nome do adversário.", f.adversario);

  if (modo === "simples") {
    if (jogo.penaltis_nossos != null && jogo.penaltis_nossos === jogo.penaltis_adversario) {
      return mostrarErro("Nos penáltis tem de haver um vencedor.", f.penNossos);
    }
    let eventos;
    try {
      eventos = eventosSimples(jogo);
    } catch (err) {
      return mostrarErro(err.message);
    }
    erroJogo.hidden = true;
    btnGuardarJogo.disabled = true;
    try {
      await criarJogo(jogo, eventos);
      dialogo.close();
      desenharJogos();
    } catch (err) {
      console.error(err);
      mostrarErro("Não foi possível guardar o jogo.");
    } finally {
      btnGuardarJogo.disabled = false;
    }
    return;
  }

  // In depth: dados → onze titular → suplentes → começar.
  if (passo === "dados") return mostrarPasso("onze");
  if (passo === "onze") return mostrarPasso("suplentes");

  // O resultado começa 0-0 e vai sendo calculado a partir dos eventos.
  erroJogo.hidden = true;
  btnGuardarJogo.disabled = true;
  try {
    const id = await criarJogoDetalhado(
      { ...jogo, penaltis_nossos: null, penaltis_adversario: null },
      lerTitulares(),
      lerSuplentes()
    );
    dialogo.close();
    location.hash = `#/jogo/${id}`;
  } catch (err) {
    console.error(err);
    mostrarErro("Não foi possível começar o jogo.");
  } finally {
    btnGuardarJogo.disabled = false;
  }
});
