// Separador "Tática": a tática da equipa, com bola e sem bola lado a lado (no telemóvel, um de cada vez).
//
// - Arrasta-se um jogador do plantel (à direita) para um lugar do campo.
// - Largar um jogador do plantel em cima de um jogador da tática é uma substituição:
//   o novo fica com os lugares do outro nos dois campos (com e sem bola) e o outro sai.
// - Dentro do campo, arrasta-se um jogador para outro lugar; num lugar ocupado, os dois trocam (só nesse campo).
// - Arrastar um jogador do campo para o plantel tira-o da tática.
// - Carregar num jogador abre a função dele (texto livre, até 300 caracteres).
// A tática tem no máximo 11 jogadores e fica na tabela `tatica`; cada um tem lugar com e sem bola.
import { listarJogadores, listarTatica, guardarTatica, listarTaticasPerfil, guardarTaticaPerfil, apagarTaticaPerfil, taticasUsadas } from "./db.js";
import { assinatura, nomeTatica, descricao, aplicarModelo } from "./taticas.js";
import { el, camisolaJogador } from "./util.js";
import { nomeMostrado } from "./vista-plantel.js";
import { LUGARES, lugar as lugarNum, lugarParaPosicao } from "./lugares.js";
import { nomePosicao } from "./posicoes.js";
import { nivelNaPosicao } from "./campo-onze.js";
import { t, pos } from "./i18n.js";

const MAX = 11;
const MAX_FUNCAO = 300;
const FASES = ["com", "sem"];
const NOME_FASE = { com: "Com bola", sem: "Sem bola" };

let equipa = null;
let plantel = [];
let linhas = new Map(); // id_jogador -> { id_jogador, com, sem, funcao }

const $ = (id) => document.getElementById(id);
const contagem = $("contagem-plano");
const dica = $("plano-dica");
const lista = $("plano-lista");
const asidePlantel = $("plantel-plano");
const campos = { com: $("campo-com"), sem: $("campo-sem") };

const DICA =
  "Arrasta jogadores do plantel para o campo. Larga em cima de um jogador para o substituir. Carrega num jogador para ver a função.";

const outra = (fase) => (fase === "com" ? "sem" : "com");
const jogadorPorId = (id) => plantel.find((j) => j.id_jogador === id);

function quemEsta(fase, num) {
  for (const l of linhas.values()) if (l[fase] === num) return l;
  return null;
}

// Lugar livre numa fase: o mesmo número ou o mais parecido que estiver livre.
function lugarLivre(fase, num, ignorar = null) {
  const usados = new Set([...linhas.values()].filter((l) => l !== ignorar).map((l) => l[fase]).filter((n) => n != null));
  if (!usados.has(num)) return num;
  return lugarParaPosicao(lugarNum(num).pos, usados)?.num ?? null;
}

// ---------- Gravar ----------

let fila = Promise.resolve();
function guardar() {
  const team_id = equipa.team_id;
  const dados = [...linhas.values()].map((l) => ({
    id_jogador: l.id_jogador,
    lugar_com_bola: l.com,
    lugar_sem_bola: l.sem,
    funcao: l.funcao?.trim() || null,
  }));
  fila = fila.then(() => guardarTatica(team_id, dados)).catch((e) => {
    console.error(e);
    alert("Não foi possível guardar a tática.");
  });
}

function mudou() {
  guardar();
  desenhar();
}

// ---------- Alterações ----------

function avisar(texto) {
  dica.textContent = texto;
  dica.classList.add("aviso");
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => {
    dica.textContent = DICA;
    dica.classList.remove("aviso");
  }, 3500);
}

// Pôr um jogador num lugar de uma fase.
function colocar(fase, id, num) {
  const ocupante = quemEsta(fase, num);
  const linha = linhas.get(id);
  if (linha) {
    if (ocupante === linha) return;
    // Já está na tática: muda de lugar nesta fase (troca com quem lá estiver).
    const origem = linha[fase];
    linha[fase] = num;
    if (ocupante) ocupante[fase] = origem;
  } else if (ocupante) {
    // Substituição: o novo fica com os dois lugares do outro.
    linhas.delete(ocupante.id_jogador);
    linhas.set(id, { id_jogador: id, com: ocupante.com, sem: ocupante.sem, funcao: "" });
    const sai = jogadorPorId(ocupante.id_jogador);
    const entra = jogadorPorId(id);
    if (sai && entra) avisar(`${nomeMostrado(entra)} entra para o lugar de ${nomeMostrado(sai)} (com e sem bola).`);
  } else {
    if (linhas.size >= MAX) {
      avisar("A tática já tem 11 jogadores. Larga-o em cima de um jogador para o substituir.");
      return;
    }
    const nova = { id_jogador: id, com: null, sem: null, funcao: "" };
    nova[fase] = num;
    linhas.set(id, nova);
    nova[outra(fase)] = lugarLivre(outra(fase), num, nova);
  }
  mudou();
}

