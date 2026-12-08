import { bootApp } from "../boot.js";
import { SESSION_KEY } from "../config.js";
import { AUTOBACKUP_KEY, CORE_KEY, SESSION_IDLE_DAYS, STORAGE_KEY } from "../data/constants.js";
import { getTabFromHash } from "../router.js";
import { persistOnHide } from "../persistence.js";
import { store } from "../store.js";
import { showToast } from "../ui/toast.js";
import { renderLogin } from "../views/login-view.js";
import { renderOverlay } from "../views/overlays/overlay-manager.js";
import { accountOf, localProfiles, profileDisplayName, rememberAccount, suggestProfile, usernameForEmail, usernameFromEmail } from "./account.js";
import { hasPin, isValidPin, resetPinFails, verifyPin } from "./pin.js";
import { authErrorMessage, GESTOR_INICIAL, isEmail, loadProvider } from "./provider.js";

export function migrateUserDataIfNeeded(username) {
  try {
    const newKey = `${STORAGE_KEY}:${username}`;
    const newAb = `${AUTOBACKUP_KEY}:${username}`;
    if (window.localStorage.getItem(newKey) == null) {
      const old = window.localStorage.getItem(STORAGE_KEY);
      if (old != null) window.localStorage.setItem(newKey, old);
    }
    if (window.localStorage.getItem(newAb) == null) {
      const oldAb = window.localStorage.getItem(AUTOBACKUP_KEY);
      if (oldAb != null) window.localStorage.setItem(newAb, oldAb);
    }
  } catch (e) {}
}

const LAST_USER_KEY = "gym-last-user";

// Só o e-mail fica guardado (a senha nunca é gravada pelo app — quem guarda a senha
// é o gerenciador de senhas do navegador/iCloud Keychain). Valores antigos (apelido,
// antes da v10.5) são ignorados.
export function readRememberedUser() {
  try {
    const v = window.localStorage.getItem(LAST_USER_KEY) || "";
    return isEmail(v) ? v : "";
  } catch (e) {}
  return "";
}

function rememberUser(username, keep) {
  try {
    if (keep) window.localStorage.setItem(LAST_USER_KEY, username);
    else window.localStorage.removeItem(LAST_USER_KEY);
  } catch (e) {}
}

// Pede ao navegador para salvar a credencial (Chrome/Edge/Android). No Safari
// o salvamento vem do <form> da tela de login.
function storeCredential(user, password) {
  try {
    if (window.PasswordCredential && navigator.credentials && navigator.credentials.store) {
      const cred = new window.PasswordCredential({ id: user.email || user.username, password, name: user.name || user.username });
      navigator.credentials.store(cred).catch(() => {});
    }
  } catch (e) {}
}

const DAY_MS = 24 * 60 * 60 * 1000;
const TOUCH_EVERY_MS = 10 * 60 * 1000;
const idleDaysKey = (username) => `gym-idle-days:${String(username || "").toLowerCase()}`;

/* Prazo de inatividade (dias) — preferência do aparelho, por usuário. Fica fora
   de store.data para poder ser lida antes de carregar os dados. */
export function readIdleDays(username) {
  try {
    const n = parseInt(window.localStorage.getItem(idleDaysKey(username)), 10);
    if (n >= 1 && n <= 365) return n;
  } catch (e) {}
  return SESSION_IDLE_DAYS;
}

export function writeIdleDays(username, days) {
  try {
    window.localStorage.setItem(idleDaysKey(username), String(days));
  } catch (e) {}
}

function readRawSession() {
  try {
    const local = window.localStorage.getItem(SESSION_KEY);
    if (local) return { raw: local, area: "local" };
    const sess = window.sessionStorage.getItem(SESSION_KEY);
    if (sess) return { raw: sess, area: "session" };
  } catch (e) {}
  return null;
}

/* Treino em andamento (activeSession.state diferente de "idle"): vale o estado
   em memória e, no boot (dados ainda não carregados), o JSON salvo. */
export function hasActiveWorkout(username) {
  const active = (st) => typeof st === "string" && st !== "idle";
  try {
    if (store.currentUser && (!username || store.currentUser.username === username) && store.data.activeSession && active(store.data.activeSession.state))
      return true;
  } catch (e) {}
  try {
    // núcleo (v8.6) tem prioridade: a cópia antiga fica com activeSession desatualizado
    const raw = username ? window.localStorage.getItem(`${CORE_KEY}:${username}`) || window.localStorage.getItem(`${STORAGE_KEY}:${username}`) : null;
    const d = raw ? JSON.parse(raw) : null;
    return !!(d && d.activeSession && active(d.activeSession.state));
  } catch (e) {}
  return false;
}

/* Registro v2: { v, username, name, lastOpenAt }. Registros da v8.1 (loginDay)
   são aceitos: o dia do login vira o "último acesso". */
