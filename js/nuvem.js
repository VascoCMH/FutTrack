// Ligação ao Supabase: conta (criar, entrar, sair, recuperar a palavra-passe, apagar).
// A sincronização dos dados vem numa fase seguinte; por agora a conta só identifica quem usa a app.
//
// O URL e a chave "publishable" são públicos por natureza: quem protege os dados são as
// regras de acesso de supabase/esquema.sql.
export const SUPABASE_URL = "https://zyncwsqfrfeojygregfo.supabase.co";
export const SUPABASE_CHAVE = "sb_publishable_bkLh30sMpBzhvs1eYXV_8w_9DOrUba7";

let cliente = null;

export function nuvemDisponivel() {
  return typeof window.supabase?.createClient === "function";
}

export function sb() {
  if (!cliente) {
    if (!nuvemDisponivel()) throw new Error("A biblioteca do Supabase não foi carregada.");
    cliente = window.supabase.createClient(SUPABASE_URL, SUPABASE_CHAVE, {
      auth: {
        flowType: "pkce", // links dos emails voltam com ?code=…, que não choca com as rotas #/…
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: "futtrack-sessao",
      },
    });
  }
  return cliente;
}

// Para onde voltam os links dos emails. No browser, esta mesma página; nas apps não há
// endereço que o browser abra, por isso fica o "Site URL" do projeto (e usa-se o código do email).
function voltarPara() {
  return location.protocol.startsWith("http") ? location.origin + location.pathname : undefined;
}

// ---------- Erros em português ----------

const MENSAGENS = {
  invalid_credentials: "Email ou palavra-passe errados.",
  email_not_confirmed: "Ainda não confirmaste o email. Abre o email que te enviámos (ou escreve o código).",
  user_already_exists: "Já existe uma conta com este email. Entra ou recupera a palavra-passe.",
  email_exists: "Já existe uma conta com este email. Entra ou recupera a palavra-passe.",
  weak_password: "A palavra-passe é fraca: usa pelo menos 8 caracteres, com letras e números.",
  same_password: "A nova palavra-passe tem de ser diferente da atual.",
  over_email_send_rate_limit: "Foram enviados demasiados emails. Espera um pouco e tenta outra vez.",
  over_request_rate_limit: "Demasiadas tentativas. Espera um minuto e tenta outra vez.",
  otp_expired: "O código está errado ou já expirou. Pede outro.",
  validation_failed: "Confirma o email e a palavra-passe.",
  email_address_invalid: "Este email não é válido.",
  signup_disabled: "Não é possível criar contas neste momento.",
  user_not_found: "Não existe nenhuma conta com este email.",
};

export function mensagemErro(e) {
  if (!e) return "";
  if (e.name === "AuthRetryableFetchError" || /fetch|network|Load failed/i.test(e.message || ""))
    return "Sem ligação à internet. Tenta outra vez quando tiveres rede.";
  if (MENSAGENS[e.code]) return MENSAGENS[e.code];
  if (/password should be at least|password.*characters/i.test(e.message || "")) return MENSAGENS.weak_password;
  if (/invalid.*email|unable to validate email/i.test(e.message || "")) return MENSAGENS.email_address_invalid;
  return e.message || "Ocorreu um erro. Tenta outra vez.";
}

function verificar({ data, error }) {
  if (error) throw error;
  return data;
}

// ---------- Conta ----------

export async function sessaoAtual() {
  if (!nuvemDisponivel()) return null;
  const { data } = await sb().auth.getSession();
  return data.session;
}

export function aoMudarSessao(fn) {
  if (!nuvemDisponivel()) return;
  sb().auth.onAuthStateChange((evento, sessao) => setTimeout(() => fn(evento, sessao), 0));
}

export async function criarConta(nome, email, palavraPasse) {
  const data = verificar(
    await sb().auth.signUp({ email, password: palavraPasse, options: { data: { nome }, emailRedirectTo: voltarPara() } })
  );
  // O Supabase não diz se o email já existe (para não revelar contas): devolve um utilizador sem identidades.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw { code: "user_already_exists" };
  }
  return { confirmar: !data.session };
}

export async function entrar(email, palavraPasse) {
  return verificar(await sb().auth.signInWithPassword({ email, password: palavraPasse }));
}

export async function sair() {
  await sb().auth.signOut({ scope: "local" });
}

export async function reenviarConfirmacao(email) {
  verificar(await sb().auth.resend({ type: "signup", email, options: { emailRedirectTo: voltarPara() } }));
}

export async function pedirRecuperacao(email) {
  verificar(await sb().auth.resetPasswordForEmail(email, { redirectTo: voltarPara() }));
}

// Código que vem no email: tipo "signup" (confirmar a conta) ou "recovery" (recuperar a palavra-passe).
export async function confirmarCodigo(email, codigo, tipo) {
  return verificar(await sb().auth.verifyOtp({ email, token: codigo.replace(/\s/g, ""), type: tipo }));
}

export async function mudarPalavraPasse(palavraPasse) {
  verificar(await sb().auth.updateUser({ password: palavraPasse }));
}

export async function lerPerfil() {
  const s = await sessaoAtual();
  if (!s) return null;
  const { data, error } = await sb().from("perfis").select("nome").eq("id", s.user.id).maybeSingle();
  if (error) throw error;
  return { id: s.user.id, email: s.user.email, nome: data?.nome || s.user.user_metadata?.nome || "" };
}

export async function mudarNome(nome) {
  const s = await sessaoAtual();
  verificar(await sb().from("perfis").update({ nome }).eq("id", s.user.id));
  await sb().auth.updateUser({ data: { nome } });
}

// Apaga do Storage todas as imagens de uma equipa (pasta <uid da equipa>/).
export async function apagarPasta(teamUid) {
  const balde = sb().storage.from("imagens");
  for (;;) {
    const { data, error } = await balde.list(teamUid, { limit: 1000 });
    if (error) throw error;
    if (!data?.length) return;
    const { error: e2 } = await balde.remove(data.map((f) => `${teamUid}/${f.name}`));
    if (e2) throw e2;
    if (data.length < 1000) return;
  }
}

export async function apagarConta() {
  // Primeiro as imagens das equipas de que se é dono (a base de dados não pode apagar ficheiros do Storage).
  const s = await sessaoAtual();
  if (s) {
    const { data } = await sb().from("membros").select("team_id").eq("user_id", s.user.id).eq("papel", "dono");
    for (const { team_id } of data || []) await apagarPasta(team_id).catch((e) => console.warn("Imagens:", e));
  }
  verificar(await sb().rpc("apagar_conta"));
  await sb().auth.signOut({ scope: "local" });
}

// Depois de abrir um link de um email (?code=… ou ?error=…): troca o código pela sessão
// e limpa o endereço. Devolve o que aconteceu, para a página avisar.
export async function tratarRegressoDoEmail() {
  const q = new URLSearchParams(location.search);
  const h = new URLSearchParams(location.hash.startsWith("#/") ? "" : location.hash.slice(1));
  const erro = q.get("error_description") || h.get("error_description");
  const tinhaCodigo = q.has("code");
  if (!erro && !tinhaCodigo) return null;
  let resultado;
  if (erro) {
    resultado = { erro: /expired|invalid/i.test(erro) ? "O link do email já expirou ou já foi usado. Pede outro." : erro };
  } else {
    // O supabase-js troca o código sozinho ao arrancar; espera-se por isso.
    const s = await sessaoAtual();
    resultado = s ? { entrou: true } : { confirmado: true };
  }
  history.replaceState(null, "", location.pathname + (location.hash.startsWith("#/") ? location.hash : "#/"));
  return resultado;
}
