/* ============================================================
   Backup na conta (Firebase/Firestore) — v10.5.
   Automático ao finalizar cada treino (se ligado), "Enviar agora" e "Restaurar".
   Estado (último envio/erro/automático) em gym-fbbackup:<usuário>, fora de store.data.
   ============================================================ */
import { authErrorMessage, loadProvider } from "../auth/provider.js";
import { APP_VERSION } from "../data/constants.js";
import { store } from "../store.js";
import { showToast } from "../ui/toast.js";
import { backupPayload } from "./cloud-sync.js";
import { validateBackup } from "./validate.js";

const stateKey = () => `gym-fbbackup:${store.currentUser ? store.currentUser.username : "_"}`;

export function readAccountBackupState() {
  const base = { auto: true, lastSyncAt: null, lastError: null };
  try {
    return { ...base, ...(JSON.parse(window.localStorage.getItem(stateKey()) || "null") || {}) };
  } catch (e) {
    return base;
  }
}

export function writeAccountBackupState(patch) {
  const next = { ...readAccountBackupState(), ...patch };
  try {
    window.localStorage.setItem(stateKey(), JSON.stringify(next));
  } catch (e) {}
  return next;
}

/* A conta do Firebase precisa ser a mesma do perfil aberto (no mesmo aparelho pode haver outro perfil logado). */
async function providerForCurrentUser() {
  const u = store.currentUser;
  if (!u || !u.uid) throw Object.assign(new Error("sem conta"), { code: "app/no-user" });
  const p = await loadProvider();
  const fb = await p.currentUser();
  if (!fb || fb.uid !== u.uid) throw Object.assign(new Error("conta desconectada"), { code: "app/no-user" });
  return { p, uid: u.uid };
}

export async function sendAccountBackup({ silent = false } = {}) {
  try {
    const { p, uid } = await providerForCurrentUser();
    const r = await p.saveBackup(uid, JSON.stringify(backupPayload()), APP_VERSION);
    writeAccountBackupState({ lastSyncAt: r.savedAt, lastError: null });
    if (!silent) showToast("Backup salvo na sua conta");
    return r;
  } catch (e) {
    const msg = authErrorMessage(e);
    writeAccountBackupState({ lastError: msg });
    showToast(silent ? "Backup na conta falhou — veja Dados e backup" : msg);
    return null;
  }
}

/* Baixa e valida o backup da conta. quiet: sem toasts (oferta automática no primeiro login). */
export async function fetchAccountBackup({ quiet = false } = {}) {
  try {
    const { p, uid } = await providerForCurrentUser();
    const got = await p.loadBackup(uid);
    if (!got) {
      if (!quiet) showToast("Ainda não há backup na sua conta");
      return null;
    }
    const v = validateBackup(got.data);
    if (!v.ok) {
      if (!quiet) showToast(v.error);
      return null;
    }
    return { parsed: got.data, savedAt: got.savedAt, check: v };
  } catch (e) {
    if (!quiet) showToast(authErrorMessage(e));
    return null;
  }
}

/* Ao finalizar um treino. */
export function autoAccountBackup() {
  const u = store.currentUser;
  if (!u || !u.uid || !readAccountBackupState().auto) return Promise.resolve(null);
  return sendAccountBackup({ silent: true });
}