function lastOpenOf(s) {
  const n = Number(s.lastOpenAt);
  if (Number.isFinite(n) && n > 0) return n;
  const t = s.loginDay ? new Date(`${s.loginDay}T00:00:00`).getTime() : NaN;
  return Number.isFinite(t) ? t : Date.now();
}

/* Marca "abri o app agora". Regrava no mesmo lugar (local/session) em que a
   sessão já estava; sem `force`, no máximo a cada 10 min. */
export function touchSession(force) {
  const cur = readRawSession();
  if (!cur) return;
  try {
    const s = JSON.parse(cur.raw);
    if (!s || !s.username) return;
    const last = lastOpenOf(s);
    if (!force && s.v === 2 && Date.now() - last < TOUCH_EVERY_MS) return;
    const store_ = cur.area === "local" ? window.localStorage : window.sessionStorage;
    store_.setItem(SESSION_KEY, JSON.stringify({ ...s, v: 2, lastOpenAt: Date.now() }));
  } catch (e) {}
}

/* A sessão NÃO expira na virada do dia. Só expira depois de N dias sem abrir o
   app — e nunca com um treino ativo (nesse caso segue valendo e é renovada). */
export function readSession() {
  const cur = readRawSession();
  if (!cur) return null;
  try {
    const s = JSON.parse(cur.raw);
    if (!s || !s.username) return null;
    const expired = Date.now() - lastOpenOf(s) > readIdleDays(s.username) * DAY_MS;
    if (expired) {
      if (!hasActiveWorkout(s.username)) {
        clearSession();
        return null;
      }
      touchSession(true);
    }
    const user = { username: s.username, name: s.name || s.username };
    // v10.5: sessões abertas pelo login por e-mail trazem a conta; as antigas (apelido) não
    if (s.uid) Object.assign(user, { uid: s.uid, email: s.email || "", role: s.role === "gestor" ? "gestor" : "aluno", roles: s.roles || { aluno: true } });
    return user;
  } catch (e) {}
  return null;
}

export function writeSession(user, keep) {
  const raw = JSON.stringify({
    v: 2,
    username: user.username,
    name: user.name,
    uid: user.uid || undefined,
    email: user.email || undefined,
    role: user.role || undefined,
    roles: user.roles || undefined,
    lastOpenAt: Date.now()
  });
  try {
    if (keep) {
      window.localStorage.setItem(SESSION_KEY, raw);
      window.sessionStorage.removeItem(SESSION_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_KEY, raw);
      window.localStorage.removeItem(SESSION_KEY);
    }
  } catch (e) {}
}

