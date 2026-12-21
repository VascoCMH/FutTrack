// Separador "Plantel": lista de jogadores, ficha de cada jogador e formulário de novo jogador.
import { listarJogadores, obterJogador, criarJogador, atualizarJogador, apagarJogador, obterImagem, listarEventosEquipa } from "./db.js";
import { estatisticasJogadores, estatisticasVazias } from "./estatisticas.js";
import { el, corTexto, iniciais, UrlsImagens } from "./util.js";
import { campoPosicoes, legendaNiveis, resumoPosicoes, nomePosicao, NIVEIS, ORDEM } from "./posicoes.js";
import { ligarZonaImagem } from "./zona-imagem.js";

const urls = new UrlsImagens();
let equipa = null;
let estatisticas = new Map(); // id_jogador -> estatísticas

const lista = document.getElementById("lista-plantel");
const estado = document.getElementById("estado-plantel");
const contagem = document.getElementById("contagem-plantel");
const cabecalhoLista = document.getElementById("cabecalho-plantel");
const destaques = document.getElementById("destaques-plantel");

// Ordenação da lista: carregar no topo de uma coluna ordena por ela; carregar outra vez inverte.
// desc: true se a primeira ordem da coluna é do maior para o menor.
const COLUNAS = [
  { id: "numero", rotulo: "Nº", titulo: "Número" },
  { id: "foto", rotulo: "" },
  { id: "nome", rotulo: "Jogador", titulo: "Nome" },
  { id: "posicao", rotulo: "Posições", titulo: "Posição", classe: "cab-posicoes" },
  { id: "jogos", rotulo: "J", titulo: "Jogos como titular (como suplente)", desc: true, estat: "ep-jogos" },
  { id: "golos", rotulo: "G", titulo: "Golos", desc: true, estat: "ep-num" },
  { id: "assistencias", rotulo: "A", titulo: "Assistências", desc: true, estat: "ep-num" },
  { id: "amarelos", cartao: "amarelo", titulo: "Cartões amarelos", desc: true, estat: "ep-num" },
  { id: "vermelhos", cartao: "encarnado", titulo: "Cartões vermelhos", desc: true, estat: "ep-num" },
];
let ordem = { coluna: "numero", inverso: false };
let linhasJogadores = []; // [{ jogador, est, li }]

function melhorPosicao(j) {
  if (!j.posicoes.length) return 99;
  const melhor = Math.max(...j.posicoes.map((p) => p.nivel));
  return Math.min(...j.posicoes.filter((p) => p.nivel === melhor).map((p) => ORDEM.indexOf(p.posicao)));
}

const porNome = (a, b) => nomeMostrado(a.jogador).localeCompare(nomeMostrado(b.jogador), "pt");
const porNumero = (a, b) => (a.jogador.numero ?? 999) - (b.jogador.numero ?? 999) || porNome(a, b);

function comparar(coluna) {
  switch (coluna) {
    case "nome": return porNome;
    case "posicao": return (a, b) => melhorPosicao(a.jogador) - melhorPosicao(b.jogador) || porNumero(a, b);
    case "jogos":
      return (a, b) => b.est.titular + b.est.suplente - (a.est.titular + a.est.suplente) || b.est.titular - a.est.titular || porNumero(a, b);
    case "golos": case "assistencias": case "amarelos": case "vermelhos":
      return (a, b) => b.est[coluna] - a.est[coluna] || porNumero(a, b);
    default: return porNumero;
  }
}

function ordenar() {
  const ordenadas = [...linhasJogadores].sort(comparar(ordem.coluna));
  if (ordem.inverso) ordenadas.reverse();
  lista.replaceChildren(...ordenadas.map((l) => l.li));
  desenharCabecalho();
}

function desenharCabecalho() {
  const botao = (c) => {
    if (!c.titulo) return el("span", {});
    const ativa = ordem.coluna === c.id;
    const b = el(
      "button",
      {
        type: "button",
        class: `cab-ordenar${ativa ? " ativa" : ""}${c.classe ? ` ${c.classe}` : ""}${c.estat ? ` ${c.estat}` : ""}`,
        title: `Ordenar por: ${c.titulo}`,
        "aria-label": `Ordenar por ${c.titulo}`,
        "aria-sort": ativa ? ((!!c.desc) !== ordem.inverso ? "descending" : "ascending") : "none",
      },
      c.cartao ? el("span", { class: `cartao-mini ${c.cartao}` }) : c.rotulo,
      ativa ? el("span", { class: "seta-ordem", "aria-hidden": "true" }, (!!c.desc) !== ordem.inverso ? "▼" : "▲") : null
    );
    b.addEventListener("click", () => {
      ordem = ordem.coluna === c.id ? { coluna: c.id, inverso: !ordem.inverso } : { coluna: c.id, inverso: false };
      ordenar();
    });
    return b;
  };
  const base = COLUNAS.filter((c) => !c.estat).map(botao);
  const estat = el("span", { class: "estat-plantel" }, ...COLUNAS.filter((c) => c.estat).map(botao));
  cabecalhoLista.replaceChildren(...base, estat);
}

