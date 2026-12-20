import { ICONS } from "../data/icons.js";
import { collectRecords, collectStats, WEEK_SETS_MAX, WEEK_SETS_MIN, weekGroupSets, weeklyVolume } from "../stats/stats.js";
import { store } from "../store.js";
import { colorFor, isCollapsed, sectionHeader, toneVars } from "../ui/helpers.js";
import { escapeAttr, escapeHtml } from "../utils/dom.js";
import { fmtVolume, fmtW, pad, unit } from "../utils/format.js";
import { badgeText } from "../workouts/workouts.js";

export function renderStatsCard() {
  if (isCollapsed("stats")) return sectionHeader("stats", "Estatísticas");
  const st = collectStats(store.statsRange);
  const hasAny = st.sets > 0 || st.cardioMin > 0;
  let body;
  if (!hasAny) {
    body = `<div class="sheet-empty m-0"><span class="sheet-empty-icon">${ICONS.chart}</span>Registre séries nos treinos para ver suas estatísticas.</div>`;
  } else {
    const entries = Object.keys(st.groups)
      .map((g) => [g, st.groups[g]])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
    const maxSets = entries.length ? entries[0][1] : 1;
    const wk = weeklyVolume(8);
    const maxVol = Math.max(1, ...wk.map((b) => b.volume));
    body = `<div class="stat-grid">
        <div><div class="sg-num">${escapeHtml(fmtVolume(st.volume))}</div><div class="sg-label">volume total</div></div>
        <div><div class="sg-num">${st.sets}</div><div class="sg-label">séries</div></div>
        <div><div class="sg-num">${st.sessions}</div><div class="sg-label">treinos</div></div>
      </div>
      ${st.cardioMin ? `<div class="sg-extra">${ICONS.cardio} ${st.cardioMin} min de cardio</div>` : ""}
      ${
        entries.length
          ? `<p class="bars-title">Séries por grupo muscular</p>
      <div class="hbars">${entries
        .map(
          ([g, n]) => `<div class="hbar-row">
        <span class="hbar-name">${escapeHtml(g)}</span>
        <span class="hbar-track"><span class="hbar-fill" style="--pct:${Math.max(4, Math.round((n / maxSets) * 100))}%"></span></span>
        <span class="hbar-val">${n}</span>
      </div>`
        )
        .join("")}</div>`
          : ""
      }
      <p class="bars-title">Volume por semana</p>
      <div class="vbars">${wk
        .map(
          (b, i) => `<div class="vbar-col" title="${escapeAttr(fmtVolume(b.volume))}">
        <span class="vbar-track"><span class="vbar-fill ${i === wk.length - 1 ? "current" : ""}" style="--pct:${b.volume ? Math.max(4, Math.round((b.volume / maxVol) * 100)) : 0}%"></span></span>
        <span class="vbar-label">${pad(b.start.getDate())}/${pad(b.start.getMonth() + 1)}</span>
      </div>`
        )
        .join("")}</div>`;
  }
  return (
    sectionHeader("stats", "Estatísticas") +
    `<div class="card">
    ${body}
  </div>`
  );
}

export function renderRecordsCard() {
  const recs = collectRecords();
  if (!recs.length) return "";
  if (isCollapsed("records")) return sectionHeader("records", "Recordes");
  return (
    sectionHeader("records", "Recordes") +
    `<div class="card records-card">
    ${recs
      .map(({ ex, pr, key }) => {
        const [, m, d] = pr.maxWeightDate.split("-").map(Number);
        return `<button type="button" class="record-row" data-role="openrecord" data-exid="${escapeAttr(ex.id)}" data-name="${escapeAttr(ex.name)}">
        <span class="record-ico">${ICONS.trophy}</span>
        <span class="record-name">${escapeHtml(ex.name)}</span>
        <span class="record-w" style="${toneVars(colorFor(key, store.data.order))}">${escapeHtml(badgeText(key))}</span>
        <span class="record-val">${fmtW(pr.maxWeight)} ${unit()}${pr.maxWeightReps ? " × " + pr.maxWeightReps : ""}</span>
        <span class="record-date">${d}/${m}</span>
      </button>`;
      })
      .join("")}
  </div>`
  );
}

/* v10.10: séries desta semana por grupo, com a faixa de 10–20 */
export function renderWeekGroupsCard() {
  const { start, end, groups } = weekGroupSets();
  if (!groups.length) return "";
  const title = "Séries da semana por grupo";
  if (isCollapsed("weekgroups")) return sectionHeader("weekgroups", title);
  const scale = Math.max(WEEK_SETS_MAX + 4, ...groups.map((g) => g.sets));
  const pct = (n) => Math.round((n / scale) * 100);
  const lbl = { low: "abaixo", ok: "na faixa", high: "acima" };
  const low = groups.filter((g) => g.status === "low").length;
  const ok = groups.filter((g) => g.status === "ok").length;
  const high = groups.filter((g) => g.status === "high").length;
  return (
    sectionHeader("weekgroups", title) +
    `<div class="card wg-card">
    <p class="wg-sub">${pad(start.getDate())}/${pad(start.getMonth() + 1)} a ${pad(end.getDate())}/${pad(end.getMonth() + 1)} · faixa de referência ${WEEK_SETS_MIN}–${WEEK_SETS_MAX} séries por grupo</p>
    <div class="wg-sum">${ok ? `<span class="wg-pill ok">${ok} na faixa</span>` : ""}${low ? `<span class="wg-pill low">${low} abaixo</span>` : ""}${high ? `<span class="wg-pill">${high} acima</span>` : ""}</div>
    <div class="wg-list">
      ${groups
        .map(
          (g) => `<div class="wg-row ${g.status}">
        <span class="wg-name">${escapeHtml(g.group)}</span>
        <span class="wg-track" aria-hidden="true"><span class="wg-fill" style="--pct:${Math.max(g.sets ? 3 : 0, pct(g.sets))}%"></span><span class="wg-tick" style="--pct:${pct(WEEK_SETS_MIN)}%"></span><span class="wg-tick" style="--pct:${pct(WEEK_SETS_MAX)}%"></span></span>
        <span class="wg-val">${g.sets}<span class="sr-only"> séries, ${lbl[g.status]} da faixa</span></span>
        <span class="wg-st" aria-hidden="true">${lbl[g.status]}</span>
      </div>`
        )
        .join("")}
    </div>
  </div>`
  );
}

/* v10.11: topo da aba Progresso — período (vale para as estatísticas) e atalhos para Treino e Corpo */
export function renderProgressTopBar() {
  return `<div class="prog-top">
    <div class="wf-seg prog-range" role="group" aria-label="Período das estatísticas">
      ${[7, 30, 90].map((d) => `<button type="button" class="wf-chip ${store.statsRange === d ? "active" : ""}" aria-pressed="${store.statsRange === d}" data-role="statsrange" data-days="${d}">${d} dias</button>`).join("")}
    </div>
    <nav class="prog-jump" aria-label="Ir para">
      <button type="button" class="prog-jump-btn" data-role="progjump" data-target="progTreino">Treino</button>
      <button type="button" class="prog-jump-btn" data-role="progjump" data-target="progCorpo">Corpo</button>
    </nav>
  </div>`;
}