function tirar(id) {
  if (!linhas.delete(id)) return;
  mudou();
}

// ---------- Desenho ----------

function desenharCampo(fase) {
  const grelha = el(
    "div",
    { class: "campo-grelha", "data-fase": fase },
    el("div", { class: "co-meio" }),
    el("div", { class: "co-circulo" }),
    el("div", { class: "co-area" }),
    el("div", { class: "co-pequena-area" }),
    el("div", { class: "co-baliza" })
  );
  for (const l of LUGARES) {
    const linha = quemEsta(fase, l.num);
    const j = linha ? jogadorPorId(linha.id_jogador) : null;
    const filhos = j
      ? [
          camisolaJogador(equipa, j),
          el(
            "span",
            { class: "caixa-lugar" },
            el("span", { class: `faixa-pos nivel-${nivelNaPosicao(j, l.pos)}` }, l.pos),
            el("span", { class: "nome-lugar" }, nomeMostrado(j)),
            linha.funcao?.trim() ? el("span", { class: "tem-funcao", title: "Tem função" }) : null
          ),
        ]
      : [el("span", { class: "caixa-lugar" })];
    const b = el(
      "div",
      {
        class: `lugar-grelha lugar-plano${j ? " ocupado" : " vazio"}`,
        "data-lugar": String(l.num),
        "data-fase": fase,
        "--l": `${l.y}%`,
        "--t": `${l.top}%`,
        title: `${nomePosicao(l.pos)}${j ? ": " + nomeMostrado(j) : ""}`,
      },
      ...filhos
    );
    if (j) {
      b.tabIndex = 0;
      b.setAttribute("role", "button");
      b.setAttribute("aria-label", `${nomeMostrado(j)}, ${nomePosicao(l.pos)}. Ver função`);
      arrastavel(b, j, fase);
      b.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          abrirFuncao(j);
        }
      });
    }
    grelha.append(b);
  }
  campos[fase].replaceChildren(grelha);
}

function desenharLista() {
  const ordem = [...plantel].sort((a, b) => {
    const la = linhas.get(a.id_jogador);
    const lb = linhas.get(b.id_jogador);
    if (!!la !== !!lb) return la ? -1 : 1;
    if (la && lb) return la.com - lb.com;
    return (a.numero ?? 999) - (b.numero ?? 999);
  });
  lista.replaceChildren(
    ...ordem.map((j) => {
      const linha = linhas.get(j.id_jogador);
      const li = el(
        "li",
        {
          class: `jogador-plano${linha ? " na-tatica" : ""}`,
          title: linha ? "Na tática. Carrega para ver a função." : "Arrasta para o campo",
        },
        camisolaJogador(equipa, j),
        el("span", { class: "nome-chip" }, nomeMostrado(j)),
        linha
          ? el("span", { class: "pos-chip" }, `${pos(lugarNum(linha.com).pos)} · ${pos(lugarNum(linha.sem).pos)}`)
          : el("span", { class: "pos-chip fora" }, "fora")
      );
      li.tabIndex = 0;
      li.addEventListener("keydown", (e) => e.key === "Enter" && clicar(j));
      arrastavel(li, j, null);
      return li;
    })
  );
  if (!plantel.length) lista.append(el("li", { class: "nota" }, "O plantel está vazio. Adiciona jogadores no separador Plantel."));
}

function desenhar() {
  contagem.textContent = `${linhas.size}/${MAX}`;
  desenharNome();
  for (const f of FASES) desenharCampo(f);
  desenharLista();
}

// ---------- Arrastar (rato e dedo) ----------

let arrasto = null; // { j, fase, origem, fantasma, x0, y0, ativo, alvo, id }

function arrastavel(elemento, j, fase) {
  elemento.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || arrasto) return;
    arrasto = { j, fase, origem: elemento, x0: e.clientX, y0: e.clientY, ativo: false, id: e.pointerId };
  });
}

function alvoEm(x, y) {
  const sob = document.elementFromPoint(x, y);
  if (!sob) return null;
  const lugar = sob.closest(".lugar-plano");
  if (lugar) return { tipo: "lugar", fase: lugar.dataset.fase, num: Number(lugar.dataset.lugar), el: lugar };
  if (sob.closest("#plantel-plano")) return { tipo: "plantel", el: asidePlantel };
  return null;
}

