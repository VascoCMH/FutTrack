// Ecrã inicial: lista das equipas e formulário para criar uma equipa nova.
import { listarEquipas, criarEquipa, obterImagem } from "./db.js";
import { elementoLogo, UrlsImagens } from "./util.js";

const TAMANHO_LOGO = 256; // os logotipos são reduzidos para poupar espaço

const lista = document.getElementById("lista-equipas");
const estado = document.getElementById("estado");
const dialogo = document.getElementById("dialogo-equipa");
const form = document.getElementById("form-equipa");
const campoNome = document.getElementById("campo-nome");
const campoCor1 = document.getElementById("campo-cor1");
const campoCor2 = document.getElementById("campo-cor2");
const campoImagem = document.getElementById("campo-imagem");
const zona = document.getElementById("zona-imagem");
const previewImg = document.getElementById("preview-imagem");
const textoZona = document.getElementById("texto-zona");
const btnRemover = document.getElementById("btn-remover-imagem");
const previewCartao = document.getElementById("preview-cartao");
const erroNome = document.getElementById("erro-nome");
const btnGuardar = document.getElementById("btn-guardar");

let imagemEscolhida = null; // Blob PNG já redimensionado
const urls = new UrlsImagens();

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
  const url = previewImg.hidden ? null : previewImg.src;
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

function limparImagem() {
  if (previewImg.src) URL.revokeObjectURL(previewImg.src);
  imagemEscolhida = null;
  previewImg.removeAttribute("src");
  previewImg.hidden = true;
  textoZona.hidden = false;
  btnRemover.hidden = true;
  campoImagem.value = "";
  atualizarPreviewCartao();
}

function abrirFormulario() {
  form.reset();
  limparImagem();
  erroNome.hidden = true;
  atualizarPreviewCartao();
  dialogo.showModal();
  campoNome.focus();
}

// Reduz a imagem para no máximo 256×256 e converte para PNG (mantém transparência).
function redimensionarImagem(ficheiro) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(ficheiro);
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, TAMANHO_LOGO / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * escala));
      const h = Math.max(1, Math.round(img.height * escala));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Falha ao converter imagem"))), "image/png");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Ficheiro de imagem inválido"));
    };
    img.src = url;
  });
}

async function usarFicheiro(ficheiro) {
  if (!ficheiro || !ficheiro.type.startsWith("image/")) {
    alert("Escolhe um ficheiro de imagem (PNG, JPG, SVG…).");
    return;
  }
  try {
    const blob = await redimensionarImagem(ficheiro);
    if (previewImg.src) URL.revokeObjectURL(previewImg.src);
    imagemEscolhida = blob;
    previewImg.src = URL.createObjectURL(blob);
    previewImg.hidden = false;
    textoZona.hidden = true;
    btnRemover.hidden = false;
    atualizarPreviewCartao();
  } catch (e) {
    alert("Não foi possível ler esta imagem.");
  }
}

zona.addEventListener("click", (e) => {
  if (e.target === btnRemover) return;
  campoImagem.click();
});
zona.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    campoImagem.click();
  }
});
campoImagem.addEventListener("change", () => usarFicheiro(campoImagem.files[0]));
btnRemover.addEventListener("click", (e) => {
  e.stopPropagation();
  limparImagem();
});

for (const ev of ["dragenter", "dragover"]) {
  zona.addEventListener(ev, (e) => {
    e.preventDefault();
    zona.classList.add("a-arrastar");
  });
}
for (const ev of ["dragleave", "drop"]) {
  zona.addEventListener(ev, (e) => {
    e.preventDefault();
    zona.classList.remove("a-arrastar");
  });
}
zona.addEventListener("drop", (e) => usarFicheiro(e.dataTransfer.files[0]));

// Também aceita colar uma imagem (Ctrl+V) com o formulário aberto.
document.addEventListener("paste", (e) => {
  if (!dialogo.open) return;
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
  if (item) usarFicheiro(item.getAsFile());
});

// Evita que o browser abra a imagem se for largada fora da zona.
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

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
    await criarEquipa({
      nome_equipa: nome,
      cor_principal: campoCor1.value,
      cor_secundaria: campoCor2.value,
      imagem: imagemEscolhida,
    });
    dialogo.close();
    await mostrarEquipas();
  } catch (err) {
    console.error(err);
    alert("Não foi possível guardar a equipa.");
  } finally {
    btnGuardar.disabled = false;
  }
});
