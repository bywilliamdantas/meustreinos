/* ============================================================
   Painel do gestor (v10.6) — sem abas de treino.
   Cadastrar pessoas, liberar/bloquear acesso, mandar link de nova senha.
   O gestor NÃO vê os treinos de ninguém: só nome, e-mail, papéis e a data
   do último backup (regras do Firestore no README).
   ============================================================ */
import { authErrorMessage, isEmail, loadProvider, MIN_PASSWORD } from "../auth/provider.js";
import { appUrl, doLogout, switchRole } from "../auth/session.js";
import { ICONS } from "../data/icons.js";
import { store } from "../store.js";
import { showToast } from "../ui/toast.js";
import { escapeAttr, escapeHtml } from "../utils/dom.js";
import { openConfirm } from "./overlays/overlay-manager.js";
import { accountCardHtml } from "./tabs/ajustes-tab.js";

const when = (iso) => {
  if (!iso) return "nunca";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
};

const statusOf = (a) => (a.bloqueado ? "bloqueados" : !a.uid ? "pendentes" : "ativos");

function overviewHtml() {
  const list = store.gestorList || [];
  const count = (k) => list.filter((a) => statusOf(a) === k).length;
  const box = (n, label, cls) =>
    `<div class="go-card ${cls}"><span class="go-num">${store.gestorList ? n : "…"}</span><span class="go-label">${label}</span></div>`;
  return (
    box(list.length, "Pessoas", "") +
    box(count("ativos"), "Ativas", "ok") +
    box(count("pendentes"), "1º acesso pendente", "warn") +
    box(count("bloqueados"), "Bloqueadas", "err")
  );
}

export function renderGestorHtml() {
  const u = store.currentUser;
  return `<div class="gestor-page">
    <div class="gestor-head">
      <div>
        <h1 class="tab-title gestor-title">Gestão</h1>
        <div class="gestor-sub">${escapeHtml(u.email)}</div>
      </div>
      <div class="gestor-head-actions">
        ${u.roles && u.roles.aluno ? `<button type="button" class="footer-btn compact" id="gestorAsAlunoBtn">${ICONS.dumbbell} Aluno</button>` : ""}
        <button type="button" class="footer-btn compact" id="gestorLogoutBtn">${ICONS.logout} Sair</button>
      </div>
    </div>

    <p class="settings-section">Visão geral</p>
    <div class="gestor-overview" id="gestorOverview">${overviewHtml()}</div>
    <div id="gestorAlert"></div>

    <div class="section-title-row spaced"><h2 class="section-title m-0">Pessoas</h2><button type="button" class="toggle-visibility-btn" id="gestorReloadBtn">${ICONS.refresh}<span class="tvb-label">Atualizar</span></button></div>
    <label class="gestor-search">${ICONS.search}<input id="gestorSearch" type="search" placeholder="Buscar por nome ou e-mail" aria-label="Buscar pessoa" value="${escapeAttr(store.gestorQuery || "")}"></label>
    <div class="wf-seg gestor-filters" role="tablist" aria-label="Filtrar pessoas">
      ${[
        ["todos", "Todos"],
        ["ativos", "Ativos"],
        ["pendentes", "Pendentes"],
        ["bloqueados", "Bloqueados"]
      ]
        .map(
          ([k, l]) =>
            `<button type="button" role="tab" class="wf-chip ${(store.gestorFilter || "todos") === k ? "active" : ""}" aria-selected="${(store.gestorFilter || "todos") === k}" data-gfilter="${k}">${l}</button>`
        )
        .join("")}
    </div>
    <div class="card list gestor-list" id="gestorList"><div class="gestor-empty">Carregando…</div></div>

    <p class="settings-section">Ações</p>
    <button type="button" class="footer-btn primary gestor-add-toggle" id="gestorAddToggle" aria-expanded="${!!store.gestorAddOpen}">${ICONS.plus} Cadastrar pessoa</button>
    <form class="card gestor-form${store.gestorAddOpen ? "" : " hidden"}" id="gestorAddForm" autocomplete="off">
      <label class="cloud-field"><span>Nome</span><input id="gaNome" autocomplete="off" maxlength="40" placeholder="Ex.: Mariana"></label>
      <label class="cloud-field"><span>E-mail</span><input id="gaEmail" type="email" inputmode="email" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="pessoa@exemplo.com"></label>
      <label class="cloud-field"><span>Senha inicial (mínimo ${MIN_PASSWORD} caracteres)</span><input id="gaSenha" type="text" autocomplete="new-password" autocapitalize="off" spellcheck="false"></label>
      <label class="reminder-row"><span>Também é gestor</span><span class="switch"><input type="checkbox" id="gaGestor" aria-label="Também é gestor"><span class="slider"></span></span></label>
      <div class="pin-error" id="gaError" role="alert"></div>
      <button type="submit" class="footer-btn primary" id="gaSubmit">${ICONS.plus} Cadastrar</button>
      <div class="idle-hint">A pessoa entra com esse e-mail e a senha inicial, e pode trocar a senha em Ajustes → Conta e acesso. Se o e-mail já tiver conta no Firebase, o acesso é só liberado.</div>
    </form>

    <p class="settings-section">Minha conta</p>
    ${accountCardHtml()}
    <div class="app-footer">William Dantas - ©2026</div>
  </div>`;
}

