// Backup na nuvem (v10.4): configuração fora dos dados do app, validação da URL/chave e chamadas ao script.
import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
global.window = {
  localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) }
};
const fakeEl = () => ({ textContent: "", classList: { add() {}, remove() {}, toggle() {} }, style: {}, setAttribute() {} });
global.document = { getElementById: fakeEl, querySelector: () => null };
const { store } = await import("../src/store.js");
const cloud = await import("../src/backup/cloud-sync.js");
store.currentUser = { username: "ana", name: "Ana" };

const URL_OK = "https://script.google.com/macros/s/AKfycbx_abc-123/exec";

test("URL: só aceita a do App da Web do Apps Script (termina em /exec)", () => {
  assert.ok(cloud.validCloudUrl(URL_OK));
  assert.ok(!cloud.validCloudUrl("https://script.google.com/macros/s/AKfy/dev"));
  assert.ok(!cloud.validCloudUrl("http://script.google.com/macros/s/AKfy/exec"));
  assert.ok(!cloud.validCloudUrl("https://exemplo.com/exec"));
});

test("configurado só com URL válida e chave de 8+ caracteres", () => {
  assert.ok(!cloud.cloudConfigured({ url: URL_OK, key: "curta" }));
  assert.ok(cloud.cloudConfigured({ url: URL_OK, key: "chave-longa" }));
});

test("configuração fica em gym-cloud:<usuário>, fora de store.data (não vai no backup exportado)", () => {
  cloud.writeCloudConfig({ url: URL_OK, key: "segredo-123" });
  assert.equal(JSON.parse(mem.get("gym-cloud:ana")).key, "segredo-123");
  const payload = JSON.stringify(cloud.backupPayload());
  assert.ok(!payload.includes("segredo-123"));
  assert.ok(!payload.includes("script.google.com"));
});

test("envio: POST text/plain com ação, chave e usuário; grava a hora do último envio", async () => {
  let req;
  global.fetch = async (url, opts) => {
    req = { url, opts, body: JSON.parse(opts.body) };
    return { ok: true, json: async () => ({ ok: true, savedAt: "x" }) };
  };
  const r = await cloud.cloudUpload({ silent: true });
  assert.ok(r && r.ok);
  assert.equal(req.url, URL_OK);
  assert.equal(req.opts.method, "POST");
  assert.match(req.opts.headers["Content-Type"], /^text\/plain/);
  assert.deepEqual([req.body.action, req.body.key, req.body.user], ["save", "segredo-123", "ana"]);
  assert.ok(req.body.data && Array.isArray(req.body.data.order));
  assert.ok(cloud.readCloudConfig().lastSyncAt);
  assert.equal(cloud.readCloudConfig().lastError, null);
});

test("erro do script (ex.: chave incorreta) fica registrado para a tela mostrar", async () => {
  global.fetch = async () => ({ ok: true, json: async () => ({ ok: false, error: "Chave incorreta" }) });
  assert.equal(await cloud.cloudUpload({ silent: true }), null);
  assert.equal(cloud.readCloudConfig().lastError, "Chave incorreta");
});

test("envio automático: não chama nada se desligado ou sem configuração", async () => {
  let calls = 0;
  global.fetch = async () => {
    calls++;
    return { ok: true, json: async () => ({ ok: true }) };
  };
  cloud.writeCloudConfig({ auto: false });
  await cloud.autoCloudUpload();
  cloud.writeCloudConfig({ auto: true, key: "x" });
  await cloud.autoCloudUpload();
  assert.equal(calls, 0);
  cloud.writeCloudConfig({ key: "segredo-123" });
  await cloud.autoCloudUpload();
  assert.equal(calls, 1);
});

test("restaurar: valida o backup recebido antes de oferecer a importação", async () => {
  global.fetch = async () => ({ ok: true, json: async () => ({ ok: true, data: { nada: 1 } }) });
  assert.equal(await cloud.cloudDownload(), null);
  global.fetch = async () => ({ ok: true, json: async () => ({ ok: true, data: { order: ["A"], workouts: { A: { name: "A", exercises: [] } }, sessions: {} } }) });
  const got = await cloud.cloudDownload();
  assert.ok(got && got.parsed.order[0] === "A");
});