function comecar() {
  const a = arrasto;
  a.ativo = true;
  a.fantasma = el("div", { class: "fantasma-plano" }, camisolaJogador(equipa, a.j), el("span", {}, nomeMostrado(a.j)));
  document.body.append(a.fantasma);
  document.body.classList.add("a-arrastar");
  a.origem.classList.add("origem-arrasto");
  // Cada lugar fica com a cor do nível do jogador nessa posição.
  for (const f of FASES)
    for (const b of campos[f].querySelectorAll(".lugar-plano"))
      b.dataset.nivel = String(nivelNaPosicao(a.j, lugarNum(Number(b.dataset.lugar)).pos));
}

function mover(e) {
  const a = arrasto;
  a.fantasma.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  const alvo = alvoEm(e.clientX, e.clientY);
  if (a.alvo?.el !== alvo?.el) {
    a.alvo?.el.classList.remove("alvo-arrasto");
    alvo?.el.classList.add("alvo-arrasto");
  }
  a.alvo = alvo;
}

function acabar(e, cancelado) {
  const a = arrasto;
  arrasto = null;
  if (!a) return;
  if (!a.ativo) {
    if (!cancelado) clicar(a.j);
    return;
  }
  a.fantasma.remove();
  document.body.classList.remove("a-arrastar");
  a.alvo?.el.classList.remove("alvo-arrasto");
  a.origem.classList.remove("origem-arrasto");
  for (const b of document.querySelectorAll(".lugar-plano[data-nivel]")) delete b.dataset.nivel;
  const alvo = cancelado ? null : alvoEm(e.clientX, e.clientY);
  if (alvo?.tipo === "lugar") colocar(alvo.fase, a.j.id_jogador, alvo.num);
  else if (alvo?.tipo === "plantel" && a.fase) tirar(a.j.id_jogador);
}

document.addEventListener("pointermove", (e) => {
  const a = arrasto;
  if (!a || e.pointerId !== a.id) return;
  if (!a.ativo) {
    if (Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 7) return;
    comecar();
  }
  e.preventDefault();
  mover(e);
});
document.addEventListener("pointerup", (e) => arrasto && e.pointerId === arrasto.id && acabar(e, false));
document.addEventListener("pointercancel", (e) => arrasto && e.pointerId === arrasto.id && acabar(e, true));

function clicar(j) {
  if (linhas.has(j.id_jogador)) abrirFuncao(j);
  else avisar(`Arrasta ${nomeMostrado(j)} para um lugar do campo (ou para cima de um jogador, para o substituir).`);
}

// ---------- Função do jogador ----------

const dialogo = $("dialogo-funcao");
const texto = $("texto-funcao");
const resto = $("resto-funcao");
let emEdicao = null;

function abrirFuncao(j) {
  const linha = linhas.get(j.id_jogador);
  if (!linha) return;
  emEdicao = linha;
  $("camisola-funcao").replaceChildren(camisolaJogador(equipa, j));
  $("nome-funcao").textContent = nomeMostrado(j);
  $("lugares-funcao").replaceChildren(
    ...FASES.map((f) =>
      el("span", { class: "fase-chip" }, `${NOME_FASE[f]}: `, el("strong", {}, linha[f] != null ? nomePosicao(lugarNum(linha[f]).pos) : "—"))
    )
  );
  texto.value = linha.funcao || "";
  atualizarResto();
  dialogo.showModal();
}

function atualizarResto() {
  resto.textContent = `${texto.value.length}/${MAX_FUNCAO}`;
}

let espera = null;
texto.addEventListener("input", () => {
  if (!emEdicao) return;
  emEdicao.funcao = texto.value.slice(0, MAX_FUNCAO);
  atualizarResto();
  clearTimeout(espera);
  espera = setTimeout(guardar, 400);
});
dialogo.addEventListener("close", () => {
  if (!emEdicao) return;
  clearTimeout(espera);
  emEdicao = null;
  mudou();
});
$("btn-tirar-tatica").addEventListener("click", () => {
  const linha = emEdicao;
  emEdicao = null;
  dialogo.close();
  if (linha) tirar(linha.id_jogador);
});

// ---------- Fases no telemóvel e limpar ----------

function mostrarFase(fase) {
  for (const b of document.querySelectorAll(".aba-plano")) {
    const ativa = b.dataset.fase === fase;
    b.classList.toggle("ativa", ativa);
    b.setAttribute("aria-selected", ativa);
  }
  for (const s of document.querySelectorAll(".fase-plano")) s.classList.toggle("ativa", s.dataset.fase === fase);
}
for (const b of document.querySelectorAll(".aba-plano")) b.addEventListener("click", () => mostrarFase(b.dataset.fase));

