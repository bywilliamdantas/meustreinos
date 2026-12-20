/* ============================================================
   CALCULADORA DE ANILHAS (v10.10) — regras puras, testáveis sem DOM
   Tudo na unidade de exibição (kg ou lb), que é como o usuário pensa a anilha.
   ============================================================ */

export const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];
export const PLATES_LB = [45, 35, 25, 10, 5, 2.5];

/* barras/equipamentos: peso fixo que não é anilha (0 = máquina, leg press, smith descontado...) */
export const BARS_KG = [
  { w: 20, label: "Olímpica 20 kg" },
  { w: 15, label: "Barra 15 kg" },
  { w: 10, label: "W / curta 10 kg" },
  { w: 0, label: "Máquina (sem barra)" }
];
export const BARS_LB = [
  { w: 45, label: "Olímpica 45 lb" },
  { w: 35, label: "Barra 35 lb" },
  { w: 25, label: "W / curta 25 lb" },
  { w: 0, label: "Máquina (sem barra)" }
];

const EPS = 1e-6;
const r2 = (n) => Math.round(n * 100) / 100;

/* Divide (alvo − barra) em anilhas iguais dos dois lados, da maior para a menor (guloso, que é como se monta
   a barra na academia). `avail` = anilhas disponíveis (pares ilimitados).
   Retorna { perSide: [..], loaded: peso real montado, missing: quanto faltou (>0 se não fecha), under: alvo < barra } */
export function calcPlates(target, bar, avail) {
  const t = Number(target) || 0;
  const b = Math.max(0, Number(bar) || 0);
  const plates = (avail || [])
    .map(Number)
    .filter((p) => p > 0)
    .sort((x, y) => y - x);
  if (t < b - EPS) return { perSide: [], loaded: b, missing: r2(t - b), under: true };
  let side = (t - b) / 2;
  const perSide = [];
  for (const p of plates) {
    while (side >= p - EPS) {
      perSide.push(p);
      side -= p;
    }
  }
  const loaded = r2(b + 2 * perSide.reduce((s, p) => s + p, 0));
  return { perSide, loaded, missing: r2(t - loaded), under: false };
}

/* "20 + 10 + 2,5" — agrupa repetidas: "2 × 20 + 5" */
export function platesText(perSide) {
  if (!perSide || !perSide.length) return "nenhuma anilha";
  const out = [];
  let i = 0;
  while (i < perSide.length) {
    let j = i;
    while (j < perSide.length && perSide[j] === perSide[i]) j++;
    const n = j - i;
    const v = String(perSide[i]).replace(".", ",");
    out.push(n > 1 ? `${n} × ${v}` : v);
    i = j;
  }
  return out.join(" + ");
}

/* barra sugerida pelo nome do exercício (o usuário pode trocar; a escolha fica salva por exercício) */
export function guessBar(name, lb) {
  const n = String(name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const bars = lb ? BARS_LB : BARS_KG;
  if (/leg press|maquina|smith|hack|polia|cabo|cross|graviton|pulldown|puxada|remada baixa|cadeira|mesa|voador|peck/.test(n)) return bars[3].w;
  if (/\bw\b|barra w|scott|rosca direta com barra curta/.test(n)) return bars[2].w;
  return bars[0].w;
}
