/* ============================================================
   Backup na nuvem (v10.4) — Google Drive via um Web App do Apps Script.

   Por que assim: o app não tem servidor. Você publica o script de
   tools/backup-nuvem.gs na SUA conta Google (passo a passo no README);
   ele grava o backup numa pasta do seu Drive. O app só faz POST para a
   URL do Web App com uma chave secreta que você mesmo define.

   A configuração (URL + chave) fica no localStorage do aparelho, em
   `gym-cloud:<usuário>` — FORA de store.data, para a chave nunca ir
   parar dentro de um backup exportado nem ser sobrescrita ao importar.
   ============================================================ */
import { store } from "../store.js";
import { showToast } from "../ui/toast.js";
import { validateBackup } from "./validate.js";

const URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
const MIN_KEY = 8;
const TIMEOUT_MS = 30000;

const storageKey = () => `gym-cloud:${store.currentUser ? store.currentUser.username : "_default"}`;

export function readCloudConfig() {
  const base = { url: "", key: "", auto: true, lastSyncAt: null, lastError: null };
  try {
    const raw = JSON.parse(window.localStorage.getItem(storageKey()) || "null");
    if (raw && typeof raw === "object") return { ...base, ...raw };
  } catch (e) {}
  return base;
}

export function writeCloudConfig(patch) {
  const next = { ...readCloudConfig(), ...patch };
  try {
    window.localStorage.setItem(storageKey(), JSON.stringify(next));
  } catch (e) {}
  return next;
}

export function validCloudUrl(url) {
  return URL_RE.test(String(url || "").trim());
}

export function cloudConfigured(cfg = readCloudConfig()) {
  return validCloudUrl(cfg.url) && String(cfg.key || "").length >= MIN_KEY;
}

/* Mesmo conteúdo do "Exportar meus dados" (foto de perfil incluída). */
export function backupPayload() {
  return { ...store.data, settings: { ...store.data.settings, avatarUrl: store.data.settings.avatarUrl || store.avatarUrl || null } };
}

/* POST com text/plain: o Apps Script não responde ao "preflight" de CORS, e text/plain não dispara um. */
async function callCloud(action, extra) {
  const cfg = readCloudConfig();
  if (!cloudConfigured(cfg)) throw new Error("Configure a URL e a chave do backup na nuvem");
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetch(cfg.url.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, key: cfg.key, user: store.currentUser.username, ...extra }),
      redirect: "follow",
      signal: ctrl ? ctrl.signal : undefined
    });
    if (!res.ok) throw new Error(`Servidor respondeu ${res.status}`);
    const json = await res.json();
    if (!json || json.ok !== true) throw new Error((json && json.error) || "Resposta inválida do script");
    return json;
  } catch (e) {
    if (e && e.name === "AbortError") throw new Error("Tempo esgotado: sem conexão?");
    if (e instanceof TypeError) throw new Error("Sem conexão com o Google");
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* Envia o backup. silent: sem toast de sucesso (envio automático ao finalizar treino). */
export async function cloudUpload({ silent = false } = {}) {
  try {
    const json = await callCloud("save", { data: backupPayload() });
    writeCloudConfig({ lastSyncAt: new Date().toISOString(), lastError: null });
    if (!silent) showToast("Backup enviado para o Google Drive");
    return json;
  } catch (e) {
    writeCloudConfig({ lastError: String((e && e.message) || e) });
    if (!silent) showToast(String((e && e.message) || "Falha no envio"));
    else showToast("Backup na nuvem falhou — veja Dados e backup");
    return null;
  }
}

/* Baixa o backup mais recente da nuvem e o devolve já validado (ou null). */
export async function cloudDownload() {
  try {
    const json = await callCloud("load", {});
    if (!json.data) {
      showToast("Nenhum backup seu na nuvem ainda");
      return null;
    }
    const v = validateBackup(json.data);
    if (!v.ok) {
      showToast(v.error);
      return null;
    }
    return { parsed: json.data, savedAt: json.savedAt || null, check: v };
  } catch (e) {
    showToast(String((e && e.message) || "Falha ao baixar"));
    return null;
  }
}

/* Chamado ao finalizar um treino: envia sozinho se estiver configurado e ligado. */
export function autoCloudUpload() {
  const cfg = readCloudConfig();
  if (!cfg.auto || !cloudConfigured(cfg)) return Promise.resolve(null);
  return cloudUpload({ silent: true });
}
