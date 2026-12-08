import { muscleGroupOf } from "../../exercises/exercises.js";

/* Grupos musculares únicos de um treino (sem "Outros"), na ordem dos exercícios. */
export function workoutGroups(w) {
  const out = [];
  if (!w || w.isRest || !Array.isArray(w.exercises)) return out;
  w.exercises.forEach((ex) => {
    const g = muscleGroupOf(ex && ex.name, ex);
    if (g && g !== "Outros" && !out.includes(g)) out.push(g);
  });
  return out;
}
