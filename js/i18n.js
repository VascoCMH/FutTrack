// Idiomas da app: português (o texto do código), inglês e espanhol.
//
// O código continua escrito com os textos em português. Os dicionários (js/idiomas/en.js e es.js)
// dizem como fica cada texto noutra língua, e este módulo troca-os:
//   - sozinho, em tudo o que aparece no ecrã (HTML inicial e tudo o que os ecrãs desenham depois),
//     graças a um MutationObserver: texto dos elementos e os atributos title, aria-label, placeholder e alt;
//   - nos avisos do browser (alert, confirm, prompt);
//   - à mão, com t(), nos textos montados a partir de várias partes.
//
// Chaves com variáveis: "{n}" é um número e "{x}", "{y}", "{z}" são texto. Ex.: "{n} jogos" -> "{n} games".
// Um texto que não esteja no dicionário fica em português. Chaves com "@" (ex.: "V@sigla") servem para
// letras ou palavras curtas que mudam com o contexto: em português mostra-se só o que está antes do "@".
import EN from "./idiomas/en.js";
import ES from "./idiomas/es.js";

export const IDIOMAS = { pt: "Português", en: "English", es: "Español" };
const CHAVE = "futtrack:idioma";

function escolherIdioma() {
  try {
    const guardado = localStorage.getItem(CHAVE);
    if (guardado && IDIOMAS[guardado]) return guardado;
  } catch {}
  for (const l of navigator.languages || [navigator.language || ""]) {
    const base = String(l).slice(0, 2).toLowerCase();
    if (IDIOMAS[base]) return base;
  }
  return "en";
}

export const idioma = escolherIdioma();
const dic = idioma === "en" ? EN : idioma === "es" ? ES : null;

// Locale para datas e horas (Intl).
export const LOCALE = { pt: "pt-PT", en: "en-GB", es: "es-ES" }[idioma];

export function mudarIdioma(novo) {
  if (!IDIOMAS[novo] || novo === idioma) return;
  try {
    localStorage.setItem(CHAVE, novo);
  } catch {}
  location.reload();
}

// ---------- Tradução ----------

const exatas = new Map();
const padroes = []; // { re, nomes, valor, ancora }
const RE_VAR = /\{(n\d?|x|y|z)\}/g;

if (dic) {
  for (const [k, v] of Object.entries(dic)) {
    if (!k.match(RE_VAR)) {
      exatas.set(k, v);
      continue;
    }
    const nomes = [];
    let fonte = "";
    let ultimo = 0;
    let ancora = "";
    for (const m of k.matchAll(RE_VAR)) {
      const literal = k.slice(ultimo, m.index);
      if (literal.length > ancora.length) ancora = literal;
      fonte += literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      fonte += m[1].startsWith("n") ? "(-?\\d+(?:[.,]\\d+)?)" : "(.+?)";
      nomes.push(m[1]);
      ultimo = m.index + m[0].length;
    }
    const resto = k.slice(ultimo);
    if (resto.length > ancora.length) ancora = resto;
    fonte += resto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    padroes.push({ re: new RegExp(`^${fonte}$`, "s"), nomes, valor: v, ancora, peso: k.replace(RE_VAR, "").length });
  }
  // Os mais específicos (com mais texto fixo) primeiro.
  padroes.sort((a, b) => b.peso - a.peso);
}

const preencher = (s, vars) => s.replace(RE_VAR, (m, k) => (vars[k] ?? m));

// Traduz um texto completo (sem espaços à volta). Devolve undefined se não houver tradução.
function traduzirTexto(s, nivel = 0) {
  const e = exatas.get(s);
  if (e !== undefined) return e;
  if (nivel > 2) return undefined;
  for (const p of padroes) {
    if (!s.includes(p.ancora)) continue;
    const m = s.match(p.re);
    if (!m) continue;
    const vars = {};
    // As partes variáveis também se traduzem, se forem um texto conhecido (ex.: "jogos", "1ª parte").
    p.nomes.forEach((nome, i) => (vars[nome] = nome.startsWith("n") ? m[i + 1] : traduzirTexto(m[i + 1], nivel + 1) ?? m[i + 1]));
    return preencher(p.valor, vars);
  }
  return undefined;
}

