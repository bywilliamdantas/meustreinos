// v10.9: treinos avulsos — fora do ciclo, registrados no histórico.
import { test } from "node:test";
import assert from "node:assert/strict";
import { migrateWorkouts } from "../src/data-migrations.js";
import { nextInCycle, cycleDone } from "../src/workouts/cycle.js";
import { store } from "../src/store.js";
import { badgeText, extraKeys, isExtraKey, newExtraKey, nextWorkoutLetter, workoutLabel } from "../src/workouts/workouts.js";
import { colorFor } from "../src/ui/helpers.js";
import { EXTRA_COLOR } from "../src/config.js";

test("migração: dados antigos ganham lista vazia; chaves inválidas saem", () => {
  const old = { order: ["A"], workouts: { A: { name: "A", exercises: [] } } };
  migrateWorkouts(old);
  assert.deepEqual(old.extras, []);
  const d = {
    order: ["A", "REST1"],
    workouts: { A: { name: "A", exercises: [] }, REST1: { name: "Descanso", exercises: [], isRest: true }, AV1: { name: "Cardio", exercises: [] } },
    extras: ["AV1", "AV1", "A", "REST1", "AV9", 3]
  };
  migrateWorkouts(d);
  assert.deepEqual(d.extras, ["AV1"], "sem repetição, sem treino do ciclo, sem descanso, sem chave inexistente");
});

test("ciclo: fazer um avulso não conta no ciclo nem muda o próximo treino", () => {
  const order = ["A", "B", "C"];
  assert.equal(nextInCycle(order, ["A", "AV1"]), "B");
  assert.equal(nextInCycle(order, ["A", "AV1", "AV2", "AV1"]), "B");
  assert.deepEqual([...cycleDone(order, ["AV1", "A", "B", "AV1"])], ["A", "B"]);
});

test("app: avulso fica fora do ciclo, com selo AV, nome próprio e cor própria", () => {
  store.data.order = ["A", "B"];
  store.data.workouts = { A: { name: "Peito", exercises: [] }, B: { name: "Costas", exercises: [] }, AV1: { name: "Só cardio", exercises: [] } };
  store.data.extras = ["AV1"];
  store.data.sessions = { "2026-12-01": [{ id: "s1", letter: "A" }], "2026-12-02": [{ id: "s2", letter: "AV1" }] };
  assert.equal(nextWorkoutLetter(), "B", "o avulso do dia 2 não mexeu no ciclo");
  assert.deepEqual(extraKeys(), ["AV1"]);
  assert.ok(isExtraKey("AV1") && !isExtraKey("A"));
  assert.equal(badgeText("AV1"), "AV");
  assert.equal(badgeText("A"), "A");
  assert.equal(workoutLabel("AV1"), "Só cardio");
  assert.equal(colorFor("AV1", store.data.order), EXTRA_COLOR);
  assert.notEqual(colorFor("A", store.data.order), EXTRA_COLOR);
  assert.equal(newExtraKey(), "AV2");
  store.data.workouts.AV7 = { name: "x", exercises: [] };
  assert.equal(newExtraKey(), "AV8", "nunca reaproveita uma chave que ainda existe");
});
