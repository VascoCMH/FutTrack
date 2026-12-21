// Funções partilhadas entre ecrãs.

export function iniciais(nome) {
  return nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}

// Escolhe texto preto ou branco conforme a cor de fundo.
export function corTexto(hex) {
  const n = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? "#0b0f0c" : "#ffffff";
}

// Cria o círculo do logotipo (imagem ou iniciais nas cores da equipa).
export function elementoLogo(nome, cor1, cor2, urlLogo, classe = "logo") {
  const logo = document.createElement("div");
  logo.className = classe;
  logo.style.setProperty("--cor1", cor1);
  logo.style.setProperty("--cor2", cor2);
  if (urlLogo) {
    const img = document.createElement("img");
    img.src = urlLogo;
    img.alt = `Logotipo de ${nome}`;
    logo.append(img);
  } else {
    logo.classList.add("sem-imagem");
    logo.textContent = iniciais(nome) || "?";
  }
  return logo;
}

export function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k === "style") Object.assign(e.style, v);
    else if (k.startsWith("--")) e.style.setProperty(k, v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...filhos.filter((f) => f !== null && f !== undefined && f !== false));
  return e;
}

// Converte "2026-12-21" em "21 dez 2026".
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function formatarData(iso) {
  const [a, m, d] = iso.split("-").map(Number);
  return { dia: String(d).padStart(2, "0"), mes: MESES[m - 1], ano: String(a) };
}

export function hojeISO() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

// Mantém os URLs das imagens criados por um ecrã, para os libertar ao sair.
export class UrlsImagens {
  constructor() {
    this.urls = [];
  }
  criar(blob) {
    if (!blob) return null;
    const u = URL.createObjectURL(blob);
    this.urls.push(u);
    return u;
  }
  libertar() {
    this.urls.forEach((u) => URL.revokeObjectURL(u));
    this.urls = [];
  }
}
