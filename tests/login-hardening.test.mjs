// Login endurecido. v10.5: o login é pela conta (Firebase); o users.json público e o gerador
// de hash saíram. Aqui: nada do login antigo sobra no app/build, vínculo conta ↔ perfil do aparelho,
// mensagens de erro em português. E lembretes via service worker (showNotification, toast como reserva).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const exists = (p) => fs.existsSync(path.join(root, p));

const { notifyViaServiceWorker } = await import("../src/notify.js");
const { store } = await import("../src/store.js");
const account = await import("../src/auth/account.js");
const { authErrorMessage, isEmail } = await import("../src/auth/provider.js");

const memLs = (init = {}) => {
  const m = new Map(Object.entries(init));
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k)
  };
};

test("login antigo removido: sem users.json, sem gerar-hash, sem crypto.js (repositório e build)", () => {
  for (const f of ["public/users.json", "public/gerar-hash.html", "tools/gerar-hash.html", "src/auth/crypto.js"]) assert.ok(!exists(f), f);
  if (exists("dist")) for (const f of ["dist/users.json", "dist/gerar-hash.html"]) assert.ok(!exists(f), f);
  assert.ok(!/users\.json/.test(read("src/config.js")));
});

test("SDK do Firebase só no pedaço carregado sob demanda (abrir o app não depende dele)", () => {
  assert.match(read("src/auth/provider.js"), /import\("\.\/firebase-impl\.js"\)/);
  for (const f of ["src/boot.js", "src/auth/session.js", "src/views/login-view.js", "src/event-handlers.js"]) assert.ok(!/from "firebase\//.test(read(f)), f);
});

test("perfis do aparelho: lidos das chaves de dados (formatos antigo e novo)", () => {
  const ls = memLs({ "gym-data:william": "{}", "gym-data-v2:mariana": "{}", "gym-data-v2": "{}", "gym-session": "{}" });
  assert.deepEqual(account.localProfiles(ls), ["mariana", "william"]);
});

test("sugestão de perfil pelo começo do e-mail; nenhuma se não bater", () => {
  assert.equal(account.suggestProfile("williamadrianodantas@gmail.com", ["mariana", "william"]), "william");
  assert.equal(account.suggestProfile("Mariana.Souza@x.com", ["mariana", "william"]), "mariana");
  assert.equal(account.suggestProfile("joao@x.com", ["mariana", "william"]), null);
});

test("username novo vindo do e-mail: sem acento/símbolos e sem colidir com perfis existentes", () => {
  assert.equal(account.usernameFromEmail("José.Silva+gym@x.com"), "josesilvagym");
  assert.equal(account.usernameFromEmail("ana@x.com", ["ana"]), "ana2");
});

test("vínculo conta ↔ perfil gravado no aparelho (para PIN e uso offline)", () => {
  const ls = memLs();
  account.rememberAccount("william", "uid-1", "William@X.com", ls);
  assert.deepEqual(account.accountOf("william", ls), { uid: "uid-1", email: "William@X.com" });
  assert.equal(account.usernameForEmail("william@x.com", ls), "william");
  account.rememberAccount("ana", "uid-2", "ana@x.com", { aluno: true, gestor: true }, ls);
  assert.deepEqual(account.accountOf("ana", ls).roles, { aluno: true, gestor: true });
});

test("perfil técnico do modo gestor não aparece como perfil de treinos", () => {
  const ls = memLs({ "gym-data-v2:__gestor__": "{}", "gym-data-v2:ana": "{}" });
  assert.deepEqual(account.localProfiles(ls), ["ana"]);
});

test("nome de exibição: o salvo nos dados ou o apelido com inicial maiúscula", () => {
  const ls = memLs({ "gym-data-v2:ana": JSON.stringify({ settings: { displayName: "Ana Paula" } }) });
  assert.equal(account.profileDisplayName("ana", ls), "Ana Paula");
  assert.equal(account.profileDisplayName("beto", ls), "Beto");
});

test("mensagens de erro do Firebase em português (sem revelar se o e-mail existe)", () => {
  assert.equal(authErrorMessage({ code: "auth/invalid-credential" }), "E-mail ou senha inválidos.");
  assert.equal(authErrorMessage({ code: "auth/user-not-found" }), "E-mail ou senha inválidos.");
  assert.match(authErrorMessage({ code: "auth/too-many-requests" }), /Muitas tentativas/);
  assert.match(authErrorMessage({ code: "auth/expired-action-code" }), /expirou/);
  assert.match(authErrorMessage({ code: "algo/desconhecido" }), /Não foi possível/);
  assert.ok(isEmail("a@b.co") && !isEmail("william") && !isEmail("a@b"));
});

test("configuração do Firebase só com dados públicos (nenhuma chave privada/conta de serviço no app)", () => {
  const impl = read("src/auth/firebase-impl.js");
  assert.ok(!/private_key|service_account|client_secret/i.test(impl));
  assert.match(impl, /projectId: "meus-treinos-e6f58"/);
});

/* ---------- lembretes ---------- */
function fakeNotification(permission) {
  const made = [];
  globalThis.Notification = Object.assign(
    function Notif(...a) {
      made.push(a);
    },
    { permission }
  );
  return made;
}
const fakeReg = (impl) => {
  const calls = [];
  return {
    calls,
    showNotification: async (...a) => {
      calls.push(a);
      if (impl) await impl();
    }
  };
};

test("notificação usa registration.showNotification e nunca new Notification()", async () => {
  const made = fakeNotification("granted");
  const reg = fakeReg();
  store.swRegistration = reg;
  assert.equal(await notifyViaServiceWorker("Hora do treino", "Não esqueça", "t1"), true);
  assert.deepEqual(reg.calls, [["Hora do treino", { body: "Não esqueça", tag: "t1" }]]);
  assert.equal(made.length, 0, "new Notification() não pode ser chamado");
});

test("sem permissão, sem service worker ou com erro: devolve false (o toast cobre)", async () => {
  const reg = fakeReg();
  store.swRegistration = reg;
  fakeNotification("default");
  assert.equal(await notifyViaServiceWorker("a", "b"), false);
  fakeNotification("denied");
  assert.equal(await notifyViaServiceWorker("a", "b"), false);
  assert.equal(reg.calls.length, 0);
  delete globalThis.Notification;
  assert.equal(await notifyViaServiceWorker("a", "b"), false);
  fakeNotification("granted");
  store.swRegistration = null; // e sem navigator.serviceWorker (Node)
  assert.equal(await notifyViaServiceWorker("a", "b"), false);
  store.swRegistration = fakeReg(async () => {
    throw new Error("falhou");
  });
  assert.equal(await notifyViaServiceWorker("a", "b"), false);
  store.swRegistration = null;
});

test("sem store.swRegistration, procura o registro via navigator.serviceWorker", async () => {
  fakeNotification("granted");
  const reg = fakeReg();
  Object.defineProperty(globalThis, "navigator", { value: { serviceWorker: { getRegistration: async () => reg } }, configurable: true });
  assert.equal(await notifyViaServiceWorker("a", "b"), true);
  assert.equal(reg.calls.length, 1);
});

test("o código-fonte não usa mais new Notification()", () => {
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const f of walk(path.join(root, "src")).filter((f) => f.endsWith(".js"))) {
    assert.ok(!/new\s+Notification\s*\(/.test(fs.readFileSync(f, "utf8")), `${f} ainda usa new Notification()`);
  }
});
