// Página de uma equipa: cabeçalho nas cores da equipa, forma recente e últimos jogos.
import {
  obterEquipa,
  obterImagem,
  listarJogos,
  apagarEquipa,
  resumoJogos,
  criarJogo,
  criarJogoDetalhado,
  listarJogadores,
  ultimoOnze,
  listarTatica,
  listarTaticasPerfil,
  listarCompeticoes,
  listarAdversarios,
} from "./db.js";
import { el, elementoLogo, corTexto, formatarData, hojeISO, UrlsImagens } from "./util.js";
import { mostrarPlantel } from "./vista-plantel.js";
import { mostrarTatica } from "./vista-tatica.js";
import { mostrarPlano } from "./vista-plano.js";
import { mostrarEstatisticas } from "./vista-estatisticas.js";
import { mostrarVideo, sairVideo } from "./vista-video.js";
import { plataforma } from "./armazenamento.js";
import { editarEquipa } from "./vista-equipas.js";
import { nomeMostrado } from "./vista-plantel.js";
import { criarEscolhaOnze } from "./escolha-onze.js";
import { nivelNaPosicao } from "./campo-onze.js";
import { nomeTatica, aplicarModelo } from "./taticas.js";
import { lugar as lugarNum, lugarParaPosicao } from "./lugares.js";
import { lerMinuto } from "./eventos.js";
import { t } from "./i18n.js";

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
  let titulo = t(NOMES_RESULTADO[r]);
  if (jogo.penaltis_nossos != null) {
    titulo += t(ganhouPenaltis(jogo) === "nos" ? " (ganhou nos penáltis)" : " (perdeu nos penáltis)");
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
  const LOCAIS = { casa: ["C@local", "Casa"], fora: ["F@local", "Fora"], neutro: ["N@local", "Campo neutro"] };
  const [letra, local] = LOCAIS[jogo.local].map((x) => t(x));

  const li = el(
    "li",
    { class: `jogo${clicavel ? " clicavel" : ""}${jogo.estado === "em_curso" ? " em-curso" : ""}` },
    jogo.estado === "em_curso" ? el("span", { class: "bola vivo", title: String(typeof jogo.relogio === "string" ? jogo.relogio : JSON.stringify(jogo.relogio)).includes('"manual":true') ? "Registo por terminar" : "Jogo a decorrer" }) : bola(jogo),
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
const sepPlano = document.getElementById("sep-plano");
const secaoPlano = document.getElementById("secao-plano");
const sepEstatisticas = document.getElementById("sep-estatisticas");
const secaoEstatisticas = document.getElementById("secao-estatisticas");
const sepVideo = document.getElementById("sep-video");
const perfilApp = document.querySelector(".perfil-app");
const topoInicio = document.querySelector("#vista-equipas .topo");
const secaoVideo = document.getElementById("secao-video");
// A análise de vídeo é só no PC: na app de Android o separador nem aparece.
sepVideo.hidden = plataforma === "android";
const btnNovoJogo = document.getElementById("btn-novo-jogo");
const btnNovoJogador = document.getElementById("btn-novo-jogador");

// separador: "jogos", "plantel", "tatica" (a tática da equipa), "quadro" (o Tactics board), "estatisticas"
// ou "video" (a análise de vídeo; com id_jogo, o leitor desse jogo)
export async function mostrarEquipa(team_id, separador = "jogos", id_jogo = null) {
  if (separador === "video" && plataforma === "android") separador = "jogos";
  const equipa = obterEquipa(team_id);
  if (!equipa) {
    location.hash = "#/";
    return;
  }
  equipaAtual = equipa;
  separadorAtual = separador;
  // O círculo da conta (com o menu) acompanha: fica à direita do cabeçalho da equipa.
  if (perfilApp.parentElement !== cabecalho) cabecalho.append(perfilApp);
  requestAnimationFrame(centrarSeparadores);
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
  sepPlano.href = `#/equipa/${equipa.team_id}/tatica`;
  sepTatica.href = `#/equipa/${equipa.team_id}/quadro`;
  sepEstatisticas.href = `#/equipa/${equipa.team_id}/estatisticas`;
  sepVideo.href = `#/equipa/${equipa.team_id}/video`;
  const secoes = {
    jogos: [sepJogos, secaoJogos, btnNovoJogo],
    plantel: [sepPlantel, secaoPlantel, btnNovoJogador],
    tatica: [sepPlano, secaoPlano, null],
    quadro: [sepTatica, secaoTatica, null],
    estatisticas: [sepEstatisticas, secaoEstatisticas, null],
    video: [sepVideo, secaoVideo, null],
  };
  for (const [nome, [sep, secao, fab]] of Object.entries(secoes)) {
    const ativo = nome === separador;
    sep.classList.toggle("ativo", ativo);
    sep.toggleAttribute("aria-current", ativo);
    secao.hidden = !ativo;
    if (fab) fab.hidden = !ativo;
  }
  // No telemóvel os separadores deslizam: o ativo fica sempre à vista.
  const ativoSep = secoes[separador]?.[0];
  const barra = ativoSep?.parentElement;
  if (barra && barra.scrollWidth > barra.clientWidth)
    barra.scrollLeft = ativoSep.offsetLeft - (barra.clientWidth - ativoSep.offsetWidth) / 2;

  // No Tactics board a página não faz scroll: o quadro ocupa o espaço que sobra.
  // No leitor de vídeo também: o vídeo e a cronologia ocupam a janela.
  document.body.classList.toggle("sem-scroll", separador === "quadro" || separador === "tatica" || (separador === "video" && id_jogo != null && plataforma === "windows"));
  if (separador !== "video") sairVideo();

  if (separador === "plantel") await mostrarPlantel(equipa);
  else if (separador === "tatica") await mostrarPlano(equipa);
  else if (separador === "quadro") await mostrarTatica(equipa);
  else if (separador === "estatisticas") mostrarEstatisticas(equipa, { bola, linhaJogo });
  else if (separador === "video") await mostrarVideo(equipa, { linhaJogo }, id_jogo);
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
    ["J@sigla", r.jogos, "Jogos"],
    ["V@sigla", r.vitorias, "Vitórias"],
    ["E@sigla", r.empates, "Empates"],
    ["D@sigla", r.derrotas, "Derrotas"],
    ["GM@sigla", r.marcados, "Golos marcados"],
    ["GS@sigla", r.sofridos, "Golos sofridos"],
    ["DG@sigla", dg > 0 ? `+${dg}` : `${dg}`, "Diferença de golos"],
  ].map(([s, v, ti]) => [t(s), v, t(ti)]);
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

document.getElementById("btn-apagar-equipa").addEventListener("click", async () => {
  const equipa = equipaAtual;
  if (!equipa) return;
  const jogos = listarJogos(equipa.team_id).length;
  const jogadores = listarJogadores(equipa.team_id).length;
  const aviso = t(
    'Apagar a equipa "{x}"?\n\nTambém são apagados os {n} jogadores, os {n2} jogos, a tática e o quadro tático desta equipa. Isto não se pode desfazer (a não ser que tenhas uma cópia guardada).',
    { x: equipa.nome_equipa, n: jogadores, n2: jogos }
  );
  if (!confirm(aviso)) return;
  await apagarEquipa(equipa.team_id);
  location.hash = "#/";
});

// Separadores no centro exato da janela, se couberem entre o nome da equipa e o círculo da conta
// (com nomes compridos ou janelas estreitas ficam no espaço que sobra, ou numa linha por baixo).
function centrarSeparadores() {
  const nav = cabecalho.querySelector(".separadores");
  cabecalho.classList.remove("separadores-ao-centro");
  const n = nav.getBoundingClientRect();
  const id = cabecalho.querySelector(".identidade").getBoundingClientRect();
  const pf = perfilApp.getBoundingClientRect();
  const linhaDeCima = Math.abs(n.bottom - id.bottom) < id.height; // na mesma linha que o nome
  const meio = cabecalho.getBoundingClientRect().width / 2;
  const cabe = meio - n.width / 2 > id.right + 16 && meio + n.width / 2 < pf.left - 16;
  cabecalho.classList.toggle("separadores-ao-centro", linhaDeCima && cabe);
}
new ResizeObserver(() => equipaAtual && centrarSeparadores()).observe(cabecalho);

export function sairEquipa() {
  equipaAtual = null;
  document.body.classList.remove("sem-scroll");
  if (perfilApp.parentElement !== topoInicio) topoInicio.append(perfilApp);
  sairVideo();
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
const btnOnzeTatica = document.getElementById("btn-onze-tatica");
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
let modo = null; // "simples", "manual" (in depth, depois do jogo) ou "detalhado" (ao vivo)
let passo = "dados"; // in depth: "dados", "onze" ou "suplentes"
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
        el("span", { class: "icone-linha", title: `Golo ${i + 1}` }, el("img", { src: "icons/eventos/golo.png", alt: "" })),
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

const escolhaOnze = criarEscolhaOnze({
  campo: campoEscolha,
  lista: listaEscolha,
  dica: dicaOnze,
  contagem: contagemOnze,
  plantel: () => plantel,
  equipa: () => equipaAtual,
  max: MAX_ONZE,
  textos: { vazio: "O plantel está vazio. Podes começar o jogo na mesma; os eventos ficam sem jogador." },
  aoMudar: () => acertarSemBola(),
});

// Sem bola: os mesmos jogadores do onze, noutros lugares (ou nos mesmos).
const escolhaSem = criarEscolhaOnze({
  campo: document.getElementById("campo-escolha-sem"),
  lista: document.getElementById("lista-escolha-sem"),
  dica: document.getElementById("dica-onze-sem"),
  plantel: () => [...escolhaOnze.ocupados().entries()].sort((a, b) => a[0] - b[0]).map(([, j]) => j),
  equipa: () => equipaAtual,
  max: MAX_ONZE,
  podeTirar: false,
  textos: {
    nenhum: "Sem bola: escolhe um jogador do onze e depois o lugar onde fica quando não temos a bola.",
    vazio: "Põe primeiro jogadores no onze (separador Com bola).",
  },
  aoMudar: () => desenharNomeOnze(),
});

// Da tática de onde veio o onze: lugar com bola -> lugar sem bola, e lugar com bola -> função.
let transicoes = new Map();
let funcaoDoLugar = new Map();

// Mantém o "sem bola" com os mesmos jogadores do onze: quem saiu, sai; quem entrou fica no lugar
// sem bola que a tática dá ao lugar dele (ou no mesmo lugar, se estiver livre).
function acertarSemBola() {
  const com = escolhaOnze.ocupados();
  const ids = new Set([...com.values()].map((j) => j.id_jogador));
  const sem = new Map([...escolhaSem.ocupados()].filter(([, j]) => ids.has(j.id_jogador)));
  const jaTem = new Set([...sem.values()].map((j) => j.id_jogador));
  for (const [n, j] of [...com].sort((a, b) => a[0] - b[0])) {
    if (jaTem.has(j.id_jogador)) continue;
    let alvo = transicoes.get(n) ?? n;
    if (sem.has(alvo)) alvo = sem.has(n) ? lugarParaPosicao(lugarNum(n).pos, new Set(sem.keys()))?.num : n;
    if (alvo) sem.set(alvo, j);
  }
  escolhaSem.definir(sem);
  desenharNomeOnze();
}

function desenharNomeOnze() {
  const t = lerTitulares().map((x) => ({ com: x.lugar, sem: x.lugar_sem_bola }));
  document.getElementById("nome-tatica-onze").textContent = t.length ? nomeTatica(t, listarTaticasPerfil()) : "";
}

function mostrarFaseOnze(fase) {
  for (const b of document.querySelectorAll("[data-fase-onze]")) {
    const ativa = b.dataset.faseOnze === fase;
    b.classList.toggle("ativa", ativa);
    b.setAttribute("aria-selected", String(ativa));
  }
  document.getElementById("grelha-onze-com").hidden = fase !== "com";
  document.getElementById("grelha-onze-sem").hidden = fase !== "sem";
  (fase === "com" ? escolhaOnze : escolhaSem).desenhar();
}
for (const b of document.querySelectorAll("[data-fase-onze]")) b.addEventListener("click", () => mostrarFaseOnze(b.dataset.faseOnze));

// Usar uma tática guardada (sem jogadores): quem está no onze vai para os lugares dela.
const selTaticaOnze = document.getElementById("sel-tatica-onze");
function encherSelTaticas() {
  const guardadas = listarTaticasPerfil();
  selTaticaOnze.hidden = !guardadas.length;
  selTaticaOnze.replaceChildren(
    el("option", { value: "" }, "Tática guardada…"),
    ...guardadas.map((t) => el("option", { value: String(t.id_tatica) }, t.nome))
  );
}
selTaticaOnze.addEventListener("change", () => {
  const t = listarTaticasPerfil().find((x) => String(x.id_tatica) === selTaticaOnze.value);
  selTaticaOnze.value = "";
  if (!t) return;
  const atuais = [...escolhaOnze.ocupados()].map(([n, j]) => ({ id_jogador: j.id_jogador, com: n }));
  const linhas = aplicarModelo(t.linhas, atuais, plantel, nivelNaPosicao);
  encherOnze(linhas.map((l) => ({ id_jogador: l.id_jogador, lugar: l.com, lugar_sem_bola: l.sem, funcao: l.funcao, posicao: lugarNum(l.com)?.pos })));
});

function emCampoIds() {
  return new Set([...escolhaOnze.ocupados().values()].map((j) => j.id_jogador));
}

// Põe jogadores nos lugares guardados (ou, se o lugar já estiver ocupado, no mais adequado para a posição).
//   lista: [{ id_jogador, lugar, posicao, lugar_sem_bola, funcao }]
function encherOnze(lista) {
  transicoes = new Map(lista.filter((t) => t.lugar != null).map((t) => [t.lugar, t.lugar_sem_bola ?? t.lugar]));
  funcaoDoLugar = new Map(lista.filter((t) => t.lugar != null && t.funcao).map((t) => [t.lugar, t.funcao]));
  escolhaSem.definir(new Map());
  const porId = new Map(plantel.map((j) => [j.id_jogador, j]));
  const novos = new Map();
  for (const t of lista) {
    const j = porId.get(t.id_jogador);
    if (!j || novos.size >= MAX_ONZE) continue;
    let num = t.lugar && !novos.has(t.lugar) ? t.lugar : null;
    if (!num) num = lugarParaPosicao(t.posicao || "MC", new Set(novos.keys()))?.num;
    if (num) novos.set(num, j);
  }
  escolhaOnze.definir(novos);
  acertarSemBola();
}

// Repete o onze do último jogo in depth.
btnOnzeUltimo.addEventListener("click", () => encherOnze(ultimoOnze(equipaAtual.team_id)));
// Usa a tática da equipa (com bola, sem bola e funções).
const daTaticaDaEquipa = () =>
  listarTatica(equipaAtual.team_id).map((t) => ({
    id_jogador: t.id_jogador, lugar: t.lugar_com_bola, lugar_sem_bola: t.lugar_sem_bola, funcao: t.funcao, posicao: lugarNum(t.lugar_com_bola)?.pos,
  }));
btnOnzeTatica.addEventListener("click", () => encherOnze(daTaticaDaEquipa()));
document.getElementById("btn-onze-limpar").addEventListener("click", () => {
  transicoes = new Map();
  funcaoDoLugar = new Map();
  escolhaOnze.limpar();
});

function lerTitulares() {
  const semDe = new Map([...escolhaSem.ocupados()].map(([n, j]) => [j.id_jogador, n]));
  return [...escolhaOnze.ocupados()].map(([num, j]) => ({
    id_jogador: j.id_jogador, posicao: lugarNum(num).pos, lugar: num,
    lugar_sem_bola: semDe.get(j.id_jogador) ?? num, funcao: funcaoDoLugar.get(num) || null,
  }));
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
  if (modo !== "simples") btnGuardarJogo.textContent = p === "suplentes" ? (modo === "manual" ? "Registar eventos" : "Começar jogo") : "Seguinte";
  if (p === "onze") mostrarFaseOnze("com");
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
  dialogo.classList.toggle("modo-simples", m === "simples");
  escolhaModo.hidden = !!m;
  corpoForm.hidden = !m;
  if (!m) {
    tituloJogo.textContent = "Registar jogo";
    return;
  }
  const simples = m === "simples";
  tituloJogo.textContent = simples ? "Jogo simples" : m === "manual" ? "Jogo in depth" : "Jogo ao vivo";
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
  // O onze começa com a tática da equipa (a última que se mexeu, num jogo ou na página Tática).
  transicoes = new Map();
  funcaoDoLugar = new Map();
  escolhaSem.definir(new Map());
  escolhaOnze.definir(new Map());
  if (listarTatica(equipaAtual.team_id).length) encherOnze(daTaticaDaEquipa());
  encherSelTaticas();
  mostrarFaseOnze("com");
  btnOnzeUltimo.hidden = ultimoOnze(equipaAtual.team_id).length === 0;
  btnOnzeTatica.hidden = listarTatica(equipaAtual.team_id).length === 0;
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
      lerSuplentes(),
      { manual: modo === "manual" }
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