$("btn-plano-limpar").addEventListener("click", () => {
  if (!linhas.size || !confirm("Tirar todos os jogadores da tática (com e sem bola) e apagar as funções?")) return;
  linhas = new Map();
  mudou();
});

// ---------- Ecrã ----------

export async function mostrarPlano(eq) {
  equipa = eq;
  plantel = listarJogadores(equipa.team_id);
  linhas = new Map();
  for (const t of listarTatica(equipa.team_id))
    linhas.set(t.id_jogador, { id_jogador: t.id_jogador, com: t.lugar_com_bola, sem: t.lugar_sem_bola, funcao: t.funcao || "" });
  // Táticas antigas podiam ter jogadores só numa fase: dá-lhes um lugar na outra.
  let completou = false;
  for (const l of linhas.values())
    for (const f of FASES)
      if (l[f] == null) {
        l[f] = lugarLivre(f, l[outra(f)] ?? 1, l);
        completou = true;
      }
  for (const [id, l] of linhas) if (l.com == null || l.sem == null) linhas.delete(id);
  if (completou) guardar();
  dica.textContent = DICA;
  dica.classList.remove("aviso");
  mostrarFase("com");
  desenhar();
}

// ---------- Várias táticas: guardar, carregar e as usadas nos jogos ----------

const nomeEl = $("nome-tatica-plano");
const linhasAtuais = () => [...linhas.values()].map((l) => ({ id_jogador: l.id_jogador, com: l.com, sem: l.sem, funcao: l.funcao?.trim() || null }));

function desenharNome() {
  if (!linhas.size) {
    nomeEl.textContent = "";
    return;
  }
  const atual = linhasAtuais();
  const a = assinatura(atual);
  const usada = taticasUsadas(equipa.team_id).find((t) => t.assinatura === a);
  nomeEl.textContent = nomeTatica(atual, listarTaticasPerfil()) + (usada ? " · " + t(usada.jogos.length === 1 ? "{n} jogo" : "{n} jogos", { n: usada.jogos.length }) : "");
}

// Pequenos campos com os lugares (com e sem bola), para reconhecer a tática numa lista.
export function miniCampos(ls) {
  const um = (fase) =>
    el(
      "span",
      { class: "mini-campo", title: fase === "com" ? "Com bola" : "Sem bola" },
      ...ls.map((l) => {
        const lg = lugarNum(fase === "com" ? l.com : l.sem ?? l.com);
        return lg ? el("span", { class: "mini-ponto", "--l": `${lg.y}%`, "--t": `${lg.top}%` }) : null;
      })
    );
  return el("span", { class: "mini-campos" }, um("com"), um("sem"));
}

// Vitórias, empates e derrotas (só jogos terminados).
export function balanco(jogos) {
  let v = 0, e = 0, d = 0;
  for (const g of jogos) {
    if (g.estado !== "terminado") continue;
    if (g.golos_nossos > g.golos_adversario) v++;
    else if (g.golos_nossos < g.golos_adversario) d++;
    else e++;
  }
  return `${t(jogos.length === 1 ? "{n} jogo" : "{n} jogos", { n: jogos.length })} · ${v}${t("V@sigla")} ${e}${t("E@sigla")} ${d}${t("D@sigla")}`;
}

const dataCurta = (d) => (d ? d.split("-").reverse().slice(0, 2).join("/") : "");

function substituir(novas, origem) {
  const a = assinatura(linhasAtuais());
  if (linhas.size && a !== assinatura(novas) && !confirm(`Trocar a tática atual por «${origem}»? Os jogadores mudam de lugar.`)) return false;
  linhas = new Map();
  for (const l of novas) if (jogadorPorId(l.id_jogador)) linhas.set(l.id_jogador, { id_jogador: l.id_jogador, com: l.com, sem: l.sem ?? l.com, funcao: l.funcao || "" });
  mudou();
  return true;
}

// Guardar com nome
const dialogoGuardar = $("dialogo-guardar-tatica");
const nomeGuardar = $("nome-guardar-tatica");
const avisoGuardar = $("aviso-guardar-tatica");
let paraGuardar = null; // linhas a guardar (a atual, ou uma usada num jogo)