// ---------- Destaques (ao lado da lista, só no computador) ----------

const DESTAQUES = [
  { titulo: "Melhor marcador", valor: (e) => e.golos, unidade: ["golo", "golos"] },
  { titulo: "Mais assistências", valor: (e) => e.assistencias, unidade: ["assistência", "assistências"] },
  { titulo: "Mais jogos", valor: (e) => e.titular + e.suplente, unidade: ["jogo", "jogos"], sub: (e) => `${e.titular} como titular` },
  { titulo: "Mais minutos", valor: (e) => e.minutos, unidade: ["minuto", "minutos"] },
  { titulo: "Mais cartões", valor: (e) => e.amarelos + e.vermelhos, unidade: ["cartão", "cartões"], sub: (e) => `${e.amarelos} ${e.amarelos === 1 ? "amarelo" : "amarelos"} · ${e.vermelhos} ${e.vermelhos === 1 ? "vermelho" : "vermelhos"}` },
];

function desenharDestaques(urlsFotos) {
  const cartoes = DESTAQUES.map((d) => {
    const ranking = linhasJogadores
      .map((l) => ({ ...l, v: d.valor(l.est) }))
      .filter((l) => l.v > 0)
      .sort((a, b) => b.v - a.v || porNumero(a, b));
    const cab = el("h3", { class: "titulo-destaque" }, d.titulo);
    if (!ranking.length) return el("section", { class: "destaque vazio" }, cab, el("p", { class: "sem-destaque" }, "Ainda sem dados"));
    const [p, ...resto] = ranking;
    const empatados = resto.filter((l) => l.v === p.v).length;
    const principal = el(
      "button",
      { type: "button", class: "destaque-principal", "aria-label": `Ver ficha de ${nomeMostrado(p.jogador)}` },
      fotoJogador(p.jogador, urlsFotos.get(p.jogador.id_jogador), "foto-destaque"),
      el(
        "span",
        { class: "info-destaque" },
        el("span", { class: "nome-destaque" }, nomeMostrado(p.jogador)),
        el("span", { class: "valor-destaque" }, `${p.v}`, el("small", {}, ` ${p.v === 1 ? d.unidade[0] : d.unidade[1]}`)),
        d.sub ? el("span", { class: "sub-destaque" }, d.sub(p.est)) : null,
        empatados ? el("span", { class: "sub-destaque" }, `empatado com mais ${empatados}`) : null
      )
    );
    principal.addEventListener("click", () => abrirFicha(p.jogador.id_jogador));
    const seguintes = resto.slice(0, 2).map((l, i) => {
      const b = el(
        "button",
        { type: "button", class: "seguinte-destaque" },
        el("span", { class: "lugar-destaque" }, `${i + 2}.`),
        el("span", { class: "nome-seguinte" }, nomeMostrado(l.jogador)),
        el("span", { class: "valor-seguinte" }, `${l.v}`)
      );
      b.addEventListener("click", () => abrirFicha(l.jogador.id_jogador));
      return b;
    });
    return el("section", { class: "destaque" }, cab, principal, seguintes.length ? el("div", { class: "seguintes-destaque" }, ...seguintes) : null);
  });
  destaques.replaceChildren(...cartoes);
}

// O nome mostrado é a alcunha; se não houver alcunha, é o nome.
export function nomeMostrado(j) {
  return j.alcunha || j.nome_jogador;
}

function camisola(numero) {
  return el(
    "span",
    {
      class: "camisola",
      "--cor1": equipa.cor_principal,
      "--cor2": equipa.cor_secundaria,
      "--texto": corTexto(equipa.cor_principal),
    },
    numero ?? "–"
  );
}

function fotoJogador(j, url, classe = "foto-jogador") {
  if (url) return el("span", { class: classe }, el("img", { src: url, alt: `Foto de ${nomeMostrado(j)}` }));
  return el("span", { class: `${classe} sem-foto` }, iniciais(nomeMostrado(j)) || "?");
}

// ---------- Lista ----------