function personRowHtml(a, me) {
  const isMe = a.email === String(me.email || "").toLowerCase();
  const st = statusOf(a);
  const stLabel = { ativos: "Ativo", pendentes: "1º acesso pendente", bloqueados: "Bloqueado" }[st];
  const open = store.gestorOpen === a.email;
  const tags = [a.aluno ? `<span class="g-tag">Aluno</span>` : "", a.gestor ? `<span class="g-tag gestor">Gestor</span>` : ""].join("");
  return `<div class="gestor-row ${st}${open ? " open" : ""}" data-email="${escapeAttr(a.email)}">
      <div class="gestor-row-top">
        <span class="g-avatar" aria-hidden="true">${escapeHtml((a.nome || a.email).charAt(0).toUpperCase())}</span>
        <div class="gestor-row-main">
          <div class="gestor-name">${escapeHtml(a.nome || a.email.split("@")[0])}${isMe ? ' <span class="g-me">(você)</span>' : ""}</div>
          <div class="gestor-email">${escapeHtml(a.email)}</div>
          <div class="gestor-tags"><span class="g-status ${st}">${stLabel}</span>${tags}</div>
          ${a.aluno ? `<div class="gestor-meta">Último backup: ${a.backupAt === undefined ? "…" : when(a.backupAt)}</div>` : ""}
        </div>
        <button type="button" class="icon-btn g-menu-btn" data-g-menu="${escapeAttr(a.email)}" aria-expanded="${open}" aria-label="Ações para ${escapeAttr(a.nome || a.email)}">${ICONS.more}</button>
      </div>
      ${
        open
          ? `<div class="gestor-row-actions" role="group" aria-label="Ações">
        <button type="button" class="footer-btn compact" data-g-action="reset" data-email="${escapeAttr(a.email)}">${ICONS.mail} Link de nova senha</button>
        ${isMe ? "" : `<button type="button" class="footer-btn compact" data-g-action="${a.gestor ? "ungestor" : "gestor"}" data-email="${escapeAttr(a.email)}">${a.gestor ? "Remover gestor" : "Tornar gestor"}</button>`}
        ${isMe ? "" : `<button type="button" class="footer-btn compact${a.bloqueado ? "" : " danger"}" data-g-action="${a.bloqueado ? "unblock" : "block"}" data-email="${escapeAttr(a.email)}">${a.bloqueado ? "Desbloquear" : "Bloquear"}</button>`}
      </div>`
          : ""
      }
    </div>`;
}

async function loadList() {
  const box = document.getElementById("gestorList");
  if (!box) return;
  let list;
  try {
    const p = await loadProvider();
    list = await p.listAccess();
    list.sort((x, y) => String(x.nome || x.email).localeCompare(String(y.nome || y.email), "pt-BR"));
    store.gestorList = list;
    paintList();
    // data do último backup de cada aluno (só o "meta"; nunca os treinos)
    await Promise.all(
      list.map(async (a) => {
        if (!a.aluno || !a.uid) return (a.backupAt = null);
        try {
          const m = await p.getBackupMeta(a.uid);
          a.backupAt = m ? m.savedAt : null;
        } catch (e) {
          a.backupAt = null;
        }
      })
    );
    if (store.gestorList === list) paintList();
  } catch (e) {
    box.innerHTML = `<div class="gestor-empty">${escapeHtml(authErrorMessage(e))}</div>`;
  }
}

function paintList() {
  const box = document.getElementById("gestorList");
  if (!box || !store.gestorList) return;
  const me = store.currentUser;
  const ov = document.getElementById("gestorOverview");
  if (ov) ov.innerHTML = overviewHtml();
  const pend = store.gestorList.filter((a) => statusOf(a) === "pendentes").length;
  const alertBox = document.getElementById("gestorAlert");
  if (alertBox)
    alertBox.innerHTML = pend
      ? `<div class="banner info backup-banner gestor-alert"><span class="banner-ico" aria-hidden="true">${ICONS.info}</span><span class="banner-text"><strong>${pend} ${pend === 1 ? "pessoa ainda não entrou" : "pessoas ainda não entraram"}</strong><span>Confirme se receberam o e-mail e a senha inicial.</span></span></div>`
      : "";
  const f = store.gestorFilter || "todos";
  const q = String(store.gestorQuery || "")
    .trim()
    .toLowerCase();
  const list = store.gestorList.filter((a) => (f === "todos" || statusOf(a) === f) && (!q || `${a.nome || ""} ${a.email}`.toLowerCase().includes(q)));
  box.innerHTML = list.length
    ? list.map((a) => personRowHtml(a, me)).join("")
    : `<div class="gestor-empty">${store.gestorList.length ? "Ninguém encontrado com esse filtro." : "Ninguém cadastrado ainda."}</div>`;
  box.querySelectorAll("[data-g-menu]").forEach((b) =>
    b.addEventListener("click", () => {
      store.gestorOpen = store.gestorOpen === b.dataset.gMenu ? null : b.dataset.gMenu;
      paintList();
    })
  );
  box.querySelectorAll("[data-g-action]").forEach((b) => b.addEventListener("click", () => onRowAction(b.dataset.gAction, b.dataset.email, b)));
}

