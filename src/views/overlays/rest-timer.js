import { playBeep, playTick } from "../../audio/beep.js";
import { findExercise, restForExercise } from "../../exercises/exercises.js";
import { notifyViaServiceWorker } from "../../notify.js";
import { persist } from "../../persistence.js";
import { store } from "../../store.js";
import { showToast } from "../../ui/toast.js";
import { haptic } from "../../utils/dom.js";
import { pad } from "../../utils/format.js";

/* ============================================================
   TIMER DE DESCANSO (v10.8)
   Dois modos que mostram o MESMO descanso:
   - compacto: barra flutuante acima da tab bar (ou rente ao rodapé com a folha do dia aberta);
   - expandido: tela cheia com anel grande, ajustes finos, tempos prontos, pausar/reiniciar/pular
     e o que vem a seguir. O último modo escolhido vale para os próximos descansos.
   Estado em store.data.settings.restTimerActive (sobrevive a recarregar o app):
     { endsAt, duration, paused: null | ms restantes, exId, info: { name, next } }
   O tempo é sempre calculado a partir de endsAt (relógio do sistema), então o timer não atrasa
   com a aba em segundo plano nem com o setInterval atrasando.
   ============================================================ */

const TICK_MS = 250;
const WARN_S = 10; // últimos 10 s: anel e número em âmbar
const CRIT_S = 3; // últimos 3 s: vermelho + tique sonoro (se ligado)
const OVERTIME_MAX_MS = 10 * 60 * 1000; // tempo extra some sozinho depois de 10 min
const PRESETS = [30, 45, 60, 90, 120, 180];
const MIN_S = 5;
const MAX_S = 15 * 60;

const R_MINI = 18;
const C_MINI = 2 * Math.PI * R_MINI;
const R_FULL = 100;
const C_FULL = 2 * Math.PI * R_FULL;

const SVG = {
  expand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 14l5-5 5 5"/></svg>',
  minimize: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M8 5.5v13l10.5-6.5z"/></svg>',
  skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M6 5.5v13l9-6.5z"/><path d="M18 6v12"/></svg>',
  restart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4h4"/></svg>',
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  bellOff:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/><path d="M4 4l16 16"/></svg>'
};