export async function mostrarPlantel(eq) {
  equipa = eq;
  urls.libertar();
  const jogadores = listarJogadores(equipa.team_id);
  estatisticas = estatisticasJogadores(listarEventosEquipa(equipa.team_id));
  const urlsFotos = new Map();
  linhasJogadores = await Promise.all(
    jogadores.map(async (j) => {
      const url = urls.criar(await obterImagem(j.nome_foto));
      urlsFotos.set(j.id_jogador, url);
      const est = estatisticas.get(j.id_jogador) || estatisticasVazias();
      const botao = el(
        "button",
        { class: "linha-jogador", type: "button", "aria-label": `Ver ficha de ${nomeMostrado(j)}` },
        camisola(j.numero),
        fotoJogador(j, url),
        el(
          "span",
          { class: "nomes-jogador" },
          el("span", { class: "nome-principal" }, nomeMostrado(j)),
          j.alcunha ? el("span", { class: "nome-completo" }, j.nome_jogador) : null,
          el("span", { class: "pos-telemovel" }, resumoPosicoes(j.posicoes))
        ),
        el("span", { class: "posicoes-resumo" }, resumoPosicoes(j.posicoes)),
        colunasEstatisticas(est)
      );
      botao.addEventListener("click", () => abrirFicha(j.id_jogador));
      return { jogador: j, est, li: el("li", {}, botao) };
    })
  );
  ordenar();
  desenharDestaques(urlsFotos);
  contagem.textContent = jogadores.length ? `${jogadores.length} ${jogadores.length === 1 ? "jogador" : "jogadores"}` : "";
  estado.hidden = jogadores.length > 0;
  estado.innerHTML = "Ainda não há jogadores no plantel.<br>Carrega no <strong>+</strong> para adicionar o primeiro.";
}

// Colunas da lista: jogos como titular (como suplente), golos, assistências, amarelos e vermelhos.
function colunasEstatisticas(e) {
  const zero = (n) => (n ? "" : " zero");
  return el(
    "span",
    { class: "estat-plantel" },
    el(
      "span",
      { class: `ep-jogos${zero(e.titular + e.suplente)}`, title: `${e.titular} como titular, ${e.suplente} como suplente` },
      `${e.titular}`,
      el("small", {}, ` (${e.suplente})`)
    ),
    el("span", { class: `ep-num${zero(e.golos)}`, title: "Golos" }, `${e.golos}`),
    el("span", { class: `ep-num${zero(e.assistencias)}`, title: "Assistências" }, `${e.assistencias}`),
    el("span", { class: `ep-num${zero(e.amarelos)}`, title: "Cartões amarelos" }, `${e.amarelos}`),
    el("span", { class: `ep-num${zero(e.vermelhos)}`, title: "Cartões vermelhos" }, `${e.vermelhos}`)
  );
}

// ---------- Ficha do jogador ----------

function umaCasa(n) {
  return Number.isInteger(n) ? `${n}` : n.toFixed(1).replace(".", ",");
}

// Estatísticas detalhadas da ficha.
function blocoEstatisticas(e) {
  const tiles = [
    ["Jogos", e.jogos, `${e.titular} titular · ${e.suplente} suplente`],
    ["Minutos", e.minutos, e.jogosComMinutos ? `${Math.round(e.minutos / e.jogosComMinutos)} por jogo` : "—"],
    ["Golos", e.golos, e.jogos ? `${umaCasa(e.golos / e.jogos)} por jogo` : "—"],
    ["Assistências", e.assistencias, `${e.golos + e.assistencias} golos + assist.`],
  ];
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const grupos = [
    [
      "Jogos",
      [
        ["Titular", e.titular],
        ["Entrou como suplente", e.suplente],
        ["No banco sem jogar", e.naoUtilizado],
        ["Minutos jogados", e.minutos],
        ["Minutos por jogo", e.jogosComMinutos ? Math.round(e.minutos / e.jogosComMinutos) : "—"],
      ],
    ],
    [
      "Ataque",
      [
        ["Golos", e.golos],
        ["Assistências", e.assistencias],
        ["Minutos por golo", e.golos && e.minutos ? Math.round(e.minutos / e.golos) : "—"],
        ["Remates", e.remates],
        ["Remates à baliza", e.rematesBaliza],
        ["Golos por remate", pct(e.golos, e.remates)],
        ["Penáltis marcados", e.penaltisBatidos ? `${e.golosPenalti} de ${e.penaltisBatidos}` : "—"],
        ["Cantos marcados", e.cantos],
      ],
    ],
    [
      "Disciplina",
      [
        ["Faltas cometidas", e.faltasCometidas],
        ["Faltas sofridas", e.faltasSofridas],
        ["Penáltis sofridos", e.penaltisSofridos],
        ["Penáltis cometidos", e.penaltisCometidos],
        ["Amarelos", e.amarelos],
        ["Vermelhos", e.vermelhos],
        ["Autogolos", e.autogolos],
      ],
    ],
  ];
  return el(
    "section",
    { class: "estat-ficha" },
    el(
      "div",
      { class: "tiles-ficha" },
      ...tiles.map(([nome, valor, sub]) =>
        el("div", { class: "tile-ficha" }, el("span", { class: "tile-valor" }, `${valor}`), el("span", { class: "tile-nome" }, nome), el("span", { class: "tile-sub" }, sub))
      )
    ),
    el(
      "div",
      { class: "grupos-ficha" },
      ...grupos.map(([titulo, linhas]) =>
        el(
          "div",
          { class: "grupo-ficha" },
          el("h3", {}, titulo),
          el("dl", { class: "dados-ficha estat" }, ...linhas.flatMap(([nome, valor]) => [el("dt", {}, nome), el("dd", {}, `${valor}`)]))
        )
      )
    ),
    el("p", { class: "nota" }, "Minutos, remates, faltas e cantos só contam nos jogos in depth (os minutos só depois de o jogo terminar).")
  );
}

