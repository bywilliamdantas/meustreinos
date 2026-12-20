// v10.8: timer de descanso — pausar, ajustar, tempos prontos, expandir/minimizar e tempo extra.
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

const dom = new JSDOM(`<!doctype html><body><nav id="tabBar"></nav><div id="restTimerRoot"></div><div id="restLive" aria-live="polite"></div><div id="toast"></div></body>`, { url: "https://x.test/" });
for (const k of ["window", "document", "navigator", "localStorage", "HTMLElement", "Node", "getComputedStyle"]) {
  try {
    globalThis[k] = k === "window" ? dom.window : dom.window[k];
  } catch (e) {}
}
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
globalThis.matchMedia = dom.window.matchMedia;

const { store } = await import("../src/store.js");
const rt = await import("../src/views/overlays/rest-timer.js");
store.currentUser = { username: "teste" };
const $ = (id) => document.getElementById(id);
const t = () => store.data.settings.restTimerActive;
const clean = () => {
  rt.stopRestTimer();
  Object.assign(store.data.settings, { restTimerExpanded: false, restOvertime: false, restDuration: 90 });
};

test("começa compacto, com nome e próxima série guardados", () => {
  clean();
  rt.startRestTimer(null, { name: "Supino", next: "Próxima: 2ª de 3 séries" });
  assert.equal(t().duration, 90);
  assert.equal(t().info.name, "Supino");
  assert.ok($("restExpand"), "barra compacta montada");
  assert.equal($("restFull"), null, "tela cheia fora do DOM enquanto minimizada");
  assert.equal($("restLabel").textContent, "Supino");
});

test("pausar congela o tempo e continuar retoma do mesmo ponto", () => {
  clean();
  rt.startRestTimer();
  rt.togglePause();
  const p = t().paused;
  assert.ok(p > 89000 && p <= 90000);
  t().endsAt -= 60000; // o relógio "andou" com o timer pausado
  assert.equal(rt.restRemainingMs(), p, "pausado não conta");
  rt.togglePause();
  assert.equal(t().paused, null);
  assert.ok(Math.abs(rt.restRemainingMs() - p) < 50);
});

test("somar estica o total; tirar não mexe no total; tirar demais termina", () => {
  clean();
  rt.startRestTimer();
  rt.adjustRest(30);
  assert.equal(t().duration, 120);
  assert.ok(rt.restRemainingMs() > 119000);
  rt.adjustRest(-15);
  assert.equal(t().duration, 120);
  assert.ok(rt.restRemainingMs() < 106000);
  rt.adjustRest(-600);
  assert.equal(t(), null, "descanso terminou e saiu da tela");
  assert.equal(document.querySelector(".rest-timer"), null);
});

test("tempo pronto recomeça com o novo total; reiniciar volta ao total atual", () => {
  clean();
  rt.startRestTimer();
  rt.setRest(45);
  assert.equal(t().duration, 45);
  assert.ok(rt.restRemainingMs() > 44000 && rt.restRemainingMs() <= 45000);
  t().endsAt -= 20000;
  rt.setRest(null);
  assert.ok(rt.restRemainingMs() > 44000);
  rt.setRest(2); // limite mínimo
  assert.equal(t().duration, 5);
});

test("expandir monta a tela cheia, guarda a escolha e Esc minimiza", () => {
  clean();
  rt.startRestTimer();
  rt.setRestExpanded(true);
  assert.ok($("restFull"), "tela cheia aberta");
  assert.equal(store.data.settings.restTimerExpanded, true);
  assert.equal(document.querySelector(".rest-timer").hidden, true);
  assert.ok(document.documentElement.classList.contains("rest-full-on"));
  const ev = new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  document.body.dispatchEvent(ev);
  assert.equal($("restFull"), null, "Esc minimizou");
  assert.equal(store.data.settings.restTimerExpanded, false);
  assert.ok(ev.defaultPrevented);
  // próximo descanso abre no último modo usado
  rt.setRestExpanded(true);
  rt.stopRestTimer();
  rt.startRestTimer();
  assert.ok($("restFull"), "abriu expandido de novo");
});

test("tempo extra (opcional): ao acabar o timer continua contando até encerrar", () => {
  clean();
  store.data.settings.restOvertime = true;
  rt.startRestTimer();
  t().endsAt = Date.now() - 1000;
  rt.renderRestTimer();
  assert.equal(t().over, true);
  assert.equal($("restTimerRoot").dataset.phase, "over");
  assert.match($("restTime").textContent, /^\+00:0\d$/);
  assert.equal($("restStop").textContent, "ok");
  $("restStop").click();
  assert.equal(t(), null);
  store.data.settings.restOvertime = false;
});

test("sem tempo extra (padrão): some ao acabar e anuncia", async () => {
  clean();
  rt.startRestTimer();
  t().endsAt = Date.now() - 10;
  rt.renderRestTimer();
  assert.equal(t(), null);
  assert.equal(document.querySelector(".rest-timer"), null);
  await new Promise((r) => setTimeout(r, 150));
  assert.match($("restLive").textContent, /Descanso acabou/);
});
