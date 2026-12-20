/* ============================================================
   MAIS DE UMA ROTINA (v10.10)
   A rotina ativa continua morando em data.order + data.workouts (nada muda
   para o resto do app). As outras ficam guardadas em data.routines:
     data.routines = [{ id, name, order?, workouts? }]  (order/workouts só nas inativas)
     data.activeRoutine = id
     data.routineSince = ms em que a rotina ativa foi escolhida (o ciclo conta daí)
   Avulsos (data.extras) são de todas as rotinas e nunca são trocados.
   Antes de trocar, cada sessão antiga ganha `wname` (nome do treino na época) e
   o retrato dos exercícios, para o histórico não herdar os nomes da rotina nova.
   Funções puras sobre `data` (testadas em tests/routines.test.mjs).
   ============================================================ */

const clone = (o) => JSON.parse(JSON.stringify(o));

export function newRoutineId(data) {
  let max = 0;
  (data.routines || []).forEach((r) => {
    const m = /^r(\d+)$/.exec(r.id || "");
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return "r" + (max + 1);
}

export function ensureRoutines(data) {
  if (!Array.isArray(data.routines)) data.routines = [];
  data.routines = data.routines.filter((r) => r && typeof r === "object" && typeof r.id === "string" && r.id);
  if (!data.routines.length) data.routines.push({ id: "r1", name: "Rotina principal" });
  if (!data.routines.some((r) => r.id === data.activeRoutine)) data.activeRoutine = data.routines[0].id;
  data.routines.forEach((r) => {
    if (typeof r.name !== "string" || !r.name.trim()) r.name = "Rotina";
    if (r.id === data.activeRoutine) {
      delete r.order;
      delete r.workouts;
    } else {
      if (!Array.isArray(r.order) || !r.order.length) r.order = ["A"];
      if (!r.workouts || typeof r.workouts !== "object") r.workouts = {};
      r.order = r.order.filter((k) => typeof k === "string");
      r.order.forEach((k) => {
        if (!r.workouts[k]) r.workouts[k] = { name: `Treino ${k}`, exercises: [] };
      });
    }
  });
  return data.routines;
}

export function activeRoutine(data) {
  ensureRoutines(data);
  return data.routines.find((r) => r.id === data.activeRoutine);
}

/* Chaves do ciclo (treinos e descansos) da rotina ativa — tudo menos avulsos. */
function cycleKeys(data) {
  const extras = new Set(data.extras || []);
  return Object.keys(data.workouts || {}).filter((k) => !extras.has(k));
}

/* Carimba nas sessões antigas o nome do treino e os exercícios da época.
   `sessionsList(data)` devolve [{ dateKey, sess }]; `onDirty(dateKey)` avisa o que mudou. */
export function stampHistory(data, sessionsList, onDirty, snap) {
  sessionsList(data).forEach(({ dateKey, sess }) => {
    if (!sess || !sess.letter) return;
    const w = data.workouts[sess.letter];
    if (!w) return;
    let changed = false;
    if (!sess.wname) {
      sess.wname = w.isRest ? "Descanso" : w.name || `Treino ${sess.letter}`;
      changed = true;
    }
    if (!Array.isArray(sess.snapshot) && sess.log && Object.keys(sess.log).length) {
      sess.snapshot = snap ? snap(sess.letter) : (w.exercises || []).map((e) => ({ id: e.id, name: e.name || "", type: e.type || "strength" }));
      changed = true;
    }
    if (changed && onDirty) onDirty(dateKey);
  });
}

/* Troca a rotina ativa. Devolve false se o id não existe ou já é a ativa. */
export function switchRoutine(data, id, now = Date.now()) {
  ensureRoutines(data);
  const cur = activeRoutine(data);
  const next = data.routines.find((r) => r.id === id);
  if (!next || next === cur) return false;
  const keys = cycleKeys(data);
  cur.order = clone(data.order);
  cur.workouts = {};
  keys.forEach((k) => (cur.workouts[k] = clone(data.workouts[k])));
  keys.forEach((k) => delete data.workouts[k]);
  Object.keys(next.workouts).forEach((k) => (data.workouts[k] = clone(next.workouts[k])));
  data.order = next.order.slice();
  delete next.order;
  delete next.workouts;
  data.activeRoutine = next.id;
  data.routineSince = now;
  return true;
}

/* Nova rotina: vazia (um Treino A em branco) ou cópia da ativa. Não troca para ela. */
export function createRoutine(data, name, copyCurrent) {
  ensureRoutines(data);
  const id = newRoutineId(data);
  const r = { id, name: String(name || "").trim() || "Nova rotina" };
  if (copyCurrent) {
    r.order = clone(data.order);
    r.workouts = {};
    cycleKeys(data).forEach((k) => (r.workouts[k] = clone(data.workouts[k])));
  } else {
    r.order = ["A"];
    r.workouts = { A: { name: "Treino A", exercises: [] } };
  }
  data.routines.push(r);
  return r;
}

export function renameRoutine(data, id, name) {
  ensureRoutines(data);
  const r = data.routines.find((x) => x.id === id);
  const nm = String(name || "").trim();
  if (!r || !nm) return false;
  r.name = nm.slice(0, 40);
  return true;
}

/* Só apaga rotina inativa (a ativa precisa existir). */
export function deleteRoutine(data, id) {
  ensureRoutines(data);
  if (id === data.activeRoutine) return null;
  const i = data.routines.findIndex((r) => r.id === id);
  if (i < 0) return null;
  return data.routines.splice(i, 1)[0];
}

export function routineWorkoutCount(data, r) {
  const order = r.id === data.activeRoutine ? data.order : r.order || [];
  const wk = r.id === data.activeRoutine ? data.workouts : r.workouts || {};
  return order.filter((k) => wk[k] && !wk[k].isRest).length;
}
