/* ============================================================
   Firebase (v10.5) — login por e-mail, senha e backup na conta.
   Carregado SOB DEMANDA por auth/provider.js (import dinâmico): quem só abre
   o app com a sessão já salva nem baixa este pedaço.

   Dados no Firestore (regras: cada uid só lê/grava o próprio caminho):
     usuarios/{uid}                → perfil { username, name, email }
     usuarios/{uid}/backup/meta    → { parts, gzip, savedAt, bytes, appVersion }
     usuarios/{uid}/backup/p0..pN  → { d: pedaço do backup em base64 }
   O backup vai comprimido (gzip) e em partes de até 700 mil caracteres, porque
   um documento do Firestore aceita no máximo 1 MiB.
   ============================================================ */
import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  browserSessionPersistence,
  confirmPasswordReset,
  EmailAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  updatePassword,
  verifyPasswordResetCode
} from "firebase/auth";
import { doc, getDoc, getFirestore, setDoc, writeBatch } from "firebase/firestore/lite";
import { gunzipBase64, gzipBase64, splitParts } from "../backup/backup-codec.js";

/* Configuração pública do projeto (não é segredo: quem protege os dados são as regras do Firestore). */
const firebaseConfig = {
  apiKey: "AIzaSyAl1S_viZtw3p_WE5YFTsHP_YRvXJW3ExQ",
  authDomain: "meus-treinos-e6f58.firebaseapp.com",
  projectId: "meus-treinos-e6f58",
  storageBucket: "meus-treinos-e6f58.firebasestorage.app",
  messagingSenderId: "575559449369",
  appId: "1:575559449369:web:b6db379442f1cdb79ee388"
};

const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
auth.languageCode = "pt-BR"; // e-mails de redefinição em português
const db = getFirestore(app);

const toUser = (u) => (u ? { uid: u.uid, email: u.email || "" } : null);

export async function currentUser() {
  await auth.authStateReady();
  return toUser(auth.currentUser);
}

export async function signIn(email, password, keep) {
  await setPersistence(auth, keep ? indexedDBLocalPersistence : browserSessionPersistence);
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return toUser(cred.user);
}

export async function signOut() {
  await fbSignOut(auth);
}

export async function sendReset(email, continueUrl) {
  await sendPasswordResetEmail(auth, email, continueUrl ? { url: continueUrl } : undefined);
}

export async function verifyResetCode(code) {
  return verifyPasswordResetCode(auth, code); // devolve o e-mail da conta
}

export async function confirmReset(code, newPassword) {
  await confirmPasswordReset(auth, code, newPassword);
}

/* Confere a senha da conta logada (usado para criar/alterar o PIN). */
export async function reauth(password) {
  const u = auth.currentUser;
  if (!u || !u.email) throw Object.assign(new Error("sem login"), { code: "app/no-user" });
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password));
}

export async function changePassword(currentPassword, newPassword) {
  const u = auth.currentUser;
  if (!u || !u.email) throw Object.assign(new Error("sem login"), { code: "app/no-user" });
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, currentPassword));
  await updatePassword(u, newPassword);
}

/* ---------- perfil ---------- */
export async function getProfile(uid) {
  const snap = await getDoc(doc(db, "usuarios", uid));
  return snap.exists() ? snap.data() : null;
}

export async function setProfile(uid, data) {
  await setDoc(doc(db, "usuarios", uid), data, { merge: true });
}

/* ---------- backup ---------- */
export async function saveBackup(uid, jsonText, appVersion) {
  const { gzip, b64 } = await gzipBase64(jsonText);
  const parts = splitParts(b64);
  const metaRef = doc(db, "usuarios", uid, "backup", "meta");
  const old = await getDoc(metaRef);
  const oldParts = old.exists() ? Number(old.data().parts) || 0 : 0;
  const batch = writeBatch(db);
  parts.forEach((d, i) => batch.set(doc(db, "usuarios", uid, "backup", "p" + i), { d }));
  for (let i = parts.length; i < oldParts; i++) batch.delete(doc(db, "usuarios", uid, "backup", "p" + i));
  const savedAt = new Date().toISOString();
  batch.set(metaRef, { parts: parts.length, gzip, savedAt, bytes: jsonText.length, appVersion: appVersion || "" });
  await batch.commit();
  return { savedAt, bytes: jsonText.length, parts: parts.length };
}

export async function loadBackup(uid) {
  const meta = await getDoc(doc(db, "usuarios", uid, "backup", "meta"));
  if (!meta.exists()) return null;
  const m = meta.data();
  const chunks = [];
  for (let i = 0; i < (Number(m.parts) || 0); i++) {
    const p = await getDoc(doc(db, "usuarios", uid, "backup", "p" + i));
    if (!p.exists()) throw Object.assign(new Error("backup incompleto"), { code: "app/partial-backup" });
    chunks.push(p.data().d || "");
  }
  const text = await gunzipBase64(chunks.join(""), !!m.gzip);
  return { data: JSON.parse(text), savedAt: m.savedAt || null };
}
