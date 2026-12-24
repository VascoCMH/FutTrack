// Página inicial: secção "A tua conta" e a janela para entrar, criar conta, confirmar o email,
// recuperar a palavra-passe e gerir a conta (nome, palavra-passe, sair, apagar).
import { el } from "./util.js";
import {
  nuvemDisponivel,
  sessaoAtual,
  aoMudarSessao,
  criarConta,
  entrar,
  sair,
  reenviarConfirmacao,
  pedirRecuperacao,
  confirmarCodigo,
  mudarPalavraPasse,
  lerPerfil,
  mudarNome,
  apagarConta,
  mensagemErro,
  tratarRegressoDoEmail,
} from "./nuvem.js";
import { iniciarSync, sincronizar, estadoSync, aoMudarSync, contaEntrou, contaSaiu, contaApagada, equipasSoNoAparelho, juntarEquipasAConta } from "./sync.js";
import { t, LOCALE } from "./i18n.js";

const MIN_PALAVRA_PASSE = 8;

const seccao = document.getElementById("conta-app");
const dialogo = document.getElementById("dialogo-conta");
const form = document.getElementById("form-conta");

let perfil = null; // { id, email, nome } quando há sessão
let emailPendente = ""; // email à espera de confirmação ou recuperação

// ---------- Botão redondo no topo da página inicial e o menu que abre ----------
// O círculo mostra a inicial do nome (ou um boneco, sem conta). O menu tem a conta (nome, email,
// estado da sincronização, "A minha conta" ou Entrar/Criar conta) e o idioma.

const btnPerfil = document.getElementById("btn-perfil");
const menuPerfil = document.getElementById("menu-perfil");
const iconeBoneco = btnPerfil.innerHTML;

function abrirMenu(abrir = menuPerfil.hidden) {
  menuPerfil.hidden = !abrir;
  btnPerfil.setAttribute("aria-expanded", String(abrir));
}
btnPerfil.addEventListener("click", () => abrirMenu());
document.addEventListener("click", (e) => {
  if (!menuPerfil.hidden && !e.target.closest(".perfil-app")) abrirMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !menuPerfil.hidden) {
    abrirMenu(false);
    btnPerfil.focus();
  }
});
window.addEventListener("hashchange", () => abrirMenu(false));

const inicialDe = (p) => (p.nome || p.email || "?").trim().charAt(0).toUpperCase();

