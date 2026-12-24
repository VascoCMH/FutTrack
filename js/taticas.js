// Táticas: cada uma são até 11 lugares { com, sem, funcao }, onde com e sem são os lugares (1–24)
// com bola e sem bola. Os jogadores não fazem parte da tática.
//
// Duas táticas são iguais quando têm os mesmos pares com → sem (o extremo que passa a ponta de
// lança não é o mesmo que o médio ofensivo que passa a ponta de lança). As funções não contam.
import { LUGARES, lugar as lugarNum } from "./lugares.js";
import { t } from "./i18n.js";

// Texto que identifica uma tática (igual para táticas iguais).
export function assinatura(linhas) {
  return linhas
    .filter((l) => l.com != null)
    .map((l) => [l.com, l.sem ?? l.com])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(([c, s]) => `${c}>${s}`)
    .join(",");
}

// Linhas do campo, de trás para a frente (sem o guarda-redes): defesas, alas/MDC, médios, MO, PL.
const LINHA_DO_LUGAR = (num) => (num >= 24 ? null : num >= 19 ? 0 : num >= 14 ? 1 : num >= 9 ? 2 : num >= 4 ? 3 : 4);

// Desenho de uma fase, ex.: "4-3-3" (conta os jogadores em cada linha ocupada).
export function desenho(nums) {
  const contas = [0, 0, 0, 0, 0];
  for (const n of nums) {
    const l = LINHA_DO_LUGAR(n);
    if (l != null) contas[l]++;
  }
  const r = contas.filter((c) => c > 0);
  return r.length ? r.join("-") : "—";
}

// Nome a mostrar: o da tática guardada igual (se houver), senão o desenho com e sem bola.
//   guardadas: [{ nome, linhas }]
export function nomeTatica(linhas, guardadas = []) {
  const a = assinatura(linhas);
  const igual = guardadas.find((t) => assinatura(t.linhas) === a);
  if (igual) return igual.nome;
  return descricao(linhas);
}

export function descricao(linhas) {
  const com = desenho(linhas.map((l) => l.com));
  const sem = desenho(linhas.map((l) => l.sem ?? l.com));
  return com === sem ? com : t("{x} · sem bola {y}", { x: com, y: sem });
}

// Põe uma tática (sem jogadores) numa equipa.
//   modelo: [{ com, sem, funcao }]; atuais: [{ id_jogador, com, sem }] (quem está agora na tática);
//   plantel: jogadores da equipa (com posicoes), para preencher lugares que fiquem vazios;
//   nivel(jogador, pos): nível do jogador numa posição.
// Quem já estava num lugar com bola que existe na tática nova fica lá; os outros vão para os lugares
// livres mais perto do que ocupavam; os lugares que sobrarem levam os melhores do plantel para eles.
// Devolve [{ id_jogador, com, sem, funcao }].
export function aplicarModelo(modelo, atuais, plantel, nivel) {
  const livres = modelo.filter((m) => m.com != null).map((m) => ({ ...m }));
  const r = [];
  const tirar = (m) => livres.splice(livres.indexOf(m), 1);
  const usados = new Set();
  const restantes = [];
  for (const a of atuais) {
    const m = livres.find((x) => x.com === a.com);
    if (m) {
      tirar(m);
      r.push({ id_jogador: a.id_jogador, com: m.com, sem: m.sem ?? m.com, funcao: m.funcao || null });
      usados.add(a.id_jogador);
    } else restantes.push(a);
  }
  const dist = (n1, n2) => {
    const a = lugarNum(n1), b = lugarNum(n2);
    return (a.x - b.x) ** 2 + ((a.y - b.y) * 0.65) ** 2 + (a.pos === b.pos ? 0 : 50);
  };
  for (const a of restantes) {
    if (!livres.length) break;
    const m = livres.reduce((melhor, x) => (dist(a.com ?? 10, x.com) < dist(a.com ?? 10, melhor.com) ? x : melhor));
    tirar(m);
    r.push({ id_jogador: a.id_jogador, com: m.com, sem: m.sem ?? m.com, funcao: m.funcao || null });
    usados.add(a.id_jogador);
  }
  // Lugares ainda vazios: o jogador do plantel com melhor nível nessa posição (os guarda-redes primeiro).
  for (const m of [...livres].sort((x, y) => (y.com === 24) - (x.com === 24))) {
    const pos = lugarNum(m.com).pos;
    let melhor = null;
    for (const j of plantel) {
      if (usados.has(j.id_jogador)) continue;
      const n = nivel(j, pos);
      if (n > 0 && (!melhor || n > melhor.n)) melhor = { j, n };
    }
    if (!melhor) continue;
    usados.add(melhor.j.id_jogador);
    r.push({ id_jogador: melhor.j.id_jogador, com: m.com, sem: m.sem ?? m.com, funcao: m.funcao || null });
  }
  return r;
}

export const TOTAL = LUGARES.length;
