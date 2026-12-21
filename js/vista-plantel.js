// Separador "Plantel": lista de jogadores, ficha de cada jogador e formulário de novo jogador.
import { listarJogadores, obterJogador, criarJogador, atualizarJogador, apagarJogador, obterImagem } from "./db.js";
import { el, corTexto, iniciais, UrlsImagens } from "./util.js";
import { campoPosicoes, legendaNiveis, resumoPosicoes, nomePosicao, NIVEIS } from "./posicoes.js";
import { ligarZonaImagem } from "./zona-imagem.js";

const urls = new UrlsImagens();
let equipa = null;

const lista = document.getElementById("lista-plantel");
const estado = document.getElementById("estado-plantel");
const contagem = document.getElementById("contagem-plantel");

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
  const linhas = await Promise.all(
    jogadores.map(async (j) => {
      const url = urls.criar(await obterImagem(j.nome_foto));
      const botao = el(
        "button",
        { class: "linha-jogador", type: "button", "aria-label": `Ver ficha de ${nomeMostrado(j)}` },
        camisola(j.numero),
        fotoJogador(j, url),
        el(
          "span",
          { class: "nomes-jogador" },
          el("span", { class: "nome-principal" }, nomeMostrado(j)),
          j.alcunha ? el("span", { class: "nome-completo" }, j.nome_jogador) : null
        ),
        el("span", { class: "posicoes-resumo" }, resumoPosicoes(j.posicoes))
      );
      botao.addEventListener("click", () => abrirFicha(j.id_jogador));
      return el("li", {}, botao);
    })
  );
  lista.replaceChildren(...linhas);
  contagem.textContent = jogadores.length ? `${jogadores.length} ${jogadores.length === 1 ? "jogador" : "jogadores"}` : "";
  estado.hidden = jogadores.length > 0;
  estado.innerHTML = "Ainda não há jogadores no plantel.<br>Carrega no <strong>+</strong> para adicionar o primeiro.";
}

// ---------- Ficha do jogador ----------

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
