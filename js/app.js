import { iniciarBaseDados, listarEquipas, criarEquipa, obterImagem } from "./db.js";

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
let urlsAbertos = [];

// ---------- Lista de equipas ----------

function iniciais(nome) {
  return nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}

function criarCartao(equipa, urlLogo) {
  const li = document.createElement("li");
  li.className = "equipa";
  li.style.setProperty("--cor1", equipa.cor_principal);
  li.style.setProperty("--cor2", equipa.cor_secundaria);

  const logo = document.createElement("div");
  logo.className = "logo";
  if (urlLogo) {
    const img = document.createElement("img");
    img.src = urlLogo;
    img.alt = `Logotipo de ${equipa.nome_equipa}`;
    logo.append(img);
  } else {
    logo.classList.add("sem-imagem");
    logo.textContent = iniciais(equipa.nome_equipa) || "?";
  }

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

  li.append(logo, info);
  return li;
}

async function mostrarEquipas() {
  urlsAbertos.forEach((u) => URL.revokeObjectURL(u));
  urlsAbertos = [];

  const equipas = listarEquipas();
  const cartoes = await Promise.all(
    equipas.map(async (e) => {
      const blob = await obterImagem(e.nome_imagem);
      const url = blob ? URL.createObjectURL(blob) : null;
      if (url) urlsAbertos.push(url);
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
    url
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

// ---------- Arranque ----------

(async () => {
  try {
    await iniciarBaseDados();
    await mostrarEquipas();
  } catch (err) {
    console.error(err);
    estado.textContent = "Erro ao abrir a base de dados.";
  }
})();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Service worker:", e));
  });
}