function traduzirComEspacos(s) {
  if (!dic || !s || !/[A-Za-zÀ-ú]/.test(s)) return s;
  const ini = s.match(/^\s*/)[0];
  const fim = s.slice(ini.length).match(/\s*$/)[0];
  const meio = s.slice(ini.length, s.length - fim.length);
  const r = traduzirTexto(meio);
  return r === undefined ? s : ini + r + fim;
}

// t("Guardar") ; t("{n} jogos", { n: 3 }) ; t("V@sigla")
export function t(texto, vars = null) {
  let s = dic?.[texto];
  if (s === undefined) {
    // Sem tradução própria: o texto sem o contexto "@…" (que também pode estar no dicionário).
    const base = texto.includes("@") ? texto.slice(0, texto.indexOf("@")) : texto;
    s = dic?.[base] ?? (vars || !dic ? base : traduzirComEspacos(base));
  }
  return vars ? preencher(s, vars) : s;
}

// Abreviatura de uma posição (os dados guardam sempre a portuguesa: GR, DC, MOC…).
export function pos(id) {
  return dic?.[id] ?? id;
}

// ---------- Tradução automática do ecrã ----------

const ATRIBUTOS = ["title", "aria-label", "placeholder", "alt"];
const feitoTexto = new WeakMap(); // nó -> texto já traduzido (para não voltar a traduzir)
const feitoAttr = new WeakMap(); // elemento -> { atributo: valor já traduzido }

function traduzirNoTexto(n) {
  if (feitoTexto.get(n) === n.data) return;
  const p = n.parentNode;
  if (p && (p.nodeName === "SCRIPT" || p.nodeName === "STYLE" || p.nodeName === "TEXTAREA")) return;
  const r = traduzirComEspacos(n.data);
  if (r !== n.data) n.data = r;
  feitoTexto.set(n, n.data);
}

function traduzirAtributo(e, a) {
  const v = e.getAttribute(a);
  if (v == null) return;
  const feito = feitoAttr.get(e);
  if (feito?.[a] === v) return;
  const r = traduzirComEspacos(v);
  if (r !== v) e.setAttribute(a, r);
  if (feito) feito[a] = r;
  else feitoAttr.set(e, { [a]: r });
}

export function traduzirArvore(raiz) {
  if (!dic) return;
  if (raiz.nodeType === Node.TEXT_NODE) return traduzirNoTexto(raiz);
  if (raiz.nodeType !== Node.ELEMENT_NODE && raiz.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
  if (raiz.nodeType === Node.ELEMENT_NODE) for (const a of ATRIBUTOS) if (raiz.hasAttribute(a)) traduzirAtributo(raiz, a);
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) traduzirNoTexto(n);
    else for (const a of ATRIBUTOS) if (n.hasAttribute(a)) traduzirAtributo(n, a);
  }
}

if (dic) {
  document.documentElement.lang = idioma;
  traduzirArvore(document.body);
  for (const tpl of document.querySelectorAll("template")) traduzirArvore(tpl.content);
  new MutationObserver((registos) => {
    for (const r of registos) {
      if (r.type === "childList") r.addedNodes.forEach(traduzirArvore);
      else if (r.type === "characterData") traduzirNoTexto(r.target);
      else traduzirAtributo(r.target, r.attributeName);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATRIBUTOS });

  // Avisos do browser.
  const [alerta, confirmar, perguntar] = [window.alert, window.confirm, window.prompt];
  window.alert = (m) => alerta.call(window, traduzirComEspacos(String(m ?? "")));
  window.confirm = (m) => confirmar.call(window, traduzirComEspacos(String(m ?? "")));
  window.prompt = (m, v) => perguntar.call(window, traduzirComEspacos(String(m ?? "")), v);
}
