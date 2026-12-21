// Zona para escolher uma imagem: arrastar e largar, clicar para escolher ou colar (Ctrl+V).
// A imagem é reduzida para 256 px e convertida para PNG antes de ser guardada.

const TAMANHO = 256;

// modo "conter": a imagem inteira cabe no quadrado (logotipos).
// modo "cortar": corta ao centro para ficar quadrada (fotos de jogadores).
function redimensionar(ficheiro, modo) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(ficheiro);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (modo === "cortar") {
        const lado = Math.min(img.width, img.height);
        const destino = Math.min(TAMANHO, lado);
        canvas.width = canvas.height = destino;
        ctx.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, destino, destino);
      } else {
        const escala = Math.min(1, TAMANHO / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * escala));
        canvas.height = Math.max(1, Math.round(img.height * escala));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      }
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

// Liga a zona de imagem de um formulário. Devolve { obter(), limpar() }.
export function ligarZonaImagem({ zona, input, preview, texto, btnRemover, dialogo, modo = "conter", aoMudar = () => {} }) {
  let blob = null;
  let alterada = false; // o utilizador mudou ou removeu a imagem desde que o formulário abriu

  function limpar() {
    if (preview.getAttribute("src")) URL.revokeObjectURL(preview.src);
    blob = null;
    preview.removeAttribute("src");
    preview.hidden = true;
    texto.hidden = false;
    btnRemover.hidden = true;
    input.value = "";
    alterada = true;
    aoMudar(null);
  }

  // Mostra uma imagem que já existia (ao editar), sem a contar como alteração.
  function mostrar(existente) {
    limpar();
    alterada = false;
    if (!existente) return;
    blob = existente;
    preview.src = URL.createObjectURL(existente);
    preview.hidden = false;
    texto.hidden = true;
    btnRemover.hidden = false;
    aoMudar(preview.src);
  }

  async function usar(ficheiro) {
    if (!ficheiro || !ficheiro.type.startsWith("image/")) {
      alert("Escolhe um ficheiro de imagem (PNG, JPG, SVG…).");
      return;
    }
    try {
      const novo = await redimensionar(ficheiro, modo);
      if (preview.getAttribute("src")) URL.revokeObjectURL(preview.src);
      blob = novo;
      alterada = true;
      preview.src = URL.createObjectURL(novo);
      preview.hidden = false;
      texto.hidden = true;
      btnRemover.hidden = false;
      aoMudar(preview.src);
    } catch {
      alert("Não foi possível ler esta imagem.");
    }
  }

  zona.addEventListener("click", (e) => {
    if (e.target === btnRemover) return;
    input.click();
  });
  zona.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      input.click();
    }
  });
  input.addEventListener("change", () => usar(input.files[0]));
  btnRemover.addEventListener("click", (e) => {
    e.stopPropagation();
    limpar();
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
  zona.addEventListener("drop", (e) => usar(e.dataTransfer.files[0]));
  document.addEventListener("paste", (e) => {
    if (!dialogo.open) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
    if (item) usar(item.getAsFile());
  });

  return {
    obter: () => blob,
    limpar,
    mostrar,
    alterada: () => alterada,
    url: () => (preview.hidden ? null : preview.src),
  };
}

// Evita que o browser abra a imagem se for largada fora da zona.
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());
