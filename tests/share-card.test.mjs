import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { shareSummary } = await import("../src/workouts/share-card.js");

test("resumo: soma séries de trabalho, ignora aquecimento e pega a melhor série", () => {
  const w = {
    name: "Peito",
    exercises: [
      { id: "x1", name: "Supino" },
      { id: "x2", name: "Esteira" }
    ]
  };
  const sess = {
    startedAt: 0,
    endedAt: 45 * 60000,
    log: {
      x1: [
        { type: "warm", weight: 20, reps: 15, done: true },
        { weight: 60, reps: 10, done: true },
        { weight: 70, reps: 8, done: true },
        { weight: 70, reps: 9, done: true }
      ],
      x2: [{ minutes: 20, done: true }]
    }
  };
  const s = shareSummary(sess, w, "2026-12-20");
  assert.equal(s.title, "Peito");
  assert.equal(s.date, "20 dez 2026");
  assert.equal(s.sets, 4);
  assert.equal(s.duration, "45 min");
  assert.equal(s.volume, 600 + 560 + 630);
  assert.deepEqual(
    s.exercises.map((e) => [e.name, e.detail]),
    [
      ["Supino", "70 kg × 9"],
      ["Esteira", "20 min"]
    ]
  );
});

test("resumo: exercício sem séries contadas não aparece", () => {
  const s = shareSummary({ log: { a: [{ done: false }] } }, { name: "X", exercises: [{ id: "a", name: "A" }] }, "2026-01-02");
  assert.equal(s.exercises.length, 0);
  assert.equal(s.duration, "");
});
