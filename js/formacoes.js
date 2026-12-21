// Formações: cada lugar é [posição, x, y].
//   x: comprimento do campo, de 0 (a nossa baliza) a 100 (a baliza do adversário); 50 é o meio-campo.
//   y: largura, de 0 (esquerda) a 100 (direita).

// Futebol de 11 (usadas também no Tactics board).
export const FORMACOES = {
  "4-3-3": [["GR", 5, 50], ["DE", 18, 14], ["DC", 16, 38], ["DC", 16, 62], ["DD", 18, 86],
            ["MC", 30, 30], ["MDC", 27, 50], ["MC", 30, 70], ["MOE", 42, 16], ["PL", 45, 50], ["MOD", 42, 84]],
  "4-4-2": [["GR", 5, 50], ["DE", 18, 14], ["DC", 16, 38], ["DC", 16, 62], ["DD", 18, 86],
            ["ME", 31, 14], ["MC", 29, 38], ["MC", 29, 62], ["MD", 31, 86], ["PL", 44, 38], ["PL", 44, 62]],
  "4-2-3-1": [["GR", 5, 50], ["DE", 18, 14], ["DC", 16, 38], ["DC", 16, 62], ["DD", 18, 86],
              ["MDC", 26, 38], ["MDC", 26, 62], ["MOE", 37, 16], ["MOC", 36, 50], ["MOD", 37, 84], ["PL", 45, 50]],
  "3-5-2": [["GR", 5, 50], ["DC", 16, 28], ["DC", 15, 50], ["DC", 16, 72], ["ALE", 28, 10],
            ["MC", 30, 36], ["MDC", 25, 50], ["MC", 30, 64], ["ALD", 28, 90], ["PL", 44, 38], ["PL", 44, 62]],
  "5-3-2": [["GR", 5, 50], ["ALE", 20, 10], ["DC", 16, 30], ["DC", 15, 50], ["DC", 16, 70], ["ALD", 20, 90],
            ["MC", 29, 30], ["MC", 28, 50], ["MC", 29, 70], ["PL", 44, 38], ["PL", 44, 62]],
};

// Formações para escolher o onze de um jogo, incluindo futebol de 9 e de 7 (camadas jovens).
export const FORMACOES_JOGO = {
  "Futebol de 11": FORMACOES,
  "Futebol de 9": {
    "3-3-2": [["GR", 5, 50], ["DE", 18, 20], ["DC", 16, 50], ["DD", 18, 80],
              ["ME", 31, 18], ["MC", 29, 50], ["MD", 31, 82], ["PL", 44, 36], ["PL", 44, 64]],
    "3-2-3": [["GR", 5, 50], ["DE", 18, 20], ["DC", 16, 50], ["DD", 18, 80],
              ["MC", 28, 36], ["MC", 28, 64], ["MOE", 40, 16], ["PL", 45, 50], ["MOD", 40, 84]],
    "4-3-1": [["GR", 5, 50], ["DE", 18, 14], ["DC", 16, 38], ["DC", 16, 62], ["DD", 18, 86],
              ["MC", 30, 26], ["MC", 28, 50], ["MC", 30, 74], ["PL", 44, 50]],
  },
  "Futebol de 7": {
    "2-3-1": [["GR", 5, 50], ["DC", 17, 32], ["DC", 17, 68],
              ["ME", 30, 16], ["MC", 28, 50], ["MD", 30, 84], ["PL", 43, 50]],
    "3-2-1": [["GR", 5, 50], ["DE", 18, 20], ["DC", 16, 50], ["DD", 18, 80],
              ["MC", 29, 34], ["MC", 29, 66], ["PL", 43, 50]],
    "3-1-2": [["GR", 5, 50], ["DE", 18, 20], ["DC", 16, 50], ["DD", 18, 80],
              ["MC", 28, 50], ["PL", 42, 32], ["PL", 42, 68]],
  },
};

export function lugaresFormacao(nome) {
  for (const grupo of Object.values(FORMACOES_JOGO)) if (grupo[nome]) return grupo[nome];
  return null;
}
