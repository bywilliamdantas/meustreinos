/* ============================================================
   RESUMO DO TREINO PARA COMPARTILHAR (v10.10)
   Gera uma imagem 1080×1350 no estilo neon do app (cores lidas dos tokens
   CSS, nada de cor fixa aqui) e abre o "Compartilhar" do celular; se o
   navegador não compartilhar arquivos, baixa a imagem.
   ============================================================ */
import { store } from "../store.js";
import { fmtDuration, fmtW, unit } from "../utils/format.js";
import { isWork } from "../utils/numbers.js";
import { isSetCounted, sessionVolume, sessionsFor, snapshotExercise } from "./sessions.js";
import { workoutLabel } from "./workouts.js";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/* Dados do card — função pura (testada em tests/share-card.test.mjs). */
export function shareSummary(sess, workout, dateKey, fmt = { w: (kg) => String(kg), unit: "kg", dur: (ms) => `${Math.round(ms / 60000)} min` }) {
  const log = (sess && sess.log) || {};
  const exs = [];
  let sets = 0;
  const order = ((workout && workout.exercises) || []).map((e) => e.id);
  const ids = order.filter((id) => log[id]).concat(Object.keys(log).filter((id) => !order.includes(id)));
  ids.forEach((id) => {
    const list = Array.isArray(log[id]) ? log[id].filter((s) => isWork(s) && isSetCounted(s)) : [];
    if (!list.length) return;
    sets += list.length;
    const meta = snapshotExercise(sess, id) || ((workout && workout.exercises) || []).find((e) => e.id === id) || {};
    let best = null;
    list.forEach((s) => {
      if (s.weight > 0 && (!best || s.weight > best.weight || (s.weight === best.weight && (s.reps || 0) > (best.reps || 0)))) best = s;
    });
    const mins = list.reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);
    const detail = best
      ? `${fmt.w(best.weight)} ${fmt.unit}${best.reps ? ` × ${best.reps}` : ""}`
      : mins
        ? `${mins} min`
        : `${list.length} série${list.length === 1 ? "" : "s"}`;
    exs.push({ name: meta.name || "Exercício", sets: list.length, detail });
  });
  const ms = sess && sess.startedAt != null && sess.endedAt ? sess.endedAt - sess.startedAt : 0;
  const [y, m, d] = String(dateKey).split("-").map(Number);
  return {
    title: (sess && sess.wname) || (workout && workout.name) || "Treino",
    date: `${d} ${MESES[(m || 1) - 1]} ${y}`,
    duration: ms > 0 ? fmt.dur(ms) : "",
    sets,
    volume: sessionVolume(log),
    exercises: exs
  };
}

function tok(name, fallbackVar) {
  const cs = getComputedStyle(document.documentElement);
  return (cs.getPropertyValue(name) || cs.getPropertyValue(fallbackVar) || "").trim();
}

function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t + "…";
}

export function drawShareCard(sum) {
  const W = 1080;
  const H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  const bg = tok("--rest-full-bg");
  const accent = tok("--accent");
  const white = tok("--white");
  const soft = tok("--on-ink-text");
  const line = tok("--on-ink-line");
  const fill = tok("--on-ink-fill");
  const font = (w, px) => `${w} ${px}px "Inter Tight", Inter, system-ui, sans-serif`;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  // brilho neon no canto
  const g = ctx.createRadialGradient(W - 120, 140, 10, W - 120, 140, 620);
  g.addColorStop(0, accent);
  g.addColorStop(1, bg);
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  const X = 84;
  ctx.fillStyle = accent;
  ctx.font = font(800, 34);
  ctx.fillText("TREINO CONCLUÍDO", X, 150);
  ctx.fillStyle = white;
  ctx.font = font(800, 84);
  ctx.fillText(fitText(ctx, sum.title, W - 2 * X), X, 250);
  ctx.fillStyle = soft;
  ctx.font = font(600, 36);
  ctx.fillText(sum.date, X, 310);
  // números
  const stats = [
    [sum.duration || "—", "duração"],
    [String(sum.sets), "séries"],
    [sum.volume > 0 ? `${Math.round(sum.volume).toLocaleString("pt-BR")}` : "—", sum.volume > 0 ? `volume (${unit()})` : "volume"]
  ];
  const bw = (W - 2 * X - 2 * 24) / 3;
  stats.forEach(([v, l], i) => {
    const bx = X + i * (bw + 24);
    ctx.fillStyle = fill;
    ctx.strokeStyle = line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bx, 370, bw, 170, 28);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = white;
    ctx.font = font(800, 52);
    ctx.fillText(fitText(ctx, v, bw - 40), bx + 28, 455);
    ctx.fillStyle = soft;
    ctx.font = font(600, 28);
    ctx.fillText(l, bx + 28, 505);
  });
  // exercícios
  let y = 640;
  const max = 8;
  sum.exercises.slice(0, max).forEach((e) => {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(X + 10, y - 12, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = font(700, 38);
    ctx.fillStyle = white;
    const right = e.detail;
    ctx.font = font(700, 34);
    const rw = ctx.measureText(right).width;
    ctx.font = font(700, 38);
    ctx.fillText(fitText(ctx, e.name, W - 2 * X - rw - 70), X + 40, y);
    ctx.font = font(700, 34);
    ctx.fillStyle = accent;
    ctx.fillText(right, W - X - rw, y);
    y += 74;
  });
  if (sum.exercises.length > max) {
    ctx.fillStyle = soft;
    ctx.font = font(600, 30);
    ctx.fillText(`+ ${sum.exercises.length - max} exercício${sum.exercises.length - max === 1 ? "" : "s"}`, X + 40, y);
  }
  // rodapé
  ctx.strokeStyle = line;
  ctx.beginPath();
  ctx.moveTo(X, H - 150);
  ctx.lineTo(W - X, H - 150);
  ctx.stroke();
  ctx.fillStyle = white;
  ctx.font = font(800, 36);
  ctx.fillText("Meus Treinos", X, H - 88);
  ctx.fillStyle = soft;
  ctx.font = font(600, 28);
  const tag = "feito com foco ⚡";
  ctx.fillText(tag, W - X - ctx.measureText(tag).width, H - 88);
  return c;
}

export function findSession(dateKey, sessionId) {
  const arr = sessionsFor(dateKey);
  return (sessionId && arr.find((s) => s.id === sessionId)) || arr.filter((s) => s.endedAt).pop() || arr[arr.length - 1] || null;
}

/* Abre o compartilhar do sistema; se não der, baixa o PNG. Devolve "shared" | "downloaded" | "cancelled". */
export async function shareSessionImage(dateKey, sessionId) {
  const sess = findSession(dateKey, sessionId);
  if (!sess) throw new Error("sem-sessao");
  const w = store.data.workouts[sess.letter] || { name: workoutLabel(sess.letter), exercises: [] };
  const sum = shareSummary(sess, w, dateKey, { w: (kg) => fmtW(kg), unit: unit(), dur: fmtDuration });
  const canvas = drawShareCard(sum);
  const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
  if (!blob) throw new Error("sem-imagem");
  const name = `treino-${dateKey}.png`;
  try {
    const file = new File([blob], name, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: sum.title, text: `${sum.title} · ${sum.date}` });
      return "shared";
    }
  } catch (e) {
    if (e && e.name === "AbortError") return "cancelled";
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "downloaded";
}