const dialogoFicha = document.getElementById("dialogo-ficha");
const conteudoFicha = document.getElementById("conteudo-ficha");
const urlsFicha = new UrlsImagens();

async function abrirFicha(id_jogador) {
  const j = obterJogador(id_jogador);
  if (!j) return;
  urlsFicha.libertar();
  const url = urlsFicha.criar(await obterImagem(j.nome_foto));

  const niveis = Object.fromEntries(j.posicoes.map((p) => [p.posicao, p.nivel]));

  // Lista das posições agrupadas por nível.
  const grupos = [4, 3, 2, 1]
    .map((n) => [n, j.posicoes.filter((p) => p.nivel === n)])
    .filter(([, ps]) => ps.length);
  const listaPosicoes = grupos.length
    ? el(
        "dl",
        { class: "lista-niveis" },
        ...grupos.flatMap(([n, ps]) => [
          el("dt", {}, el("span", { class: `ponto-legenda nivel-${n}` }), NIVEIS[n]),
          el("dd", {}, ps.map((p) => nomePosicao(p.posicao)).join(", ")),
        ])
      )
    : el("p", { class: "sem-posicoes" }, "Ainda não tem posições definidas.");

  const btnEditar = el("button", { class: "btn secundario", type: "button" }, "Editar");
  btnEditar.addEventListener("click", () => {
    dialogoFicha.close();
    abrirFormulario(j);
  });
  const btnApagar = el("button", { class: "btn perigo", type: "button" }, "Remover do plantel");
  btnApagar.addEventListener("click", async () => {
    if (!confirm(`Remover ${nomeMostrado(j)} do plantel? Isto não se pode desfazer.`)) return;
    await apagarJogador(j.id_jogador);
    dialogoFicha.close();
    await mostrarPlantel(equipa);
  });

  const fechar = el("button", { class: "fechar-ficha", type: "button", "aria-label": "Fechar" }, "×");
  fechar.addEventListener("click", () => dialogoFicha.close());

  conteudoFicha.replaceChildren(
    el(
      "header",
      {
        class: "topo-ficha",
        "--cor1": equipa.cor_principal,
        "--cor2": equipa.cor_secundaria,
        "--texto-cab": corTexto(equipa.cor_principal),
      },
      fechar,
      fotoJogador(j, url, "foto-ficha"),
      el(
        "div",
        { class: "id-ficha" },
        el("span", { class: "numero-ficha" }, j.numero ?? "–"),
        el(
          "div",
          {},
          el("h2", {}, nomeMostrado(j)),
          el("p", { class: "nome-ficha" }, j.alcunha ? j.nome_jogador : equipa.nome_equipa),
          j.alcunha ? el("p", { class: "equipa-ficha" }, equipa.nome_equipa) : null
        )
      )
    ),
    blocoEstatisticas(estatisticas.get(j.id_jogador) || estatisticasVazias()),
    el(
      "div",
      { class: "corpo-ficha" },
      el("div", { class: "campo-ficha" }, campoPosicoes(niveis), legendaNiveis()),
      el(
        "div",
        { class: "info-ficha" },
        el("h3", {}, "Posições"),
        listaPosicoes,
        el("h3", {}, "Dados"),
        el(
          "dl",
          { class: "dados-ficha" },
          el("dt", {}, "Nome"),
          el("dd", {}, j.nome_jogador),
          el("dt", {}, "Alcunha"),
          el("dd", {}, j.alcunha || "—"),
          el("dt", {}, "Número"),
          el("dd", {}, j.numero ?? "—")
        ),
        el("div", { class: "acoes-ficha" }, btnEditar, btnApagar)
      )
    )
  );
  dialogoFicha.showModal();
}