const settings = () => store.data.settings;
const active = () => settings().restTimerActive;
const fmt = (s) => `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
const fmtDur = (s) => (s % 60 ? `${Math.floor(s / 60)}:${pad(s % 60)}` : `${s / 60} min`);
const clampS = (s) => Math.max(MIN_S, Math.min(MAX_S, Math.round(s)));

/* ms que faltam (negativo = já passou do fim). Pausado: congela no valor guardado. */
export function restRemainingMs(t = active(), now = Date.now()) {
  if (!t) return 0;
  if (t.paused != null) return t.paused;
  return t.endsAt - now;
}

/* ---------- ações (exportadas para os testes) ---------- */

/* info: { name, next } — o que aparece no timer ("Supino reto", "Próxima: 3ª de 4 séries · 60 kg × 10") */
export function startRestTimer(exId, info) {
  const duration = exId ? restForExercise(exId) : settings().restDuration || 90;
  const ex = exId ? findExercise(exId) : null;
  settings().restTimerActive = {
    endsAt: Date.now() + duration * 1000,
    duration,
    paused: null,
    exId: exId || null,
    info: { name: (info && info.name) || (ex && ex.name) || "", next: (info && info.next) || "" }
  };
  lastTick = null;
  persist();
  renderRestTimer();
}

export function stopRestTimer() {
  settings().restTimerActive = null;
  clearTick();
  persist();
  renderRestTimer();
}

/* soma (ou tira) segundos do que falta; o total do anel acompanha para a proporção fazer sentido */
export function adjustRest(deltaS) {
  const t = active();
  if (!t || t.over) return;
  const remain = restRemainingMs(t) + deltaS * 1000;
  if (remain <= 0) {
    // tirar mais do que falta = terminar agora
    if (t.paused != null) t.paused = 0;
    else t.endsAt = Date.now();
    persist();
    renderRestTimer();
    return;
  }
  if (t.paused != null) t.paused = remain;
  else t.endsAt = Date.now() + remain;
  // somar estica o total (o anel mantém a proporção); tirar não mexe no total, só no que falta
  t.duration = Math.max(Math.ceil(remain / 1000), deltaS > 0 ? clampS(t.duration + deltaS) : t.duration);
  lastTick = null;
  persist();
  renderRestTimer();
}

/* começa de novo com outro total (tempos prontos) ou com o mesmo total (reiniciar) */
export function setRest(seconds) {
  const t = active();
  if (!t) return;
  const d = clampS(seconds == null ? t.duration : seconds);
  t.duration = d;
  t.over = false;
  if (t.paused != null) t.paused = d * 1000;
  else t.endsAt = Date.now() + d * 1000;
  lastTick = null;
  persist();
  renderRestTimer();
}

export function togglePause() {
  const t = active();
  if (!t || t.over) return;
  if (t.paused != null) {
    t.endsAt = Date.now() + t.paused;
    t.paused = null;
  } else {
    t.paused = Math.max(0, t.endsAt - Date.now());
  }
  persist();
  renderRestTimer();
}

export function setRestExpanded(on) {
  const want = !!on;
  if (settings().restTimerExpanded === want && root() && root().classList.contains("is-full") === want) return;
  settings().restTimerExpanded = want;
  persist();
  renderRestTimer();
  // foco: no botão principal ao abrir; de volta ao botão de expandir ao minimizar
  const target = want ? document.getElementById("restFullPause") : document.getElementById("restExpand");
  if (target) {
    try {
      target.focus({ preventScroll: true });
    } catch (e) {}
  }
}

/* ---------- aviso por leitor de tela ---------- */
/* Anuncia o fim do descanso para leitor de tela numa região aria-live="polite" que fica no index.html
   (#restLive): ela precisa existir antes da mudança de texto e não pode estar dentro do #restTimerRoot,
   que é esvaziado ao terminar. Só escreve texto: o foco não se mexe. O texto é colocado depois de um
   instante e apagado depois, para a mesma frase ser anunciada de novo no próximo descanso. */
const ANNOUNCE_DELAY_MS = 100;
const ANNOUNCE_CLEAR_MS = 5000;
let announceTimers = [];

function announce(msg) {
  const live = document.getElementById("restLive");
  if (!live) return;
  announceTimers.forEach(clearTimeout);
  live.textContent = "";
  announceTimers = [
    setTimeout(() => {
      live.textContent = msg;
    }, ANNOUNCE_DELAY_MS),
    setTimeout(() => {
      live.textContent = "";
    }, ANNOUNCE_CLEAR_MS)
  ];
}

/* ---------- fim do descanso ---------- */
/* Só apita se o descanso acabou agora: ao voltar para o app minutos depois,
   um beep atrasado seria confuso (o toast e a vibração continuam como antes). */
const BEEP_MAX_LATE_MS = 3000;

export function finishRestTimer(rootEl) {
  const t = active();
  const lateMs = t ? -restRemainingMs(t) : 0;
  const fresh = lateMs < BEEP_MAX_LATE_MS;
  if (fresh || !settings().restOvertime) {
    haptic([200, 100, 200]);
    if (settings().beepEnabled !== false && fresh) playBeep();
    notifyViaServiceWorker("Descanso acabou", "Bora pra próxima série.", "fim-descanso");
    // voltou ao app depois do fim: diz há quanto tempo acabou (o beep atrasado continua desligado)
    if (!fresh) {
      const s = Math.round(lateMs / 1000);
      showToast(`Descanso acabou há ${s < 60 ? s + "s" : Math.floor(s / 60) + " min"} — próxima série!`);
    } else showToast("Descanso acabou — próxima série!");
    announce("Descanso acabou. Próxima série.");
  }
  // tempo extra (Ajustes → Treino): o timer continua na tela contando quanto passou do fim
  if (t && settings().restOvertime && lateMs < OVERTIME_MAX_MS) {
    t.over = true;
    t.paused = null;
    persist();
    return false;
  }
  settings().restTimerActive = null;
  clearTick();
  persist();
  rootEl.innerHTML = "";
  rootEl.classList.remove("is-full");
  setFullOn(false);
  applyRestLayout(rootEl, false);
  return true;
}

/* ---------- posição da barra compacta ---------- */
/* Acima da tab bar (que ela cobriria por inteiro) ou, com a folha do dia aberta (a tab bar fica sob o
   fundo escuro), rente ao rodapé. A altura da tab bar é medida, então acompanha safe-area e mudanças de tamanho. */
const GAP_ABOVE_TABBAR = 8;
const layoutCache = { on: false, bottom: "" };

function restBottomValue() {
  if (document.querySelector(".sheet-backdrop")) return "calc(10px + env(safe-area-inset-bottom))";
  const bar = document.getElementById("tabBar");
  const r = bar && bar.getBoundingClientRect();
  if (!r || r.height <= 0) return "";
  return Math.max(0, Math.round(document.documentElement.clientHeight - r.top + GAP_ABOVE_TABBAR)) + "px";
}

export function applyRestLayout(rootEl, on) {
  const html = document.documentElement;
  if (!on) {
    if (layoutCache.on) html.classList.remove("rest-on");
    rootEl.style.removeProperty("--rest-bottom");
    layoutCache.on = false;
    layoutCache.bottom = "";
    return;
  }
  if (!layoutCache.on) {
    html.classList.add("rest-on");
    layoutCache.on = true;
  }
  const bottom = restBottomValue();
  if (bottom !== layoutCache.bottom) {
    layoutCache.bottom = bottom;
    if (bottom) rootEl.style.setProperty("--rest-bottom", bottom);
    else rootEl.style.removeProperty("--rest-bottom");
  }
}

/* tela cheia aberta: trava a rolagem do fundo */
function setFullOn(on) {
  document.documentElement.classList.toggle("rest-full-on", !!on);
}

/* ---------- montagem (uma vez por descanso) ---------- */
const root = () => document.getElementById("restTimerRoot");

function btn(id, cls, label, inner, extra = "") {
  return `<button type="button" class="${cls}" id="${id}" aria-label="${label}" ${extra}>${inner}</button>`;
}

export function buildRestTimerDom(rootEl) {
  rootEl.innerHTML = `<div class="rest-timer" role="timer" aria-label="Descanso">
      <button type="button" class="rest-main" id="restExpand" aria-label="Expandir o timer de descanso" aria-expanded="false">
        <span class="rest-ring">
          <svg viewBox="0 0 44 44" aria-hidden="true">
            <circle class="ring-bg" cx="22" cy="22" r="${R_MINI}"/>
            <circle class="ring-fg" id="restRingFg" cx="22" cy="22" r="${R_MINI}" stroke-dasharray="${C_MINI}" stroke-dashoffset="0"/>
          </svg>
          <span class="rest-exp-ico">${SVG.expand}</span>
        </span>
        <span class="rest-info">
          <span class="rest-label" id="restLabel">descanso</span>
          <span class="rest-time" id="restTime"></span>
        </span>
      </button>
      ${btn("restMinus15", "rest-btn rest-adj", "Tirar 15 segundos", "−15")}
      ${btn("restPlus30", "rest-btn rest-adj", "Somar 15 segundos", "+15")}
      ${btn("restPause", "rest-btn rest-ico", "Pausar o descanso", SVG.pause)}
      ${btn("restStop", "rest-btn primary", "Pular o descanso", "pular")}
    </div>`;
  const on = (id, fn) => {
    const el = document.getElementById(id);
    if (el)
      el.addEventListener("click", (ev) => {
        haptic(6);
        fn(ev);
      });
  };
  on("restExpand", () => setRestExpanded(true));
  on("restStop", () => stopRestTimer());
  on("restMinus15", () => adjustRest(-15));
  on("restPlus30", () => adjustRest(15));
  on("restPause", () => togglePause());
}

/* tela cheia: só existe no DOM enquanto está aberta (fechada, nenhum botão dela entra no Tab) */
function buildFullDom(rootEl) {
  const presets = PRESETS.map((s) => `<button type="button" class="rf-preset" data-rest-preset="${s}" aria-pressed="false">${fmtDur(s)}</button>`).join("");
  rootEl.insertAdjacentHTML("beforeend", `<section class="rest-full" id="restFull" role="dialog" aria-modal="true" aria-labelledby="restFullTitle">
      <div class="rf-top" id="restFullGrab">
        <span class="rf-grab" aria-hidden="true"></span>
        <div class="rf-head">
          <div class="rf-titles">
            <h2 class="rf-title" id="restFullTitle">Descanso</h2>
            <p class="rf-ex" id="restFullEx"></p>
          </div>
          ${btn("restFullSound", "rf-icon", "Som do descanso", SVG.bell, 'aria-pressed="true"')}
          ${btn("restMinimize", "rf-icon", "Minimizar o timer", SVG.minimize)}
        </div>
      </div>
      <div class="rf-clock">
        <svg class="rf-ring" viewBox="0 0 220 220" aria-hidden="true">
          <circle class="ring-bg" cx="110" cy="110" r="${R_FULL}"/>
          <circle class="ring-fg" id="restFullRing" cx="110" cy="110" r="${R_FULL}" stroke-dasharray="${C_FULL}" stroke-dashoffset="0"/>
        </svg>
        <div class="rf-center">
          <span class="rf-state" id="restFullState">descanso</span>
          <span class="rf-time" id="restFullTime"></span>
          <span class="rf-sub" id="restFullSub"></span>
        </div>
      </div>
      <div class="rf-adj" role="group" aria-label="Ajustar o tempo">
        ${btn("restFullM30", "rf-chip", "Tirar 30 segundos", "−30s", 'data-rest-adj="-30"')}
        ${btn("restFullM15", "rf-chip", "Tirar 15 segundos", "−15s", 'data-rest-adj="-15"')}
        ${btn("restFullP15", "rf-chip", "Somar 15 segundos", "+15s", 'data-rest-adj="15"')}
        ${btn("restFullP30", "rf-chip", "Somar 30 segundos", "+30s", 'data-rest-adj="30"')}
      </div>
      <div class="rf-presets" role="group" aria-label="Recomeçar com um tempo pronto">${presets}</div>
      <div class="rf-controls">
        ${btn("restFullRestart", "rf-ctl", "Reiniciar o descanso", SVG.restart + "<span>Reiniciar</span>")}
        ${btn("restFullPause", "rf-ctl rf-main", "Pausar o descanso", SVG.pause)}
        ${btn("restFullSkip", "rf-ctl", "Pular o descanso", SVG.skip + "<span>Pular</span>")}
      </div>
      <p class="rf-next" id="restFullNext"></p>
    </section>`);

  const on = (id, fn) => {
    const el = document.getElementById(id);
    if (el)
      el.addEventListener("click", (ev) => {
        haptic(6);
        fn(ev);
      });
  };
  on("restMinimize", () => setRestExpanded(false));
  on("restFullSkip", () => stopRestTimer());
  on("restFullPause", () => togglePause());
  on("restFullRestart", () => setRest(null));
  on("restFullSound", () => {
    settings().beepEnabled = settings().beepEnabled === false;
    persist();
    renderRestTimer();
  });
  const panel = document.getElementById("restFull");
  panel.querySelectorAll("[data-rest-adj]").forEach((b) => b.addEventListener("click", () => (haptic(6), adjustRest(parseInt(b.dataset.restAdj, 10)))));
  panel.querySelectorAll("[data-rest-preset]").forEach((b) => b.addEventListener("click", () => (haptic(6), setRest(parseInt(b.dataset.restPreset, 10)))));

  // arrastar para baixo no topo da tela cheia minimiza (sem animação em JS: o CSS cuida da transição)
  const grab = document.getElementById("restFullGrab");
  let y0 = null;
  grab.addEventListener("touchstart", (e) => (y0 = e.touches[0].clientY), { passive: true });
  grab.addEventListener(
    "touchend",
    (e) => {
      if (y0 != null && e.changedTouches[0].clientY - y0 > 70) setRestExpanded(false);
      y0 = null;
    },
    { passive: true }
  );
}

/* ---------- teclado na tela cheia: Esc minimiza, espaço pausa, Tab fica dentro ---------- */
function fullOpen() {
  const r = root();
  return !!(r && r.classList.contains("is-full") && active());
}
function onKey(ev) {
  if (!fullOpen()) return;
  const panel = document.getElementById("restFull");
  if (ev.key === "Escape") {
    ev.preventDefault();
    ev.stopPropagation(); // a folha do dia não fecha junto
    setRestExpanded(false);
    return;
  }
  const tag = (document.activeElement && document.activeElement.tagName) || "";
  if ((ev.key === " " || ev.key === "k") && !/INPUT|TEXTAREA|SELECT/.test(tag) && !(document.activeElement || {}).closest?.("button")) {
    ev.preventDefault();
    togglePause();
    return;
  }
  if (ev.key === "Tab" && panel) {
    const items = [...panel.querySelectorAll("button:not([disabled])")].filter((b) => !b.hidden);
    if (!items.length) return;
    const a = document.activeElement;
    const first = items[0];
    const last = items[items.length - 1];
    let to = null;
    if (!panel.contains(a)) to = first;
    else if (ev.shiftKey && a === first) to = last;
    else if (!ev.shiftKey && a === last) to = first;
    ev.stopPropagation(); // o trap da folha do dia não disputa o foco
    if (to) {
      ev.preventDefault();
      to.focus();
    }
  }
}
if (typeof document !== "undefined") document.addEventListener("keydown", onKey, true);

/* ---------- tique de contagem e intervalo ---------- */
let lastTick = null;
function clearTick() {
  if (store.restTimerInterval) {
    clearInterval(store.restTimerInterval);
    store.restTimerInterval = null;
  }
  lastTick = null;
}
function countdownCue(remainS, t) {
  if (t.paused != null || t.over || remainS > CRIT_S || remainS <= 0 || remainS === lastTick) return;
  lastTick = remainS;
  if (settings().beepEnabled !== false && settings().restCountdownBeeps !== false) playTick();
  haptic(15);
}

const setText = (id, txt) => {
  const el = document.getElementById(id);
  if (el && el.textContent !== txt) el.textContent = txt;
};
const setAttr = (el, k, v) => {
  if (el && el.getAttribute(k) !== v) el.setAttribute(k, v);
};
const setIcon = (id, html, label) => {
  const el = document.getElementById(id);
  if (!el) return;
  if (el.dataset.ico !== label) {
    el.dataset.ico = label;
    el.innerHTML = html;
  }
  setAttr(el, "aria-label", label);
};

/* ---------- desenho (a cada 250 ms enquanto houver descanso) ---------- */
export function renderRestTimer() {
  const r = root();
  if (!r) return;
  const t = active();
  if (!t) {
    r.innerHTML = "";
    r.classList.remove("is-full");
    setFullOn(false);
    applyRestLayout(r, false);
    clearTick();
    return;
  }
  const remainMs = restRemainingMs(t);
  if (!t.over && remainMs <= 0) {
    if (finishRestTimer(r)) return;
  }
  if (t.over && -remainMs >= OVERTIME_MAX_MS) {
    stopRestTimer();
    return;
  }
  if (!r.firstElementChild) buildRestTimerDom(r);

  const full = settings().restTimerExpanded === true;
  r.classList.toggle("is-full", full);
  setFullOn(full);
  let panel = document.getElementById("restFull");
  if (full && !panel) {
    buildFullDom(r);
    panel = document.getElementById("restFull");
  } else if (!full && panel) panel.remove();
  const mini = r.querySelector(".rest-timer");
  if (mini && mini.hidden !== full) mini.hidden = full;
  setAttr(document.getElementById("restExpand"), "aria-expanded", String(full));
  applyRestLayout(r, !full);

  const over = !!t.over;
  const paused = t.paused != null;
  const remainS = over ? 0 : Math.max(0, Math.ceil(remainMs / 1000));
  const overS = over ? Math.floor(-remainMs / 1000) : 0;
  const phase = over ? "over" : paused ? "paused" : remainS <= CRIT_S ? "crit" : remainS <= WARN_S ? "warn" : "run";
  if (r.dataset.phase !== phase) r.dataset.phase = phase;

  const txt = over ? "+" + fmt(overS) : fmt(remainS);
  const pct = over ? 1 : Math.min(1, Math.max(0, remainMs / (t.duration * 1000)));
  const name = (t.info && t.info.name) || "";
  const stateTx = over ? "tempo extra" : paused ? "pausado" : "descanso";

  // compacto
  setText("restTime", txt);
  setText("restLabel", name && !over && !paused ? name : stateTx);
  const fg = document.getElementById("restRingFg");
  if (fg) fg.style.strokeDashoffset = String(C_MINI * (1 - pct));
  setIcon("restPause", paused ? SVG.play : SVG.pause, paused ? "Continuar o descanso" : "Pausar o descanso");
  const stop = document.getElementById("restStop");
  if (stop && stop.textContent !== (over ? "ok" : "pular")) stop.textContent = over ? "ok" : "pular";
  setAttr(stop, "aria-label", over ? "Encerrar o tempo extra" : "Pular o descanso");
  ["restMinus15", "restPlus30", "restPause"].forEach((id) => {
    const b = document.getElementById(id);
    if (b && b.hidden !== over) b.hidden = over;
  });

  // expandido
  if (full) {
    setText("restFullTime", txt);
    setText("restFullState", stateTx);
    setText("restFullTitle", over ? "Descanso acabou" : "Descanso");
    setText("restFullEx", name);
    let sub;
    if (over) sub = `de ${fmt(t.duration)}\nhora da próxima série`;
    else if (paused) sub = `de ${fmt(t.duration)}\ntoque em ▶ para continuar`;
    else {
      const end = new Date(Date.now() + remainMs);
      sub = `de ${fmt(t.duration)}\ntermina às ${pad(end.getHours())}:${pad(end.getMinutes())}`;
    }
    setText("restFullSub", sub);
    setText("restFullNext", (t.info && t.info.next) || "");
    const ring = document.getElementById("restFullRing");
    if (ring) ring.style.strokeDashoffset = String(C_FULL * (1 - pct));
    setIcon("restFullPause", paused ? SVG.play : SVG.pause, paused ? "Continuar o descanso" : "Pausar o descanso");
    const pb = document.getElementById("restFullPause");
    if (pb) pb.disabled = over;
    const soundOn = settings().beepEnabled !== false;
    setIcon("restFullSound", soundOn ? SVG.bell : SVG.bellOff, soundOn ? "Som do descanso: ligado" : "Som do descanso: desligado");
    setAttr(document.getElementById("restFullSound"), "aria-pressed", String(soundOn));
    r.querySelectorAll("[data-rest-adj]").forEach((b) => {
      const dis = over || (parseInt(b.dataset.restAdj, 10) < 0 && remainS <= 1);
      if (b.disabled !== dis) b.disabled = dis;
    });
    r.querySelectorAll("[data-rest-preset]").forEach((b) => setAttr(b, "aria-pressed", String(!over && parseInt(b.dataset.restPreset, 10) === t.duration)));
    const sk = document.getElementById("restFullSkip");
    if (sk && sk.dataset.over !== String(over)) {
      sk.dataset.over = String(over);
      sk.innerHTML = SVG.skip + `<span>${over ? "Encerrar" : "Pular"}</span>`;
      sk.setAttribute("aria-label", over ? "Encerrar o tempo extra" : "Pular o descanso");
    }
  }

  countdownCue(remainS, t);
  if (!store.restTimerInterval) store.restTimerInterval = setInterval(renderRestTimer, TICK_MS);
}