function itemMenu(texto, icone, fn) {
  const b = el("button", { type: "button", class: "item-menu-perfil" });
  b.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="${icone}"/></svg>`;
  b.append(el("span", {}, t(texto)));
  b.addEventListener("click", () => {
    abrirMenu(false);
    fn();
  });
  return b;
}
const ICONE_CONTA = "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5Z";
const ICONE_ENTRAR = "M10 17l1.4-1.4-2.6-2.6H20v-2H8.8l2.6-2.6L10 7l-5 5 5 5Zm-6 4h8v-2H4V5h8V3H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2Z";
const ICONE_CRIAR = "M15 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6Zm9 4c-2.7 0-8 1.3-8 4v2h16v-2c0-2.7-5.3-4-8-4Z";

function desenharSeccao(aviso = null) {
  // Sem nuvem (ex.: sem configuração), o menu fica só com o idioma.
  if (!nuvemDisponivel()) {
    seccao.hidden = true;
    return;
  }
  seccao.hidden = false;
  const msg = el("p", { class: `msg-dados${aviso?.erro ? " erro" : ""}`, role: "status" }, aviso?.texto || "");
  let atencao = !!aviso;
  if (perfil) {
    const inicial = inicialDe(perfil);
    btnPerfil.replaceChildren(el("span", { class: "inicial-perfil" }, inicial));
    btnPerfil.classList.add("com-conta");
    const soAqui = equipasSoNoAparelho();
    atencao ||= soAqui.length > 0;
    const juntar = soAqui.length
      ? el(
          "div",
          { class: "juntar-conta" },
          el(
            "p",
            {},
            soAqui.length === 1
              ? `A equipa "${soAqui[0].nome_equipa}" está só neste aparelho.`
              : `${soAqui.length} equipas estão só neste aparelho (${soAqui.map((e) => e.nome_equipa).join(", ")}).`
          ),
          (() => {
            const b = el("button", { type: "button", class: "btn primario pequeno" }, soAqui.length === 1 ? "Juntar à conta" : "Juntar todas à conta");
            b.addEventListener("click", async () => {
              b.disabled = true;
              await juntarEquipasAConta(soAqui.map((e) => e.team_id));
              desenharSeccao({ texto: "A enviar as equipas para a tua conta…" });
            });
            return b;
          })()
        )
      : null;
    seccao.replaceChildren(
      el(
        "div",
        { class: "cabeca-perfil" },
        el("div", { class: "avatar-conta", "aria-hidden": "true" }, inicial),
        el("div", { class: "texto-dados" }, el("strong", {}, perfil.nome || "Sem nome"), el("p", {}, perfil.email))
      ),
      estadoSyncEl,
      ...[juntar, msg].filter(Boolean),
      itemMenu("A minha conta", ICONE_CONTA, () => abrir("gerir"))
    );
    mostrarEstadoSync(estadoSync());
  } else {
    btnPerfil.innerHTML = iconeBoneco;
    btnPerfil.classList.remove("com-conta");
    seccao.replaceChildren(
      el(
        "div",
        { class: "texto-dados" },
        el("strong", {}, "A tua conta"),
        el("p", {}, "Opcional. Com uma conta, as tuas equipas ficam em todos os teus aparelhos (e, em breve, podes partilhá-las com outros treinadores). Sem conta, tudo continua a funcionar só neste aparelho.")
      ),
      msg,
      itemMenu("Entrar", ICONE_ENTRAR, () => abrir("entrar")),
      itemMenu("Criar conta", ICONE_CRIAR, () => abrir("criar"))
    );
  }
  btnPerfil.classList.toggle("atencao", atencao || estadoSyncEl.classList.contains("erro"));
  if (aviso) abrirMenu(true);
}

async function atualizarPerfil(aviso) {
  try {
    perfil = (await sessaoAtual()) ? await lerPerfil() : null;
  } catch (e) {
    console.warn(e);
    const s = await sessaoAtual();
    perfil = s ? { id: s.user.id, email: s.user.email, nome: s.user.user_metadata?.nome || "" } : null;
  }
  desenharSeccao(aviso);
}

// ---------- Estado da sincronização ----------

const estadoSyncEl = el("p", { class: "estado-sync", role: "status" });
const hora = (d) => d.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });

function mostrarEstadoSync(e) {
  const pend = e.pendentes ? t(e.pendentes === 1 ? "{n} alteração por enviar" : "{n} alterações por enviar", { n: e.pendentes }) : "";
  let texto;
  estadoSyncEl.className = `estado-sync ${e.fase}`;
  if (e.fase === "a-sincronizar") texto = t("A sincronizar…");
  else if (e.fase === "sem-rede") texto = `${t("Sem internet")}${pend ? " · " + pend : ""}. ${t("Envio quando houver rede.")}`;
  else if (e.fase === "erro") texto = t("Não foi possível sincronizar: {x}", { x: e.erro });
  else if (e.quando) texto = t("Sincronizado às {x}", { x: hora(e.quando) }) + (pend ? " · " + pend : "");
  else texto = pend || t("Sincronização ligada.");
  const filhos = [texto];
  if (e.fase !== "a-sincronizar") {
    const b = el("button", { type: "button", class: "ligacao" }, e.fase === "erro" || e.fase === "sem-rede" ? "Tentar outra vez" : "Sincronizar agora");
    b.addEventListener("click", () => sincronizar());
    filhos.push(" ", b);
  }
  estadoSyncEl.replaceChildren(...filhos);
  btnPerfil.classList.toggle("atencao", e.fase === "erro" || equipasSoNoAparelho().length > 0);
}
aoMudarSync(mostrarEstadoSync);

// ---------- Janela ----------

const campo = (rotulo, props) => {
  const input = el("input", props);
  return [el("label", { class: "campo" }, el("span", {}, rotulo), input), input];
};
const ligacao = (texto, fn) => {
  const b = el("button", { type: "button", class: "ligacao" }, texto);
  b.addEventListener("click", fn);
  return b;
};

let aoSubmeter = null;
let erroEl = null;
let okEl = null;

function mostrarErro(texto) {
  erroEl.textContent = texto;
  erroEl.hidden = !texto;
  if (texto) okEl.hidden = true;
}
function mostrarOk(texto) {
  okEl.textContent = texto;
  okEl.hidden = !texto;
  if (texto) erroEl.hidden = true;
}

function montar(titulo, filhos, botao, enviar, extra = []) {
  erroEl = el("p", { class: "erro erro-conta", role: "alert", hidden: true });
  okEl = el("p", { class: "ok-conta", role: "status", hidden: true });
  const fechar = el("button", { type: "button", class: "btn secundario" }, "Fechar");
  fechar.addEventListener("click", () => dialogo.close());
  const acoes = el("div", { class: "acoes" }, fechar);
  if (botao) acoes.append(el("button", { type: "submit", class: "btn primario" }, botao));
  form.replaceChildren(el("h2", {}, titulo), ...filhos, erroEl, okEl, ...(extra.length ? [el("div", { class: "ligacoes-conta" }, ...extra)] : []), acoes);
  aoSubmeter = enviar;
  form.querySelector("input")?.focus();
}

async function ocupado(fn) {
  const botoes = form.querySelectorAll("button");
  botoes.forEach((b) => (b.disabled = true));
  mostrarErro("");
  try {
    await fn();
  } catch (e) {
    console.warn(e);
    mostrarErro(mensagemErro(e));
  } finally {
    botoes.forEach((b) => (b.disabled = false));
  }
}

const emailValido = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

const MODOS = {
  entrar() {
    const [lEmail, email] = campo("Email", { type: "email", autocomplete: "email", required: true, value: emailPendente });
    const [lPass, pass] = campo("Palavra-passe", { type: "password", autocomplete: "current-password", required: true });
    montar(
      "Entrar",
      [lEmail, lPass],
      "Entrar",
      () =>
        ocupado(async () => {
          emailPendente = email.value.trim();
          if (!emailValido(emailPendente) || !pass.value) return mostrarErro("Escreve o email e a palavra-passe.");
          try {
            await entrar(emailPendente, pass.value);
          } catch (e) {
            if (e.code === "email_not_confirmed") return abrir("confirmar", { aviso: mensagemErro(e) });
            throw e;
          }
          dialogo.close();
          await atualizarPerfil({ texto: "Entraste na tua conta." });
        }),
      [ligacao("Esqueci-me da palavra-passe", () => abrir("recuperar")), ligacao("Criar conta", () => abrir("criar"))]
    );
  },

  criar() {
    const [lNome, nome] = campo("O teu nome", { type: "text", autocomplete: "name", maxlength: "80", required: true, placeholder: "Ex.: João Silva" });
    const [lEmail, email] = campo("Email", { type: "email", autocomplete: "email", required: true, value: emailPendente });
    const [lPass, pass] = campo(`Palavra-passe (pelo menos ${MIN_PALAVRA_PASSE} caracteres)`, {
      type: "password",
      autocomplete: "new-password",
      minlength: String(MIN_PALAVRA_PASSE),
      required: true,
    });
    montar(
      "Criar conta",
      [lNome, lEmail, lPass, el("p", { class: "nota-conta" }, "Os teus dados ficam num servidor na União Europeia. Podes apagar a conta (e tudo o que é teu) quando quiseres.")],
      "Criar conta",
      () =>
        ocupado(async () => {
          emailPendente = email.value.trim();
          if (!nome.value.trim()) return mostrarErro("Escreve o teu nome.");
          if (!emailValido(emailPendente)) return mostrarErro("Escreve um email válido.");
          if (pass.value.length < MIN_PALAVRA_PASSE) return mostrarErro(`A palavra-passe tem de ter pelo menos ${MIN_PALAVRA_PASSE} caracteres.`);
          const r = await criarConta(nome.value.trim(), emailPendente, pass.value);
          if (r.confirmar) return abrir("confirmar");
          dialogo.close();
          await atualizarPerfil({ texto: "Conta criada." });
        }),
      [ligacao("Já tenho conta", () => abrir("entrar"))]
    );
  },

  confirmar({ aviso } = {}) {
    const [lCod, cod] = campo("Código do email", { type: "text", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "10" });
    montar(
      "Confirma o teu email",
      [
        el("p", {}, aviso || `Enviámos um email para ${emailPendente}. Carrega no link do email ou escreve aqui o código que lá vem.`),
        el("p", { class: "nota-conta" }, "Não chegou? Vê no spam, ou pede outro."),
        lCod,
      ],
      "Confirmar",
      () =>
        ocupado(async () => {
          if (!/^\d{6,10}$/.test(cod.value.replace(/\s/g, ""))) return mostrarErro("Escreve o código do email.");
          await confirmarCodigo(emailPendente, cod.value, "signup");
          dialogo.close();
          await atualizarPerfil({ texto: "Email confirmado. Entraste na tua conta." });
        }),
      [
        ligacao("Enviar outro email", () =>
          ocupado(async () => {
            await reenviarConfirmacao(emailPendente);
            mostrarOk("Enviámos outro email.");
          })
        ),
        ligacao("Já confirmei: entrar", () => abrir("entrar")),
      ]
    );
  },

  recuperar() {
    const [lEmail, email] = campo("Email da conta", { type: "email", autocomplete: "email", required: true, value: emailPendente });
    montar(
      "Recuperar a palavra-passe",
      [el("p", {}, "Enviamos-te um email com um link (e um código) para escolheres uma palavra-passe nova."), lEmail],
      "Enviar email",
      () =>
        ocupado(async () => {
          emailPendente = email.value.trim();
          if (!emailValido(emailPendente)) return mostrarErro("Escreve um email válido.");
          await pedirRecuperacao(emailPendente);
          abrir("recuperar-codigo");
        }),
      [ligacao("Voltar a entrar", () => abrir("entrar"))]
    );
  },

  "recuperar-codigo"() {
    const [lCod, cod] = campo("Código do email", { type: "text", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "10" });
    const [lPass, pass] = campo("Palavra-passe nova", { type: "password", autocomplete: "new-password", minlength: String(MIN_PALAVRA_PASSE) });
    montar(
      "Palavra-passe nova",
      [el("p", {}, `Se existir uma conta com ${emailPendente}, enviámos um email. Carrega no link do email ou escreve aqui o código e a palavra-passe nova.`), lCod, lPass],
      "Mudar palavra-passe",
      () =>
        ocupado(async () => {
          if (!/^\d{6,10}$/.test(cod.value.replace(/\s/g, ""))) return mostrarErro("Escreve o código do email.");
          if (pass.value.length < MIN_PALAVRA_PASSE) return mostrarErro(`A palavra-passe tem de ter pelo menos ${MIN_PALAVRA_PASSE} caracteres.`);
          await confirmarCodigo(emailPendente, cod.value, "recovery");
          await mudarPalavraPasse(pass.value);
          dialogo.close();
          await atualizarPerfil({ texto: "Palavra-passe mudada. Entraste na tua conta." });
        })
    );
  },

  // Depois de abrir o link de recuperação do email.
  nova() {
    const [lPass, pass] = campo("Palavra-passe nova", { type: "password", autocomplete: "new-password", minlength: String(MIN_PALAVRA_PASSE) });
    montar("Escolhe uma palavra-passe nova", [lPass], "Guardar", () =>
      ocupado(async () => {
        if (pass.value.length < MIN_PALAVRA_PASSE) return mostrarErro(`A palavra-passe tem de ter pelo menos ${MIN_PALAVRA_PASSE} caracteres.`);
        await mudarPalavraPasse(pass.value);
        dialogo.close();
        await atualizarPerfil({ texto: "Palavra-passe mudada." });
      })
    );
  },

  gerir() {
    const [lNome, nome] = campo("Nome", { type: "text", maxlength: "80", value: perfil?.nome || "" });
    const guardarNome = el("button", { type: "button", class: "btn secundario pequeno" }, "Guardar nome");
    guardarNome.addEventListener("click", () =>
      ocupado(async () => {
        if (!nome.value.trim()) return mostrarErro("Escreve o teu nome.");
        await mudarNome(nome.value.trim());
        await atualizarPerfil();
        mostrarOk("Nome guardado.");
      })
    );
    const [lPass, pass] = campo("Palavra-passe nova", { type: "password", autocomplete: "new-password", minlength: String(MIN_PALAVRA_PASSE) });
    const guardarPass = el("button", { type: "button", class: "btn secundario pequeno" }, "Mudar palavra-passe");
    guardarPass.addEventListener("click", () =>
      ocupado(async () => {
        if (pass.value.length < MIN_PALAVRA_PASSE) return mostrarErro(`A palavra-passe tem de ter pelo menos ${MIN_PALAVRA_PASSE} caracteres.`);
        await mudarPalavraPasse(pass.value);
        pass.value = "";
        mostrarOk("Palavra-passe mudada.");
      })
    );
    const btnSair = el("button", { type: "button", class: "btn secundario" }, "Sair da conta");
    btnSair.addEventListener("click", () =>
      ocupado(async () => {
        await sair();
        contaSaiu();
        dialogo.close();
        await atualizarPerfil({ texto: "Saíste da conta. Os dados deste aparelho continuam cá." });
      })
    );
    const btnApagar = el("button", { type: "button", class: "btn perigo" }, "Apagar conta");
    btnApagar.addEventListener("click", () =>
      ocupado(async () => {
        const resposta = prompt(
          "Apagar a conta apaga-a do servidor, com as equipas de que és dono (para todos os que as partilham).\n" +
            "Os dados guardados neste aparelho ficam cá.\n\nPara confirmar, escreve APAGAR."
        );
        if (resposta?.trim().toUpperCase() !== t("APAGAR@confirmar")) return;
        await apagarConta();
        contaApagada();
        dialogo.close();
        await atualizarPerfil({ texto: "A tua conta foi apagada." });
      })
    );
    montar(
      "A minha conta",
      [
        el("p", { class: "nota-conta" }, perfil?.email || ""),
        lNome,
        el("div", { class: "linha-botao-conta" }, guardarNome),
        lPass,
        el("div", { class: "linha-botao-conta" }, guardarPass),
        el("div", { class: "zona-sair-conta" }, btnSair, btnApagar),
      ],
      null,
      null
    );
  },
};

function abrir(modo, opcoes) {
  MODOS[modo](opcoes);
  if (!dialogo.open) dialogo.showModal();
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  aoSubmeter?.();
});

// ---------- Arranque ----------

export async function iniciarConta() {
  if (!nuvemDisponivel()) {
    seccao.hidden = true;
    return;
  }
  iniciarSync();
  aoMudarSessao((evento, sessao) => {
    if (evento === "PASSWORD_RECOVERY") abrir("nova");
    if (evento === "SIGNED_IN" && sessao?.user) {
      contaEntrou(sessao.user.id);
      sincronizar();
    }
    if (evento === "SIGNED_OUT") contaSaiu();
    if (evento === "SIGNED_OUT" || evento === "SIGNED_IN") atualizarPerfil();
  });
  // Equipas juntadas ou recebidas: a secção muda (ex.: deixa de haver equipas só no aparelho).
  window.addEventListener("futtrack:dados-remotos", () => perfil && desenharSeccao());
  let aviso = null;
  try {
    const r = await tratarRegressoDoEmail();
    if (r?.erro) aviso = { texto: r.erro, erro: true };
    else if (r?.entrou) aviso = { texto: "Email confirmado. Entraste na tua conta." };
    else if (r?.confirmado) aviso = { texto: "Email confirmado. Já podes entrar na tua conta." };
  } catch (e) {
    console.warn(e);
  }
  await atualizarPerfil(aviso);
  const s = await sessaoAtual();
  if (s?.user) {
    contaEntrou(s.user.id);
    sincronizar();
  }
}
