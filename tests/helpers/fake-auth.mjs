// Firebase falso para os testes (v10.5): mesmas funções de src/auth/firebase-impl.js.
// Instale com `window.__MT_FAKE_AUTH__ = makeFakeAuth({...})` ANTES de importar o app.
const err = (code) => Object.assign(new Error(code), { code });

export function makeFakeAuth({ accounts = [], signedIn = null } = {}) {
  const byEmail = new Map(accounts.map((a) => [a.email.toLowerCase(), { ...a }]));
  const profiles = new Map(accounts.filter((a) => a.profile).map((a) => [a.uid, { ...a.profile }]));
  const backups = new Map();
  const resetCodes = new Map();
  const calls = [];
  let current = signedIn ? [...byEmail.values()].find((a) => a.uid === signedIn) || null : null;
  const pub = (a) => (a ? { uid: a.uid, email: a.email } : null);
  return {
    calls,
    profiles,
    backups,
    resetCodes,
    async currentUser() {
      return pub(current);
    },
    async signIn(email, password) {
      calls.push(["signIn", email]);
      const a = byEmail.get(String(email).toLowerCase());
      if (!a || a.password !== password) throw err("auth/invalid-credential");
      current = a;
      return pub(a);
    },
    async signOut() {
      calls.push(["signOut"]);
      current = null;
    },
    async sendReset(email, url) {
      calls.push(["sendReset", email, url]);
      const a = byEmail.get(String(email).toLowerCase());
      if (a) resetCodes.set("CODE-" + a.uid, a.email);
    },
    async verifyResetCode(code) {
      if (!resetCodes.has(code)) throw err("auth/invalid-action-code");
      return resetCodes.get(code);
    },
    async confirmReset(code, pass) {
      if (!resetCodes.has(code)) throw err("auth/invalid-action-code");
      if (pass.length < 6) throw err("auth/weak-password");
      byEmail.get(resetCodes.get(code).toLowerCase()).password = pass;
      resetCodes.delete(code);
    },
    async reauth(password) {
      if (!current) throw err("app/no-user");
      if (current.password !== password) throw err("auth/invalid-credential");
    },
    async changePassword(cur, next) {
      if (!current) throw err("app/no-user");
      if (current.password !== cur) throw err("auth/invalid-credential");
      if (next.length < 6) throw err("auth/weak-password");
      current.password = next;
      calls.push(["changePassword"]);
    },
    async getProfile(uid) {
      return profiles.get(uid) || null;
    },
    async setProfile(uid, data) {
      calls.push(["setProfile", uid, data]);
      profiles.set(uid, { ...(profiles.get(uid) || {}), ...data });
    },
    async saveBackup(uid, json) {
      if (!current || current.uid !== uid) throw err("permission-denied");
      const savedAt = new Date().toISOString();
      backups.set(uid, { json, savedAt });
      return { savedAt, bytes: json.length, parts: 1 };
    },
    async loadBackup(uid) {
      if (!current || current.uid !== uid) throw err("permission-denied");
      const b = backups.get(uid);
      return b ? { data: JSON.parse(b.json), savedAt: b.savedAt } : null;
    }
  };
}
