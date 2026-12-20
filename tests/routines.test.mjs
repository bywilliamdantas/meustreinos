import test from "node:test";
import assert from "node:assert/strict";
import { createRoutine, deleteRoutine, ensureRoutines, renameRoutine, stampHistory, switchRoutine } from "../src/workouts/routines.js";

const base = () => ({
  order: ["A", "B"],
  workouts: {
    A: { name: "Peito", exercises: [{ id: "e1", name: "Supino" }] },
    B: { name: "Costas", exercises: [] },
    AV1: { name: "Cardio", exercises: [] }
  },
  extras: ["AV1"],
  sessions: { "2026-12-01": [{ id: "s1", letter: "A", log: { e1: [{ weight: 50, reps: 10, done: true }] } }] }
});
const list = (d) => Object.keys(d.sessions).flatMap((dateKey) => d.sessions[dateKey].map((sess) => ({ dateKey, sess })));

test("rotinas: cria a principal sem mexer nos treinos", () => {
  const d = base();
  ensureRoutines(d);
  assert.equal(d.routines.length, 1);
  assert.equal(d.activeRoutine, "r1");
  assert.deepEqual(d.order, ["A", "B"]);
});

test("rotinas: trocar guarda a atual, carrega a outra e mantém os avulsos", () => {
  const d = base();
  const r2 = createRoutine(d, "Casa", false);
  assert.equal(r2.id, "r2");
  assert.ok(switchRoutine(d, "r2", 1000));
  assert.deepEqual(d.order, ["A"]);
  assert.equal(d.workouts.A.name, "Treino A");
  assert.equal(d.workouts.B, undefined);
  assert.equal(d.workouts.AV1.name, "Cardio");
  assert.equal(d.routineSince, 1000);
  const r1 = d.routines.find((r) => r.id === "r1");
  assert.equal(r1.workouts.A.name, "Peito");
  assert.equal(r1.workouts.AV1, undefined);
  // volta
  assert.ok(switchRoutine(d, "r1", 2000));
  assert.equal(d.workouts.A.name, "Peito");
  assert.deepEqual(d.order, ["A", "B"]);
  assert.equal(d.routines.find((r) => r.id === "r2").workouts.A.name, "Treino A");
  assert.equal(switchRoutine(d, "r1"), false);
});

test("rotinas: cópia, renomear e apagar (a ativa não apaga)", () => {
  const d = base();
  const c = createRoutine(d, "", true);
  assert.equal(c.name, "Nova rotina");
  assert.equal(c.workouts.A.name, "Peito");
  assert.equal(c.workouts.AV1, undefined);
  c.workouts.A.name = "mudou";
  assert.equal(d.workouts.A.name, "Peito");
  assert.ok(renameRoutine(d, c.id, "  Viagem "));
  assert.equal(c.name, "Viagem");
  assert.equal(renameRoutine(d, c.id, "   "), false);
  assert.equal(deleteRoutine(d, d.activeRoutine), null);
  assert.equal(deleteRoutine(d, c.id).id, c.id);
  assert.equal(d.routines.length, 1);
});

test("rotinas: carimbo do histórico guarda nome e exercícios da época", () => {
  const d = base();
  const dirty = [];
  stampHistory(d, list, (k) => dirty.push(k));
  const s = d.sessions["2026-12-01"][0];
  assert.equal(s.wname, "Peito");
  assert.equal(s.snapshot[0].name, "Supino");
  assert.deepEqual(dirty, ["2026-12-01"]);
  dirty.length = 0;
  stampHistory(d, list, (k) => dirty.push(k));
  assert.deepEqual(dirty, []);
});
