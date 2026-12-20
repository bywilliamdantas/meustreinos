// v10.10: calculadora de anilhas (regras puras)
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcPlates, guessBar, PLATES_KG, PLATES_LB, platesText } from "../src/workouts/plates.js";

test("85 kg na barra de 20: 25 + 5 + 2,5 por lado", () => {
  const r = calcPlates(85, 20, PLATES_KG);
  assert.deepEqual(r.perSide, [25, 5, 2.5]);
  assert.equal(r.loaded, 85);
  assert.equal(r.missing, 0);
});

test("100 kg: 2 × 20? não — 25 + 15 por lado (maior anilha primeiro)", () => {
  assert.deepEqual(calcPlates(100, 20, PLATES_KG).perSide, [25, 15]);
  assert.equal(platesText([20, 20, 5]), "2 × 20 + 5");
  assert.equal(platesText([25, 2.5, 1.25]), "25 + 2,5 + 1,25");
  assert.equal(platesText([]), "nenhuma anilha");
});

test("não fecha com as anilhas disponíveis: diz quanto faltou", () => {
  const r = calcPlates(101, 20, PLATES_KG); // 40,5 por lado → 25 + 15 = 40 (sobra 0,5 por lado)
  assert.deepEqual(r.perSide, [25, 15]);
  assert.equal(r.loaded, 100);
  assert.equal(r.missing, 1);
  const r2 = calcPlates(60, 20, [10]); // só anilhas de 10
  assert.deepEqual(r2.perSide, [10, 10]);
});

test("alvo menor que a barra e sem barra (máquina)", () => {
  const r = calcPlates(15, 20, PLATES_KG);
  assert.equal(r.under, true);
  assert.deepEqual(r.perSide, []);
  assert.deepEqual(calcPlates(140, 0, PLATES_KG).perSide, [25, 25, 20]);
});

test("libras", () => {
  assert.deepEqual(calcPlates(225, 45, PLATES_LB).perSide, [45, 45]);
  assert.deepEqual(calcPlates(185, 45, PLATES_LB).perSide, [45, 25]);
});

test("barra sugerida pelo nome", () => {
  assert.equal(guessBar("Supino reto com barra"), 20);
  assert.equal(guessBar("Leg press 45"), 0);
  assert.equal(guessBar("Puxada frontal"), 0);
  assert.equal(guessBar("Rosca Scott"), 10);
  assert.equal(guessBar("Agachamento livre", true), 45);
});
