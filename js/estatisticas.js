// Estatísticas de cada jogador, calculadas a partir dos eventos de todos os jogos da equipa.

function vazio() {
  return {
    titular: 0, // jogos como titular
    suplente: 0, // jogos em que entrou como suplente
    naoUtilizado: 0, // jogos em que foi suplente e não entrou
    jogos: 0,
    minutos: 0,
    jogosComMinutos: 0, // jogos in depth terminados em que jogou (os únicos com minutos)
    golos: 0,
    golosPenalti: 0,
    assistencias: 0,
    remates: 0,
    rematesBaliza: 0, // inclui golos e penáltis marcados ou defendidos
    penaltisBatidos: 0,
    penaltisSofridos: 0,
    penaltisCometidos: 0,
    faltasCometidas: 0,
    faltasSofridas: 0,
    cantos: 0,
    amarelos: 0,
    vermelhos: 0,
    autogolos: 0,
  };
}

// eventos: linhas de listarEventosEquipa (ordenadas por jogo e pela ordem em que foram registados).
// Devolve Map id_jogador -> estatísticas.
export function estatisticasJogadores(eventos) {
  const est = new Map();
  const de = (id) => {
    if (id == null) return null;
    if (!est.has(id)) est.set(id, vazio());
    return est.get(id);
  };

  const porJogo = new Map();
  for (const ev of eventos) {
    if (!porJogo.has(ev.id_jogo)) porJogo.set(ev.id_jogo, []);
    porJogo.get(ev.id_jogo).push(ev);
  }

  for (const evs of porJogo.values()) {
    const titulares = new Set();
    const entraram = new Set();
    const suplentes = new Set();

    for (const ev of evs) {
      const p1 = ev.participante1;
      const p2 = ev.participante2;
      if (ev.equipa === "nossa") {
        switch (ev.tipo) {
          case "titular": if (p1 != null) titulares.add(p1); break;
          case "suplente": if (p1 != null) suplentes.add(p1); break;
          case "substituicao": if (p2 != null) entraram.add(p2); break;
          case "golo":
            if (de(p1)) { de(p1).golos++; de(p1).remates++; de(p1).rematesBaliza++; }
            if (de(p2)) de(p2).assistencias++;
            break;
          case "penalti":
            if (de(p1)) {
              de(p1).penaltisBatidos++;
              de(p1).remates++;
              if (ev.resultado === "golo" || ev.resultado === "defendido") de(p1).rematesBaliza++;
              if (ev.resultado === "golo") { de(p1).golos++; de(p1).golosPenalti++; }
            }
            if (de(p2)) de(p2).penaltisSofridos++;
            break;
          case "remate":
            if (de(p1)) {
              de(p1).remates++;
              if (ev.resultado === "baliza") de(p1).rematesBaliza++;
            }
            break;
          case "falta": if (de(p1)) de(p1).faltasCometidas++; break;
          case "canto": if (de(p1)) de(p1).cantos++; break;
          case "amarelo": if (de(p1)) de(p1).amarelos++; break;
          case "encarnado": if (de(p1)) de(p1).vermelhos++; break;
          case "autogolo": if (de(p1)) de(p1).autogolos++; break;
        }
      } else if (ev.equipa === "adversario") {
        // Nos eventos do adversário, participante2 é o nosso jogador que sofreu (falta) ou cometeu (penálti).
        if (ev.tipo === "falta" && de(p2)) de(p2).faltasSofridas++;
        if (ev.tipo === "penalti" && de(p2)) de(p2).penaltisCometidos++;
      }
    }

    for (const id of titulares) de(id).titular++;
    for (const id of entraram) if (!titulares.has(id)) de(id).suplente++;
    for (const id of suplentes) if (!entraram.has(id) && !titulares.has(id)) de(id).naoUtilizado++;
    for (const id of new Set([...titulares, ...entraram])) de(id).jogos++;

    // Minutos jogados: só nos jogos in depth terminados (a compensação não conta).
    const jogo = evs[0];
    if (jogo.modo === "detalhado" && jogo.estado === "terminado") {
      const fimEv = evs.find((e) => e.tipo === "fim_jogo");
      const fim = fimEv?.minuto ?? 2 * jogo.duracao_parte;
      const entrou = new Map(); // id -> minuto em que entrou
      const jogou = new Map(); // id -> minutos
      const sair = (id, minuto) => {
        if (!entrou.has(id)) return;
        const m = Math.max(0, Math.min(fim, minuto ?? fim) - entrou.get(id));
        jogou.set(id, (jogou.get(id) || 0) + m);
        entrou.delete(id);
      };
      for (const ev of evs) {
        if (ev.equipa !== "nossa") continue;
        if (ev.tipo === "titular" && ev.participante1 != null) entrou.set(ev.participante1, 0);
        else if (ev.tipo === "substituicao") {
          if (ev.participante1 != null) sair(ev.participante1, ev.minuto);
          if (ev.participante2 != null) entrou.set(ev.participante2, Math.min(fim, ev.minuto ?? fim));
        } else if (ev.tipo === "encarnado" && ev.participante1 != null) sair(ev.participante1, ev.minuto);
      }
      for (const id of [...entrou.keys()]) sair(id, fim);
      for (const [id, m] of jogou) {
        de(id).minutos += m;
        de(id).jogosComMinutos++;
      }
    }
  }
  return est;
}

export function estatisticasVazias() {
  return vazio();
}
