// Ecrã inicial: lista das equipas e formulário para criar uma equipa nova.
import { listarEquipas, criarEquipa, atualizarEquipa, obterImagem } from "./db.js";
import { elementoLogo, UrlsImagens } from "./util.js";
import { ligarZonaImagem } from "./zona-imagem.js";


const lista = document.getElementById("lista-equipas");
const estado = document.getElementById("estado");
const dialogo = document.getElementById("dialogo-equipa");
const form = document.getElementById("form-equipa");
const campoNome = document.getElementById("campo-nome");
const campoCor1 = document.getElementById("campo-cor1");
const campoCor2 = document.getElementById("campo-cor2");
const previewCartao = document.getElementById("preview-cartao");
const erroNome = document.getElementById("erro-nome");
const btnGuardar = document.getElementById("btn-guardar");
const tituloEquipa = document.getElementById("titulo-equipa");

// Equipa a ser editada (null ao criar) e o que fazer depois de guardar.
let aEditar = null;
let depoisDeGuardar = null;

const urls = new UrlsImagens();
const imagem = ligarZonaImagem({
  zona: document.getElementById("zona-imagem"),
  input: document.getElementById("campo-imagem"),
  preview: document.getElementById("preview-imagem"),
  texto: document.getElementById("texto-zona"),
  btnRemover: document.getElementById("btn-remover-imagem"),
  dialogo,
  modo: "conter",
  aoMudar: () => atualizarPreviewCartao(),
});

// ---------- Lista de equipas ----------

function criarCartao(equipa, urlLogo, comLink = true) {
  const li = document.createElement("li");
  const cartao = document.createElement(comLink ? "a" : "div");
  cartao.className = "equipa";
  if (comLink) cartao.href = `#/equipa/${equipa.team_id}`;
  cartao.style.setProperty("--cor1", equipa.cor_principal);
  cartao.style.setProperty("--cor2", equipa.cor_secundaria);

  const logo = elementoLogo(equipa.nome_equipa, equipa.cor_principal, equipa.cor_secundaria, urlLogo);

  const info = document.createElement("div");
  info.className = "info";
  const nome = document.createElement("h3");
  nome.textContent = equipa.nome_equipa;
  const cores = document.createElement("div");
  cores.className = "amostras";
  for (const [cor, rotulo] of [
    [equipa.cor_principal, "Cor principal"],
    [equipa.cor_secundaria, "Cor secundária"],
  ]) {
    const a = document.createElement("span");
    a.className = "amostra";
    a.style.background = cor;
    a.title = `${rotulo}: ${cor}`;
    cores.append(a);
  }
  info.append(nome, cores);

  cartao.append(logo, info);
  li.append(cartao);
  return li;
}

export async function mostrarEquipas() {
  urls.libertar();

  const equipas = listarEquipas();
  const cartoes = await Promise.all(
    equipas.map(async (e) => {
      const url = urls.criar(await obterImagem(e.nome_imagem));
      return criarCartao(e, url);
    })
  );
  lista.replaceChildren(...cartoes);

  if (equipas.length === 0) {
    estado.innerHTML =
      "Ainda não tens equipas.<br>Carrega no <strong>+</strong> para criar a primeira.";
    estado.hidden = false;
  } else {
    estado.hidden = true;
  }
}

// ---------- Formulário de nova equipa ----------

function atualizarPreviewCartao() {
  const url = imagem.url();
  const cartao = criarCartao(
    {
      nome_equipa: campoNome.value.trim() || "Nome da equipa",
      cor_principal: campoCor1.value,
      cor_secundaria: campoCor2.value,
    },
    url,
    false
  );
  previewCartao.replaceChildren(cartao);
}

function abrirFormulario() {
  aEditar = null;
  depoisDeGuardar = mostrarEquipas;
  form.reset();
  imagem.limpar();
  tituloEquipa.textContent = "Nova equipa";
  btnGuardar.textContent = "Criar equipa";
  erroNome.hidden = true;
  atualizarPreviewCartao();
  dialogo.showModal();
  campoNome.focus();
}

// Abre o mesmo formulário para mudar o nome, as cores e o logotipo de uma equipa.
export async function editarEquipa(equipa, aoGuardar) {
  aEditar = equipa;
  depoisDeGuardar = aoGuardar;
  form.reset();
  campoNome.value = equipa.nome_equipa;
  campoCor1.value = equipa.cor_principal;
  campoCor2.value = equipa.cor_secundaria;
  imagem.mostrar(await obterImagem(equipa.nome_imagem));
  tituloEquipa.textContent = "Editar equipa";
  btnGuardar.textContent = "Guardar";
  erroNome.hidden = true;
  atualizarPreviewCartao();
  dialogo.showModal();
}

for (const c of [campoNome, campoCor1, campoCor2]) {
  c.addEventListener("input", () => {
    if (c === campoNome && campoNome.value.trim()) erroNome.hidden = true;
    atualizarPreviewCartao();
  });
}

document.getElementById("btn-nova").addEventListener("click", abrirFormulario);
document.getElementById("btn-cancelar").addEventListener("click", () => dialogo.close());

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const nome = campoNome.value.trim();
  if (!nome) {
    erroNome.hidden = false;
    campoNome.focus();
    return;
  }
  btnGuardar.disabled = true;
  try {
    const dados = {
      nome_equipa: nome,
      cor_principal: campoCor1.value,
      cor_secundaria: campoCor2.value,
      imagem: imagem.obter(),
    };
    if (aEditar) await atualizarEquipa({ ...dados, team_id: aEditar.team_id, imagemAlterada: imagem.alterada() });
    else await criarEquipa(dados);
    dialogo.close();
    await depoisDeGuardar?.();
  } catch (err) {
    console.error(err);
    alert("Não foi possível guardar a equipa.");
  } finally {
    btnGuardar.disabled = false;
  }
});