export function clearSession() {
  try {
    window.localStorage.removeItem(SESSION_KEY);
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch (e) {}
}

export function enforceSessionExpiry() {
  if (!store.currentUser) return;
  // nunca derruba o app para o login com um treino ativo
  if (hasActiveWorkout(store.currentUser.username)) return;
  const still = readSession();
  if (!still) {
    store.currentUser = null;
    store.overlay = null;
    renderOverlay(); // fecha o painel aberto e tira o inert do fundo, senão o login ficaria inerte
    try {
      window.location.hash = "";
    } catch (e) {}
    renderLogin();
    showToast("Sua sessão expirou — faça login de novo.");
  }
}

async function finishLogin(user, keep, password) {
  migrateUserDataIfNeeded(user.username);
  if (user.uid && user.role !== "gestor") rememberAccount(user.username, user.uid, user.email, user.roles);
  if (password) resetPinFails(user.username); // entrou com a senha: destrava o PIN
  store.currentUser = user;
  writeSession(user, keep);
  rememberUser(user.email || "", keep);
  if (password && keep) storeCredential(user, password);
  store.authError = "";
  store.authInfo = "";
  store.loginUser = "";
  store.loginMode = null;
  store.linkPending = null;
  store.rolePending = null;
  store.activeTab = getTabFromHash() || "inicio";
  await bootApp();
  if (user.uid && user.role !== "gestor") offerCloudRestoreIfEmpty(); // aparelho novo: oferece trazer o backup da conta
}

const loginFail = (msg) => {
  store.authBusy = false;
  store.authError = msg;
  renderLogin();
};

/* Login por e-mail e senha (Firebase). Depois descobre QUAL perfil do aparelho é
   desta conta: o salvo na nuvem, o já vinculado aqui, ou pergunta (primeira vez). */
export async function doLogin(email, password, keep) {
  email = String(email || "").trim();
  store.authBusy = true;
  store.authError = "";
  store.authInfo = "";
  store.loginUser = email;
  renderLogin();
  if (!isEmail(email)) return loginFail("Digite um e-mail válido.");
  if (!password) return loginFail("Digite sua senha.");
  let p, fb;
  try {
    p = await loadProvider();
    fb = await p.signIn(email, password, keep);
  } catch (e) {
    return loginFail(authErrorMessage(e));
  }
  let access;
  try {
    access = await resolveAccess(p, fb);
  } catch (e) {
    p.signOut().catch(() => {});
    return loginFail(authErrorMessage(e));
  }
  store.authBusy = false;
  const roles = { aluno: !!access.aluno, gestor: !!access.gestor };
  if (roles.aluno && roles.gestor) {
    // v10.6: conta com os dois papéis → pergunta como quer entrar
    store.rolePending = { fb, keep, password, roles };
    return renderLogin();
  }
  return enterAs(roles.gestor ? "gestor" : "aluno", { fb, keep, password, roles });
}

/* Confere a liberação da conta (acessos/{e-mail}). O primeiro gestor (GESTOR_INICIAL) se libera sozinho. */
async function resolveAccess(p, fb) {
  const email = String(fb.email || "").toLowerCase();
  let acc = await p.getAccess(email);
  if (!acc && email === GESTOR_INICIAL) {
    acc = {
      nome: profileDisplayName(usernameForEmail(email) || "") || email.split("@")[0],
      aluno: true,
      gestor: true,
      bloqueado: false,
      uid: fb.uid,
      criadoEm: new Date().toISOString()
    };
    await p.setAccess(email, acc);
  }
  if (!acc || (!acc.aluno && !acc.gestor)) throw Object.assign(new Error("sem acesso"), { code: "app/no-access" });
  if (acc.bloqueado) throw Object.assign(new Error("bloqueado"), { code: "app/blocked" });
  if (!acc.uid) {
    await p.claimAccess(email, fb.uid); // 1º login de uma conta liberada pelo gestor
    acc.uid = fb.uid;
  } else if (acc.uid !== fb.uid) throw Object.assign(new Error("outra conta"), { code: "app/no-access" });
  return acc;
}

/* Tela "Entrar como Aluno / Gestor". */
export function chooseRole(role) {
  const rp = store.rolePending;
  if (!rp) return;
  store.rolePending = null;
  return enterAs(role, rp);
}

const GESTOR_USERNAME = "__gestor__"; // perfil técnico do modo gestor (sem treinos; fora da lista de perfis)

async function enterAs(role, { fb, keep, password, roles }) {
  if (role === "gestor") {
    const user = { username: GESTOR_USERNAME, name: "Gestor", uid: fb.uid, email: fb.email, role: "gestor", roles };
    return finishLogin(user, keep, password);
  }
  let p,
    profile = null;
  try {
    p = await loadProvider();
    profile = await p.getProfile(fb.uid);
  } catch (e) {}
  const known = (profile && profile.username) || usernameForEmail(fb.email);
  if (known) {
    const user = { username: known, name: (profile && profile.name) || profileDisplayName(known), uid: fb.uid, email: fb.email, role: "aluno", roles };
    if (!profile && p) p.setProfile(fb.uid, { username: user.username, name: user.name, email: fb.email }).catch(() => {});
    return finishLogin(user, keep, password);
  }
  const profiles = localProfiles();
  if (!profiles.length) return completeLink(usernameFromEmail(fb.email), { fb, keep, password, roles });
  // primeira vez com treinos já salvos neste aparelho: pergunta de quem são
  store.linkPending = { fb, keep, password, roles, options: profiles, suggested: suggestProfile(fb.email, profiles) };
  renderLogin();
}

/* Trocar de papel sem sair da conta (botões "Entrar como gestor/aluno"). */
export async function switchRole(role) {
  const u = store.currentUser;
  if (!u || !u.uid || !u.roles || !u.roles[role]) return;
  persistOnHide();
  const cur = readRawSession();
  const keep = !cur || cur.area === "local";
  store.currentUser = null;
  store.perfilOpen = false;
  store.dadosBackupOpen = false;
  store.ajustesSection = null;
  store.overlay = null;
  renderOverlay();
  try {
    window.location.hash = "";
  } catch (e) {}
  await enterAs(role, { fb: { uid: u.uid, email: u.email }, keep, password: null, roles: u.roles });
}

/* Conclui o vínculo escolhido na tela "Seus treinos neste aparelho". choice: username ou null (começar do zero). */
export async function completeLink(choice, pending = store.linkPending) {
  if (!pending) return;
  const { fb, keep, password, roles } = pending;
  const username = choice || usernameFromEmail(fb.email, localProfiles());
  const user = { username, name: profileDisplayName(username), uid: fb.uid, email: fb.email, role: "aluno", roles: roles || { aluno: true } };
  try {
    const p = await loadProvider();
    await p.setProfile(fb.uid, { username, name: user.name, email: fb.email });
  } catch (e) {} // sem Firestore agora: o vínculo local vale e a nuvem é gravada no próximo login
  return finishLogin(user, keep, password);
}

/* Login com PIN (só neste aparelho). A conta continua conectada enquanto houver PIN
   (sair com PIN ativo só "tranca" o app), então o backup na conta segue valendo. */
export async function doLoginPin(identifier, pin, keep) {
  store.authBusy = true;
  store.authError = "";
  store.loginUser = identifier;
  renderLogin();
  const username = usernameForEmail(identifier) || String(identifier || "").trim();
  if (!isValidPin(pin)) return loginFail("Digite os 4 dígitos do PIN.");
  const r = await verifyPin(username, pin);
  if (!r.ok) {
    if (r.locked) {
      store.loginMode = "password";
      return loginFail("PIN bloqueado por erros seguidos. Entre com a senha.");
    }
    return loginFail(r.error ? "Não foi possível verificar o PIN neste navegador." : `PIN incorreto. ${r.left} tentativa(s) restante(s).`);
  }
  const acc = accountOf(r.rec.username);
  const user = { username: r.rec.username, name: r.rec.name || profileDisplayName(r.rec.username) };
  if (acc && acc.uid) Object.assign(user, { uid: acc.uid, email: acc.email || "", role: "aluno", roles: acc.roles || { aluno: true } });
  store.authBusy = false;
  await finishLogin(user, keep, null);
}

/* "Esqueci minha senha": o Firebase manda um link por e-mail que abre a tela de nova senha do app. */
export async function doSendReset(email) {
  email = String(email || "").trim();
  if (!isEmail(email)) {
    store.authError = "Digite seu e-mail no campo acima e toque de novo em “Esqueci minha senha”.";
    renderLogin();
    return;
  }
  store.authBusy = true;
  store.authError = "";
  renderLogin();
  try {
    const p = await loadProvider();
    await p.sendReset(email, appUrl());
    store.authInfo = `Se existir uma conta com ${email}, enviamos um link para criar uma nova senha. Confira também a caixa de spam.`;
  } catch (e) {
    store.authError = authErrorMessage(e);
  }
  store.authBusy = false;
  renderLogin();
}

/* Endereço do app (sem ?mode=… nem #aba) — destino do link do e-mail. */
export function appUrl() {
  try {
    return window.location.origin + window.location.pathname;
  } catch (e) {
    return "";
  }
}

export function doLogout() {
  const user = store.currentUser;
  persistOnHide(); // grava o núcleo e inicia o flush das sessões antes de trocar de usuário
  clearSession();
  // sem PIN, sair desconecta a conta; com PIN, só tranca (o PIN volta a abrir sem senha)
  if (user && user.uid && !hasPin(user.username))
    loadProvider()
      .then((p) => p.signOut())
      .catch(() => {});
  store.currentUser = null;
  store.authError = "";
  store.overlay = null;
  // o próximo login começa do Início, não na subtela em que se saiu (Perfil, Ajustes…)
  store.perfilOpen = false;
  store.dadosBackupOpen = false;
  store.ajustesSection = null;
  store.treinosView = "list";
  renderOverlay();
  try {
    window.location.hash = "";
  } catch (e) {}
  renderLogin();
}

/* Aparelho sem treinos + backup na conta: oferece restaurar (mesma escolha do importar). */
async function offerCloudRestoreIfEmpty() {
  try {
    const hasSessions = Object.keys(store.data.sessions || {}).length > 0;
    if (hasSessions) return;
    const { fetchAccountBackup } = await import("../backup/account-backup.js");
    const got = await fetchAccountBackup({ quiet: true });
    if (!got) return;
    const { openImportChoice } = await import("../views/overlays/overlay-manager.js");
    openImportChoice(got.parsed);
    showToast("Encontramos o backup da sua conta");
  } catch (e) {}
}

/* Ao abrir o app (com internet): confere se a liberação continua valendo. Bloqueado ou sem o
   papel em uso → sai. Sem conexão ou erro, não faz nada (o app segue offline). */
export async function verifyAccessInBackground() {
  const u = store.currentUser;
  if (!u || !u.uid || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
  try {
    const p = await loadProvider();
    const fb = await p.currentUser();
    if (!fb || fb.uid !== u.uid) return;
    const acc = await p.getAccess(u.email);
    if (store.currentUser !== u) return;
    const lost = !acc || acc.bloqueado || !acc[u.role || "aluno"];
    if (lost) {
      doLogout();
      store.authError = acc && acc.bloqueado ? authErrorMessage({ code: "app/blocked" }) : authErrorMessage({ code: "app/no-access" });
      renderLogin();
      return;
    }
    const roles = { aluno: !!acc.aluno, gestor: !!acc.gestor };
    if (JSON.stringify(roles) !== JSON.stringify(u.roles || {})) {
      u.roles = roles;
      const cur = readRawSession();
      writeSession(u, !cur || cur.area === "local");
    }
  } catch (e) {}
}
