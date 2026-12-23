// Grelha para pôr jogadores nos 24 lugares do campo (como no Football Manager).
// Usada para escolher o onze de um jogo e na página Tática (com bola e sem bola).
//
// Escolhe-se um jogador na lista: cada lugar fica com a cor do nível dele nessa posição
// (cinzento onde não joga). Depois carrega-se no lugar. Num lugar ocupado, os dois trocam.
import { el, camisolaJogador } from "./util.js";
import { nomePosicao, NIVEIS, legendaNiveis } from "./posicoes.js";
import { nomeMostrado } from "./vista-plantel.js";
import { LUGARES, lugar as lugarNum } from "./lugares.js";
import { nivelNaPosicao } from "./campo-onze.js";
import { t } from "./i18n.js";

// opções:
//   campo, lista, dica, contagem: elementos onde desenhar
//   plantel(): jogadores que se podem escolher; equipa(): a equipa (para as cores)
//   max: máximo de jogadores no campo
//   podeEntrar(jogador): se um jogador que ainda não está no campo pode entrar (por omissão: há menos de max)
//   textos: { contagem(n, max), cheio, tirar, nenhum, vazio }
//   etiqueta(jogador): texto extra no botão da lista (ex.: "sem lugar")
//   aoMudar(ocupados): chamado depois de cada alteração
//   podeTirar: se aparece o botão para tirar um jogador do campo (por omissão: sim)
export function criarEscolhaOnze(opcoes) {
  const {
    campo, lista, dica, contagem,
    plantel, equipa,
    max = 11,
    podeEntrar = null,
    etiqueta = null,
    podeTirar = true,
    aoMudar = () => {},
  } = opcoes;
  const textos = {
    contagem: (n, m) => `${n}/${m} no onze`,
    cheio: "Já há 11 jogadores no onze. Tira um ou escolhe um lugar ocupado para trocar.",
    tirar: "Tirar do onze",
    nenhum: "Escolhe um jogador e depois o lugar no campo. As cores mostram onde ele joga melhor.",
    vazio: "O plantel está vazio.",
    ...opcoes.textos,
  };

  let ocupados = new Map(); // número do lugar -> jogador
  let sel = null; // jogador escolhido, à espera de um lugar

  const lugarDe = (id) => {
    for (const [num, j] of ocupados) if (j.id_jogador === id) return num;
    return null;
  };

  function mudou() {
    aoMudar(new Map(ocupados));
    desenhar();
  }

  function clicarLugar(l) {
    const ocupante = ocupados.get(l.num);
    if (sel) {
      const origem = lugarDe(sel.id_jogador);
      if (origem === l.num) {
        sel = null;
        desenhar();
        return;
      }
      const entra = !origem && !ocupante;
      if (entra && !(podeEntrar ? podeEntrar(sel) : ocupados.size < max)) {
        dica.textContent = textos.cheio;
        return;
      }
      // Se o jogador já estava noutro lugar, troca com quem lá estava.
      if (origem) {
        ocupados.delete(origem);
        if (ocupante) ocupados.set(origem, ocupante);
      }
      ocupados.set(l.num, sel);
      sel = null;
      mudou();
      return;
    }
    if (ocupante) {
      sel = ocupante; // escolher quem está no campo para o mudar de lugar
      desenhar();
    } else {
      dica.textContent = "Escolhe primeiro um jogador na lista.";
    }
  }

  function desenharCampo() {
    const grelha = el(
      "div",
      { class: `campo-grelha${sel ? " a-escolher" : ""}` },
      el("div", { class: "co-meio" }),
      el("div", { class: "co-circulo" }),
      el("div", { class: "co-area" }),
      el("div", { class: "co-pequena-area" }),
      el("div", { class: "co-baliza" })
    );
    const eq = equipa();
    for (const l of LUGARES) {
      const j = ocupados.get(l.num);
      const nivel = sel ? nivelNaPosicao(sel, l.pos) : null;
      const filhos = j
        ? [
            camisolaJogador(eq, j),
            el(
              "span",
              { class: "caixa-lugar" },
              el("span", { class: `faixa-pos nivel-${nivelNaPosicao(j, l.pos)}` }, l.pos),
              el("span", { class: "nome-lugar" }, nomeMostrado(j))
            ),
          ]
        : [el("span", { class: "caixa-lugar" }, el("span", { class: "mais-lugar" }, "+"))];
      const b = el(
        "button",
        {
          type: "button",
          class: `lugar-grelha${j ? " ocupado" : ""}${sel && j === sel ? " escolhido" : ""}`,
          "data-nivel": sel ? String(nivel) : "",
          "data-lugar": String(l.num),
          "--l": `${l.y}%`,
          "--t": `${l.top}%`,
          title: `${l.num} · ${t(nomePosicao(l.pos))}${j ? ": " + nomeMostrado(j) : ""}${sel ? ` · ${nomeMostrado(sel)}: ${t(nivel ? NIVEIS[nivel] : "não joga aqui")}` : ""}`,
          "aria-label": `${t(nomePosicao(l.pos))}${j ? ", " + nomeMostrado(j) : ", " + t("vazio")}`,
        },
        ...filhos
      );
      b.addEventListener("click", () => clicarLugar(l));
      grelha.append(b);
    }
    const legenda = legendaNiveis();
    legenda.append(el("span", { class: "item-legenda" }, el("span", { class: "ponto-legenda nivel-0" }), "Não joga"));
    campo.replaceChildren(grelha, legenda);
  }

  function desenhar() {
    desenharCampo();
    if (contagem) contagem.textContent = textos.contagem(ocupados.size, max);

    if (sel) {
      const noCampo = lugarDe(sel.id_jogador);
      const filhos = [
        noCampo
          ? t("{x}: carrega noutro lugar para o mudar (num lugar ocupado, trocam).", { x: nomeMostrado(sel) })
          : t("{x}: carrega no lugar do campo onde vai jogar.", { x: nomeMostrado(sel) }),
      ];
      if (noCampo && podeTirar) {
        const tirar = el("button", { type: "button", class: "btn secundario pequeno" }, textos.tirar);
        tirar.addEventListener("click", () => {
          ocupados.delete(noCampo);
          sel = null;
          mudou();
        });
        filhos.push(" ", tirar);
      }
      dica.replaceChildren(...filhos);
    } else {
      dica.textContent = textos.nenhum;
    }

    const jogadores = plantel();
    lista.replaceChildren(
      ...jogadores.map((j) => {
        const num = lugarDe(j.id_jogador);
        const extra = etiqueta ? etiqueta(j, num) : null;
        const b = el(
          "button",
          {
            type: "button",
            class: `chip-jogador${sel === j ? " escolhido" : ""}${num ? " no-onze" : ""}`,
            "aria-pressed": String(sel === j),
          },
          el("span", { class: "num-chip" }, j.numero ?? "–"),
          el("span", { class: "nome-chip" }, nomeMostrado(j)),
          num ? el("span", { class: "pos-chip" }, lugarNum(num).pos) : extra ? el("span", { class: "pos-chip aviso" }, extra) : null
        );
        b.addEventListener("click", () => {
          sel = sel === j ? null : j;
          desenhar();
        });
        return el("li", {}, b);
      })
    );
    if (!jogadores.length) lista.append(el("li", { class: "nota" }, textos.vazio));
  }

  return {
    // Map número do lugar -> jogador (cópia)
    ocupados: () => new Map(ocupados),
    definir(novos) {
      ocupados = new Map(novos);
      sel = null;
      desenhar();
    },
    limpar() {
      ocupados = new Map();
      sel = null;
      mudou();
    },
    desenhar,
  };
}
