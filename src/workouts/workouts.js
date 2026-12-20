import { MUSCLE_GROUPS } from "../data/muscle-groups.js";
import { store } from "../store.js";
import { isCardio, parseNum } from "../utils/numbers.js";
import { cycleDone, nextInCycle } from "./cycle.js";
import { isRestLetter, sessionsFor } from "./sessions.js";

export function workoutLabel(key) {
  const w = store.data.workouts[key];
  if (!w) return key;
  if (isExtraKey(key)) return w.name || "Treino avulso";
  return w.isRest ? "descanso" : `Treino ${key}`;
}

/* ---------- v10.9: treinos avulsos (fora do ciclo) ----------
   Ficam em store.data.workouts como os outros, mas a chave está em store.data.extras e não em
   store.data.order: o ciclo (cycle.js) ignora letras fora da ordem, então fazer um avulso não
   conta como treino do ciclo nem muda o "Próximo treino". O histórico registra normalmente. */
export const EXTRA_PREFIX = "AV";
export function extraKeys() {
  return (store.data.extras || []).filter((k) => store.data.workouts[k]);
}
export function isExtraKey(key) {
  return (store.data.extras || []).includes(key);
}
export function newExtraKey() {
  let max = 0;
  Object.keys(store.data.workouts).forEach((k) => {
    const m = /^AV(\d+)$/.exec(k);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return EXTRA_PREFIX + (max + 1);
}
/* texto curto do selo do treino (chip/etiqueta): a letra do ciclo ou "AV" para avulso */
export function badgeText(key) {
  return isExtraKey(key) ? EXTRA_PREFIX : key;
}

export function categoryForWorkout(w) {
  if (!w) return "Outros";
  if (w.isRest) return "Descanso";
  const name = w.name || "";
  for (const g of MUSCLE_GROUPS) {
    if (g.test.test(name)) return g.cat;
  }
  return "Outros";
}

export function estimateWorkoutMs(w) {
  if (!w || w.isRest || !w.exercises || !w.exercises.length) return 0;
  let total = 0;
  w.exercises.forEach((ex) => {
    if (isCardio(ex)) {
      total += (parseNum(ex.mins) || 20) * 60000;
    } else {
      const sets = parseNum(ex.sets) || 3;
      const rest = parseNum(ex.rest) || 60;
      total += sets * (rest + 40) * 1000;
    }
  });
  return total;
}

export function nextWorkoutLetter() {
  const order = store.data.order.filter((k) => !isRestLetter(k));
  if (!order.length) return store.data.order[0];
  return nextInCycle(order, performedLetters());
}

/* Progresso do ciclo atual: a rotina (sem descanso) e o que já foi feito nela.
   Usado pela barra de segmentos do card "Próximo treino" na Início. */
export function cycleProgress() {
  const order = store.data.order.filter((k) => !isRestLetter(k));
  return { order, done: cycleDone(order, performedLetters()) };
}

/* Letras das sessões não-descanso, da mais antiga para a mais nova. */
function performedLetters() {
  const out = [];
  Object.keys(store.data.sessions)
    .sort()
    .forEach((k) => {
      sessionsFor(k).forEach((s) => {
        /* v10.10: depois de trocar de rotina, o ciclo conta só do momento da troca */
        const since = store.data.routineSince;
        if (since && (s.startedAt || s.endedAt || 0) < since) return;
        if (s.letter && !isRestLetter(s.letter)) out.push(s.letter);
      });
    });
  return out;
}

export function nextAvailableLetter() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (const ch of alphabet) {
    if (!store.data.order.includes(ch)) return ch;
  }
  return null;
}

/* ============================================================
   INIT
   ============================================================ */