async function onRowAction(action, email, btn) {
  const p = await loadProvider().catch(() => null);
  if (!p) return showToast(authErrorMessage({ code: "app/offline" }));
  if (action === "reset") {
    btn.disabled = true;
    try {
      await p.sendReset(email, appUrl());
      showToast(`Link de nova senha enviado para ${email}`);
    } catch (e) {
      showToast(authErrorMessage(e));
    }
    btn.disabled = false;
    return;
  }
  if (action === "gestor" || action === "ungestor") {
    const make = action === "gestor";
    openConfirm(
      make ? `Tornar ${email} gestor? A pessoa poderá cadastrar e bloquear acessos.` : `Remover o papel de gestor de ${email}?`,
      async () => {
        try {
          await p.setAccess(email, { gestor: make, aluno: true });
          showToast(make ? "Agora é gestor" : "Papel de gestor removido");
          loadList();
        } catch (e) {
          showToast(authErrorMessage(e));
        }
      },
      { yesLabel: make ? "Tornar gestor" : "Remover", noLabel: "Cancelar", yesStyle: make ? "" : "danger" }
    );
    return;
  }
  const block = action === "block";
  const run = async () => {
    try {
      await p.setAccess(email, { bloqueado: block });
      showToast(block ? "Acesso bloqueado" : "Acesso liberado");
      loadList();
    } catch (e) {
      showToast(authErrorMessage(e));
    }
  };
  if (block)
    openConfirm(`Bloquear ${email}? A pessoa não consegue mais entrar (os treinos dela não são apagados).`, run, {
      yesLabel: "Bloquear",
      noLabel: "Cancelar",
      yesStyle: "danger"
    });
  else run();
}

export function attachGestorHandlers() {
  const $ = (id) => document.getElementById(id);
  if (!$("gestorAddForm")) return;
  $("gestorLogoutBtn").addEventListener("click", () => openConfirm("Sair da conta?", () => doLogout(), { yesLabel: "Sair", noLabel: "Cancelar" }));
  const asAluno = $("gestorAsAlunoBtn");
  if (asAluno) asAluno.addEventListener("click", () => switchRole("aluno"));
  $("gestorReloadBtn").addEventListener("click", loadList);
  $("gestorSearch").addEventListener("input", (e) => {
    store.gestorQuery = e.target.value;
    paintList();
  });
  document.querySelectorAll("[data-gfilter]").forEach((b) =>
    b.addEventListener("click", () => {
      store.gestorFilter = b.dataset.gfilter;
      document.querySelectorAll("[data-gfilter]").forEach((x) => {
        x.classList.toggle("active", x === b);
        x.setAttribute("aria-selected", String(x === b));
      });
      paintList();
    })
  );
  $("gestorAddToggle").addEventListener("click", () => {
    store.gestorAddOpen = !store.gestorAddOpen;
    $("gestorAddForm").classList.toggle("hidden", !store.gestorAddOpen);
    $("gestorAddToggle").setAttribute("aria-expanded", String(!!store.gestorAddOpen));
    if (store.gestorAddOpen) $("gaNome").focus();
  });
  $("gestorAddForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = (m) => {
      $("gaError").textContent = m;
      $("gaSubmit").disabled = false;
    };
    const nome = $("gaNome").value.trim();
    const email = $("gaEmail").value.trim().toLowerCase();
    const senha = $("gaSenha").value;
    const gestor = $("gaGestor").checked;
    if (!nome) return err("Digite o nome.");
    if (!isEmail(email)) return err("E-mail inválido.");
    if (senha.length < MIN_PASSWORD) return err(`A senha inicial precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
    $("gaSubmit").disabled = true;
    $("gaError").textContent = "";
    let p;
    try {
      p = await loadProvider();
    } catch (ex) {
      return err(authErrorMessage(ex));
    }
    let uid = null;
    let existed = false;
    try {
      uid = (await p.createAccount(email, senha)).uid;
    } catch (ex) {
      if (!ex || ex.code !== "auth/email-already-in-use") return err(authErrorMessage(ex));
      existed = true; // conta já existe (criada no painel do Firebase): só libera o acesso
    }
    try {
      const data = { nome, aluno: true, gestor, bloqueado: false, criadoEm: new Date().toISOString(), criadoPor: store.currentUser.email };
      if (uid) data.uid = uid;
      await p.setAccess(email, data);
    } catch (ex) {
      return err(authErrorMessage(ex));
    }
    $("gestorAddForm").reset();
    $("gaSubmit").disabled = false;
    showToast(existed ? `Acesso liberado para ${email} (a conta já existia)` : `${nome} cadastrado(a). Passe o e-mail e a senha inicial.`);
    loadList();
  });
  loadList();
}