function abrirGuardar(ls) {
  if (!ls.length) {
    avisar("Põe primeiro jogadores na tática.");
    return;
  }
  paraGuardar = ls;
  const igual = listarTaticasPerfil().find((t) => assinatura(t.linhas) === assinatura(ls));
  nomeGuardar.value = igual ? igual.nome : descricao(ls);
  avisoGuardar.hidden = !igual;
  avisoGuardar.textContent = igual ? `Já tens esta tática guardada como «${igual.nome}». Guardar muda o nome e as funções dela.` : "";
  dialogoGuardar.showModal();
  nomeGuardar.select();
}
$("btn-plano-guardar").addEventListener("click", () => abrirGuardar(linhasAtuais()));
$("btn-cancelar-guardar-tatica").addEventListener("click", () => dialogoGuardar.close());
$("form-guardar-tatica").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nome = nomeGuardar.value.trim();
  if (!nome || !paraGuardar) return;
  await guardarTaticaPerfil(nome, paraGuardar);
  dialogoGuardar.close();
  avisar(`Tática «${nome}» guardada.`);
  desenharNome();
  if (dialogoTaticas.open) desenharTaticas();
});

// Lista de táticas (as minhas e as usadas nos jogos)
const dialogoTaticas = $("dialogo-taticas");

function botao(texto, classe, acao) {
  const b = el("button", { type: "button", class: `btn ${classe} pequeno` }, texto);
  b.addEventListener("click", acao);
  return b;
}

function desenharTaticas() {
  const atual = assinatura(linhasAtuais());
  const guardadas = listarTaticasPerfil();
  const usadas = taticasUsadas(equipa.team_id);
  const marca = (a) => (linhas.size && a === atual ? el("span", { class: "marca-atual" }, "Atual") : null);

  $("lista-taticas-perfil").replaceChildren(
    ...(guardadas.length
      ? guardadas.map((tg) => {
          const a = assinatura(tg.linhas);
          const jogos = usadas.find((u) => u.assinatura === a)?.jogos || [];
          return el(
            "li",
            { class: "item-tatica" },
            miniCampos(tg.linhas),
            el("div", { class: "info-tatica" },
              el("strong", {}, tg.nome, marca(a)),
              el("span", {}, descricao(tg.linhas)),
              el("span", {}, jogos.length ? `${t("Nesta equipa:")} ${balanco(jogos)}` : "Ainda não usada nesta equipa")),
            el("div", { class: "botoes-tatica" },
              botao("Carregar", "primario", () => {
                const novas = aplicarModelo(tg.linhas, linhasAtuais(), plantel, nivelNaPosicao);
                if (substituir(novas, tg.nome)) dialogoTaticas.close();
              }),
              botao("Apagar", "secundario", async () => {
                if (!confirm(`Apagar a tática «${tg.nome}»? Os jogos em que foi usada não mudam.`)) return;
                await apagarTaticaPerfil(tg.id_tatica);
                desenharTaticas();
                desenharNome();
              }))
          );
        })
      : [el("li", { class: "nota" }, "Ainda não guardaste nenhuma. Usa «Guardar tática» para lhe dar um nome.")])
  );

  $("lista-taticas-usadas").replaceChildren(
    ...(usadas.length
      ? usadas.map((u) => {
          const nome = nomeTatica(u.linhas, guardadas);
          return el(
            "li",
            { class: "item-tatica" },
            miniCampos(u.linhas),
            el("div", { class: "info-tatica" },
              el("strong", {}, nome, marca(u.assinatura)),
              el("span", {}, balanco(u.jogos)),
              el("details", { class: "jogos-tatica" },
                el("summary", {}, "Ver jogos"),
                el("ul", {}, ...u.jogos.map((g) =>
                  el("li", {}, el("a", { href: `#/jogo/${g.game_id}` },
                    `${dataCurta(g.data)} · ${g.nome_adversario}${g.local === "fora" ? t(" (fora)") : ""} · ${g.golos_nossos}-${g.golos_adversario}${g.estado === "terminado" ? "" : t(" (a decorrer)")}`)))))),
            el("div", { class: "botoes-tatica" },
              botao("Carregar", "primario", () => {
                if (substituir(u.linhas, nome)) dialogoTaticas.close();
              }),
              guardadas.some((t) => assinatura(t.linhas) === u.assinatura) ? null : botao("Guardar", "secundario", () => abrirGuardar(u.linhas)))
          );
        })
      : [el("li", { class: "nota" }, "Ainda não há jogos in depth com o onze no campo.")])
  );
}
$("btn-plano-taticas").addEventListener("click", () => {
  desenharTaticas();
  dialogoTaticas.showModal();
});
dialogoTaticas.addEventListener("click", (e) => {
  if (e.target.closest("a")) dialogoTaticas.close();
});
