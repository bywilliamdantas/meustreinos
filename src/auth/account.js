/* ============================================================
   Conta Firebase ↔ perfil do aparelho (v10.5).

   Os dados de treino continuam guardados por "perfil" (username) neste
   aparelho — gym-data-v2:<username> etc. A conta (uid do Firebase) só diz
   QUAL perfil é seu. O vínculo fica:
     - na nuvem: usuarios/{uid} → { username, name, email } (vale em qualquer aparelho);
     - no aparelho: gym-account:<username> → { uid, email } e gym-email-user:<email> → username
       (para o PIN e para abrir offline).
   Funções puras + localStorage; testadas em tests/account.test.mjs.
   ============================================================ */

const ACCOUNT_KEY = (username) => `gym-account:${String(username || "").toLowerCase()}`;
const EMAIL_KEY = (email) =>
  `gym-email-user:${String(email || "")
    .trim()
    .toLowerCase()}`;

/* Perfis com dados de treino neste aparelho (pelas chaves do localStorage). */
export function localProfiles(ls = window.localStorage) {
  const out = new Set();
  for (let i = 0; i < ls.length; i++) {
    const k = ls.key(i) || "";
    const m = /^gym-data(?:-v2)?:(.+)$/.exec(k);
    if (m && m[1] && !m[1].startsWith("__")) out.add(m[1].toLowerCase()); // "__gestor__" é técnico
  }
  return [...out].sort();
}

/* Nome de exibição salvo nos dados daquele perfil (ou o próprio username com inicial maiúscula). */
export function profileDisplayName(username, ls = window.localStorage) {
  try {
    const raw = ls.getItem(`gym-data-v2:${username}`) || ls.getItem(`gym-data:${username}`);
    const d = raw ? JSON.parse(raw) : null;
    const n = d && d.settings && String(d.settings.displayName || "").trim();
    if (n) return n;
  } catch (e) {}
  return username ? username.charAt(0).toUpperCase() + username.slice(1) : "";
}

/* Perfil sugerido para um e-mail: o que aparece no começo do e-mail (william → williamadrianodantas@…). */
export function suggestProfile(email, profiles) {
  const local = String(email || "")
    .split("@")[0]
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  const hits = profiles.filter((p) => local.startsWith(p) || local === p);
  return hits.sort((a, b) => b.length - a.length)[0] || null;
}

/* username novo a partir do e-mail, sem colidir com perfis do aparelho. */
export function usernameFromEmail(email, taken = []) {
  let base =
    String(email || "")
      .split("@")[0]
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9_-]/g, "")
      .slice(0, 24) || "usuario";
  let name = base;
  for (let i = 2; taken.includes(name); i++) name = `${base}${i}`;
  return name;
}

export function rememberAccount(username, uid, email, roles, ls) {
  if (roles && typeof roles.getItem === "function") [roles, ls] = [undefined, roles]; // chamada sem roles
  ls = ls || window.localStorage;
  try {
    ls.setItem(ACCOUNT_KEY(username), JSON.stringify(roles ? { uid, email, roles } : { uid, email }));
    if (email) ls.setItem(EMAIL_KEY(email), username);
  } catch (e) {}
}

export function accountOf(username, ls = window.localStorage) {
  try {
    return JSON.parse(ls.getItem(ACCOUNT_KEY(username)) || "null");
  } catch (e) {
    return null;
  }
}

export function usernameForEmail(email, ls = window.localStorage) {
  try {
    return ls.getItem(EMAIL_KEY(email)) || null;
  } catch (e) {
    return null;
  }
}
