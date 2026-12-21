// Página de uma equipa: cabeçalho nas cores da equipa, forma recente e últimos jogos.
import {
  obterEquipa,
  obterImagem,
  listarJogos,
  resumoJogos,
  criarJogo,
  listarCompeticoes,
  listarAdversarios,
} from "./db.js";
import { el, elementoLogo, corTexto, formatarData, hojeISO, UrlsImagens } from "./util.js";
import { mostrarPlantel } from "./vista-plantel.js";
import { mostrarTatica } from "./vista-tatica.js";

const urls = new UrlsImagens();
let equipaAtual = null;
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

export function linhaJogo(jogo, equipa) {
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

  return el(
    "li",
    { class: "jogo" },
    bola(jogo),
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
        el("span", { class: "competicao" }, jogo.competicao)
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
  listaJogos.replaceChildren(...jogos.map((j) => linhaJogo(j, equipa)));
  estadoJogos.hidden = jogos.length > 0;
  estadoJogos.innerHTML = "Ainda não há jogos registados.<br>Carrega no <strong>+</strong> para registar o primeiro.";

  // Forma: últimos 5 jogos, do mais antigo (esquerda) para o mais recente (direita).
  const ultimos = jogos.slice(0, 5).reverse();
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

export function sairEquipa() {
  equipaAtual = null;
  document.body.classList.remove("sem-scroll");
}

// ---------- Formulário de novo jogo ----------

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
};
const blocoPenaltis = document.getElementById("bloco-penaltis");
const camposPenaltis = document.getElementById("campos-penaltis");
const erroJogo = document.getElementById("erro-jogo");
const previewJogo = document.getElementById("preview-jogo");
const btnGuardarJogo = document.getElementById("btn-guardar-jogo");
let adversariosConhecidos = [];

function inteiro(input) {
  const n = parseInt(input.value, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function lerFormulario() {
  const golosNossos = inteiro(f.golosNossos);
  const golosAdv = inteiro(f.golosAdv);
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
    expulsos_nossos: inteiro(f.expNossos),
    expulsos_adversario: inteiro(f.expAdv),
    penaltis_nossos: pen ? inteiro(f.penNossos) : null,
    penaltis_adversario: pen ? inteiro(f.penAdv) : null,
  };
}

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

function abrirFormularioJogo() {
  form.reset();
  erroJogo.hidden = true;
  f.data.value = hojeISO();
  document.getElementById("rotulo-nossa").textContent = equipaAtual.nome_equipa;

  const competicoes = listarCompeticoes(equipaAtual.team_id);
  document
    .getElementById("lista-competicoes")
    .replaceChildren(...competicoes.map((c) => el("option", { value: c })));
  if (competicoes[0]) f.competicao.value = competicoes[0];

  adversariosConhecidos = listarAdversarios(equipaAtual.team_id);
  document
    .getElementById("lista-adversarios")
    .replaceChildren(...adversariosConhecidos.map((a) => el("option", { value: a.nome_adversario })));

  atualizarFormulario();
  dialogo.showModal();
  f.adversario.focus();
}

// Ao escolher um adversário já conhecido, preenche as cores dele.
f.adversario.addEventListener("input", () => {
  const nome = f.adversario.value.trim().toLowerCase();
  const conhecido = adversariosConhecidos.find((a) => a.nome_adversario.toLowerCase() === nome);
  if (conhecido) {
    f.cor1.value = conhecido.cor_principal_adversario;
    f.cor2.value = conhecido.cor_secundaria_adversario;
  }
});

form.addEventListener("input", atualizarFormulario);
form.addEventListener("change", atualizarFormulario);

document.getElementById("btn-novo-jogo").addEventListener("click", abrirFormularioJogo);
document.getElementById("btn-cancelar-jogo").addEventListener("click", () => dialogo.close());

function mostrarErro(msg, campo) {
  erroJogo.textContent = msg;
  erroJogo.hidden = false;
  campo?.focus();
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  document.getElementById("rotulo-adv").textContent = f.adversario.value.trim() || "Adversário";

  const jogo = lerFormulario();
  if (!jogo.competicao) return mostrarErro("Escreve a competição.", f.competicao);
  if (!jogo.nome_adversario) return mostrarErro("Escreve o nome do adversário.", f.adversario);
  if (jogo.penaltis_nossos != null && jogo.penaltis_nossos === jogo.penaltis_adversario) {
    return mostrarErro("Nos penáltis tem de haver um vencedor.", f.penNossos);
  }
  erroJogo.hidden = true;
  btnGuardarJogo.disabled = true;
  try {
    await criarJogo(jogo);
    dialogo.close();
    desenharJogos();
  } catch (err) {
    console.error(err);
    mostrarErro("Não foi possível guardar o jogo.");
  } finally {
    btnGuardarJogo.disabled = false;
  }
});