dialogoFicha.addEventListener("click", (e) => {
  if (e.target === dialogoFicha) dialogoFicha.close(); // clicar fora fecha
});

// ---------- Novo jogador / editar jogador ----------

const dialogo = document.getElementById("dialogo-jogador");
const form = document.getElementById("form-jogador");
const campoNome = document.getElementById("jogador-nome");
const campoAlcunha = document.getElementById("jogador-alcunha");
const campoNumero = document.getElementById("jogador-numero");
const editorCampo = document.getElementById("editor-campo");
const erro = document.getElementById("erro-jogador");
const btnGuardar = document.getElementById("btn-guardar-jogador");
document.getElementById("editor-legenda").replaceChildren(legendaNiveis());

const foto = ligarZonaImagem({
  zona: document.getElementById("zona-foto"),
  input: document.getElementById("campo-foto"),
  preview: document.getElementById("preview-foto"),
  texto: document.getElementById("texto-foto"),
  btnRemover: document.getElementById("btn-remover-foto"),
  dialogo,
  modo: "cortar",
});

let niveis = {};
let aEditar = null; // jogador a editar (null = jogador novo)
const tituloForm = form.querySelector("h2");

// Cada clique passa ao nível seguinte: Não joga → Natural → Eficiente → Competente → Pouco eficaz → Não joga
function rodarNivel(posicao) {
  const atual = niveis[posicao] || 0;
  const seguinte = atual === 0 ? 4 : atual - 1;
  if (seguinte === 0) delete niveis[posicao];
  else niveis[posicao] = seguinte;
  desenharEditor();
}

function desenharEditor() {
  editorCampo.replaceChildren(campoPosicoes(niveis, rodarNivel));
}

async function abrirFormulario(jogador = null) {
  aEditar = jogador;
  form.reset();
  foto.limpar();
  niveis = {};
  erro.hidden = true;
  tituloForm.textContent = jogador ? "Editar jogador" : "Novo jogador";
  btnGuardar.textContent = jogador ? "Guardar alterações" : "Adicionar jogador";
  if (jogador) {
    campoNome.value = jogador.nome_jogador;
    campoAlcunha.value = jogador.alcunha || "";
    campoNumero.value = jogador.numero ?? "";
    niveis = Object.fromEntries(jogador.posicoes.map((p) => [p.posicao, p.nivel]));
    foto.mostrar(await obterImagem(jogador.nome_foto));
  }
  desenharEditor();
  dialogo.showModal();
  campoNome.focus();
}

document.getElementById("btn-novo-jogador").addEventListener("click", () => abrirFormulario());
document.getElementById("btn-cancelar-jogador").addEventListener("click", () => dialogo.close());

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const nome = campoNome.value.trim();
  if (!nome) {
    erro.textContent = "Escreve o nome do jogador.";
    erro.hidden = false;
    campoNome.focus();
    return;
  }
  const numeroTexto = campoNumero.value.trim();
  const numero = numeroTexto === "" ? null : parseInt(numeroTexto, 10);
  if (numero !== null && !(numero >= 0 && numero <= 99)) {
    erro.textContent = "O número tem de estar entre 0 e 99.";
    erro.hidden = false;
    campoNumero.focus();
    return;
  }
  erro.hidden = true;
  btnGuardar.disabled = true;
  try {
    const dados = {
      nome_jogador: nome,
      alcunha: campoAlcunha.value.trim() || null,
      numero,
      foto: foto.obter(),
      posicoes: niveis,
    };
    if (aEditar) {
      await atualizarJogador({ ...dados, id_jogador: aEditar.id_jogador, fotoAlterada: foto.alterada() });
    } else {
      await criarJogador({ ...dados, team_id: equipa.team_id });
    }
    dialogo.close();
    await mostrarPlantel(equipa);
  } catch (err) {
    console.error(err);
    erro.textContent = "Não foi possível guardar o jogador.";
    erro.hidden = false;
  } finally {
    btnGuardar.disabled = false;
  }
});
