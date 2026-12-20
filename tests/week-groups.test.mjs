// v10.10: séries da semana por grupo muscular
import { test } from "node:test";
import assert from "node:assert/strict";
import { store } from "../src/store.js";
import { weekGroupSets, WEEK_SETS_MIN, WEEK_SETS_MAX } from "../src/stats/stats.js";
import { dateKeyFromDate } from "../src/utils/format.js";

test("conta séries de trabalho da semana por grupo e mostra grupos zerados dos treinos", () => {
  const today = new Date();
  const S = (n, extra = {}) => Array.from({ length: n }, () => ({ weight: 50, reps: 10, done: true, ...extra }));
  store.data.settings.weekStartsMonday = true;
  store.data.order = ["A"];
  store.data.extras = [];
  store.data.workouts = {
    A: {
      name: "A",
      exercises: [
        { id: "x1", name: "Supino reto com barra", sets: "4", reps: "8", type: "strength" },
        { id: "x2", name: "Rosca direta com barra", sets: "3", reps: "10", type: "strength" },
        { id: "x3", name: "Esteira", mins: "15", type: "cardio" }
      ]
    }
  };
  const old = new Date(today);
  old.setDate(old.getDate() - 14);
  store.data.sessions = {
    [dateKeyFromDate(today)]: [{ id: "a", letter: "A", log: { x1: S(12).concat(S(2, { type: "warm" })), x3: [{ minutes: 15, done: true }] } }],
    [dateKeyFromDate(old)]: [{ id: "b", letter: "A", log: { x2: S(9) } }]
  };
  const r = weekGroupSets(today);
  const by = Object.fromEntries(r.groups.map((g) => [g.group, g]));
  const peito = Object.keys(by).find((g) => /Peit/.test(g));
  const biceps = Object.keys(by).find((g) => /B[ií]ceps/.test(g));
  assert.ok(peito, "grupo do supino aparece");
  assert.equal(by[peito].sets, 12, "aquecimento não conta");
  assert.equal(by[peito].status, "ok");
  assert.ok(biceps, "bíceps aparece mesmo sem séries nesta semana");
  assert.equal(by[biceps].sets, 0, "a semana passada não conta");
  assert.equal(by[biceps].status, "low");
  assert.ok(!r.groups.some((g) => g.group === "Cardio"), "cardio fica de fora");
  assert.equal(WEEK_SETS_MIN, 10);
  assert.equal(WEEK_SETS_MAX, 20);
});
