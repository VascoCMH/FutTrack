// Barra de scroll da página, desenhada pela app (no PC, com rato): fina, com as cores da app e a
// começar por baixo do cabeçalho fixo da equipa (a do sistema ocupava a janela toda, por cima do
// cabeçalho). A barra do sistema fica escondida em styles.css (html.barra-propria). As listas com
// scroll próprio (plantel, marcadores…) continuam com a barra do browser, fina e escura.
const rato = matchMedia("(hover: hover) and (pointer: fine)");

const trilho = document.createElement("div");
trilho.className = "barra-scroll";
trilho.setAttribute("aria-hidden", "true");
const polegar = document.createElement("div");
polegar.className = "polegar-scroll";
trilho.append(polegar);

const MIN = 36; // altura mínima do polegar (px)
let agendado = false;
let arrasto = null; // { y, scroll }

// Onde começa a barra: por baixo do cabeçalho fixo visível (página da equipa), senão no topo.
function topoBarra() {
  for (const cab of document.querySelectorAll(".cabecalho-equipa")) {
    if (cab.closest("[hidden]") || getComputedStyle(cab).position !== "sticky") continue;
    const r = cab.getBoundingClientRect();
    if (r.height && r.top <= 0.5) return Math.max(0, r.bottom);
  }
  return 0;
}

function medidas() {
  const el = document.scrollingElement;
  const total = el.scrollHeight;
  const vista = innerHeight;
  const topo = topoBarra();
  const altura = innerHeight - topo;
  // A parte do conteúdo tapada pelo cabeçalho não conta: a barra representa o que passa por baixo dele.
  const visivel = vista - topo;
  const conteudo = total - topo;
  return { el, topo, altura, max: total - vista, h: Math.max(MIN, (visivel / conteudo) * altura) };
}

function desenhar() {
  agendado = false;
  const { el, topo, altura, max, h } = medidas();
  const ativo = rato.matches && max > 1;
  trilho.hidden = !ativo;
  if (!ativo) return;
  trilho.style.top = `${topo}px`;
  trilho.style.height = `${altura}px`;
  polegar.style.height = `${h}px`;
  polegar.style.transform = `translateY(${(el.scrollTop / max) * (altura - h)}px)`;
}

function agendar() {
  if (agendado) return;
  agendado = true;
  requestAnimationFrame(desenhar);
}

polegar.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  polegar.setPointerCapture(e.pointerId);
  arrasto = { y: e.clientY, scroll: document.scrollingElement.scrollTop };
  trilho.classList.add("a-arrastar");
});
polegar.addEventListener("pointermove", (e) => {
  if (!arrasto) return;
  const { altura, max, h } = medidas();
  document.scrollingElement.scrollTop = arrasto.scroll + ((e.clientY - arrasto.y) / Math.max(1, altura - h)) * max;
});
const largar = () => {
  arrasto = null;
  trilho.classList.remove("a-arrastar");
};
polegar.addEventListener("pointerup", largar);
polegar.addEventListener("pointercancel", largar);
// Clicar no trilho salta uma página nessa direção.
trilho.addEventListener("pointerdown", (e) => {
  if (e.target !== trilho) return;
  const acima = e.clientY < polegar.getBoundingClientRect().top;
  scrollBy({ top: (acima ? -1 : 1) * (innerHeight - topoBarra()) * 0.9, behavior: "smooth" });
});

function ligar() {
  document.documentElement.classList.toggle("barra-propria", rato.matches);
  agendar();
}

export function iniciarBarraScroll() {
  document.body.append(trilho);
  addEventListener("scroll", agendar, { passive: true });
  addEventListener("resize", agendar);
  addEventListener("hashchange", agendar);
  new ResizeObserver(agendar).observe(document.body);
  // Mudanças de página/separador (hidden) que não mudam o tamanho do body.
  new MutationObserver(agendar).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["hidden", "class"] });
  rato.addEventListener("change", ligar);
  ligar();
}
