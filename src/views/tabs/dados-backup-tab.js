import { BACKUP_EVERY_OPTIONS, normalizeBackupEvery } from "../../backup/backup-reminder.js";
import { storageStatusText } from "../../backup/storage-status.js";
import { ICONS } from "../../data/icons.js";
import { store } from "../../store.js";
import { escapeAttr, escapeHtml } from "../../utils/dom.js";
import { cloudConfigured, readCloudConfig } from "../../backup/cloud-sync.js";
import { readAccountBackupState } from "../../backup/account-backup.js";
import { storageUsageHtml } from "../storage-usage-view.js";

/* Tela Dados e backup (aberta a partir de Ajustes) — separado de render.js na v10.4 (antes, render() montava TODAS as abas a cada toque). */
export function renderDadosBackupTab() {
  /* -------- dados e backup -------- */
  const backupCount = store.backupCount;
  const storageLabel = storageStatusText();
  const cloud = readCloudConfig();
  const cloudOk = cloudConfigured(cloud);
  const when = (iso) => {
    if (!iso) return "nunca";
    const d = new Date(iso);
    return `${d.toLocaleDateString("pt-BR")} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
  };
  const cloudStatus = !cloudOk
    ? "Não configurado"
    : cloud.lastError
      ? `Último envio falhou: ${escapeHtml(cloud.lastError)}`
      : `Último envio: ${when(cloud.lastSyncAt)}`;
  const acc = readAccountBackupState();
  const u = store.currentUser;
  const accStatus = !u.uid
    ? "Conta não conectada"
    : acc.lastError
      ? `Último envio falhou: ${escapeHtml(acc.lastError)}`
      : `Último envio: ${when(acc.lastSyncAt)}`;
  const accountHtml = `<p class="settings-section">Backup na sua conta</p>
    <div class="card cloud-card">
      <div class="cloud-status${u.uid && !acc.lastError && acc.lastSyncAt ? " ok" : acc.lastError ? " err" : ""}">
        <span class="cloud-dot" aria-hidden="true"></span><span>${accStatus}</span>
      </div>
      ${
        u.uid
          ? `<div class="idle-hint">Guardado na conta <b>${escapeHtml(u.email)}</b>. Só você tem acesso. Em outro aparelho, é só entrar com o mesmo e-mail.</div>
      <label class="reminder-row">
        <span>Enviar sozinho ao finalizar cada treino</span>
        <span class="switch">
          <input type="checkbox" id="acctAutoToggle" ${acc.auto ? "checked" : ""} aria-label="Backup automático na conta">
          <span class="slider"></span>
        </span>
      </label>
      <div class="cloud-actions two">
        <button type="button" class="footer-btn primary" id="acctBackupNowBtn">${ICONS.upload} Enviar agora</button>
        <button type="button" class="footer-btn" id="acctRestoreBtn">${ICONS.download} Restaurar</button>
      </div>`
          : `<div class="idle-hint">Entre com seu e-mail para guardar seus treinos na sua conta, automaticamente.</div>
      <button type="button" class="footer-btn primary fb-connect-btn">Entrar com e-mail</button>`
      }
    </div>`;
  const cloudHtml = `<details class="drive-details"${cloudOk ? " open" : ""}><summary class="settings-section">Backup no Google Drive (opcional)</summary>
    <div class="card cloud-card">
      <div class="cloud-status${cloudOk && !cloud.lastError ? " ok" : cloud.lastError ? " err" : ""}">
        <span class="cloud-dot" aria-hidden="true"></span><span id="cloudStatusText">${cloudStatus}</span>
      </div>
      <label class="cloud-field"><span>URL do script (termina em /exec)</span>
        <input id="cloudUrlInput" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="${escapeAttr(cloud.url)}">
      </label>
      <label class="cloud-field"><span>Chave (a mesma definida no script)</span>
        <input id="cloudKeyInput" type="password" autocomplete="off" placeholder="mínimo 8 caracteres" value="${escapeAttr(cloud.key)}">
      </label>
      <label class="reminder-row mt-14">
        <span>Enviar sozinho ao finalizar cada treino</span>
        <span class="switch">
          <input type="checkbox" id="cloudAutoToggle" ${cloud.auto ? "checked" : ""} aria-label="Enviar backup automaticamente ao finalizar treino">
          <span class="slider"></span>
        </span>
      </label>
      <div class="cloud-actions">
        <button type="button" class="footer-btn" id="cloudSaveCfgBtn">Salvar</button>
        <button type="button" class="footer-btn" id="cloudUploadBtn"${cloudOk ? "" : " disabled"}>${ICONS.upload} Enviar agora</button>
        <button type="button" class="footer-btn" id="cloudRestoreBtn"${cloudOk ? "" : " disabled"}>${ICONS.download} Restaurar</button>
      </div>
      <div class="idle-hint">Grava o backup numa pasta do <b>seu</b> Google Drive, por um script que você publica uma vez (arquivo <code>tools/backup-nuvem.gs</code>, passo a passo no README). A chave fica só neste aparelho e não vai junto nos backups exportados.</div>
    </div></details>`;
  const dadosBackupHtml = `<button type="button" class="back-link" id="dadosBackupBackBtn">${ICONS.left} Ajustes</button>
    <h1 class="tab-title mt-2">Dados e Backup</h1>

    <div class="backup-hero">
      <span class="bh-icon">${ICONS.cloudCheck}</span>
      <span class="bh-info">
        <span class="bh-title">Backup ativo</span>
        <span class="bh-sub">Proteção do aparelho: ${escapeHtml(storageLabel)}</span>
      </span>
    </div>

    ${storageUsageHtml()}

    ${accountHtml}

    ${cloudHtml}

    <p class="settings-section">Lembrete de backup</p>
    <div class="card conta-extra">
      <div class="idle-row">
        <label class="reminder-row">
          <span>Sugerir backup</span>
          <select class="idle-select" id="backupEverySelect" aria-label="Frequência do lembrete de backup">
            ${BACKUP_EVERY_OPTIONS.map((n) => `<option value="${n}" ${n === normalizeBackupEvery(store.data.settings.backupEvery) ? "selected" : ""}>a cada ${n} treinos</option>`).join("")}
            <option value="0" ${normalizeBackupEvery(store.data.settings.backupEvery) === 0 ? "selected" : ""}>desligado</option>
          </select>
        </label>
        <div class="idle-hint">Ao finalizar um treino, o app sugere exportar um backup quando passar esse número de treinos ou de dias desde o último. Você pode adiar com “agora não”.</div>
      </div>
    </div>

    <p class="settings-section">Gerenciar dados</p>
    <div class="card list">
      <button type="button" class="settings-row" id="exportBtn">
        <span class="sr-icon">${ICONS.download}</span>
        <span class="sr-info">
          <span class="sr-title">Exportar meus dados</span>
          <span class="sr-sub">Baixar cópia dos seus treinos e histórico</span>
        </span>
        <span class="sr-chevron">${ICONS.right}</span>
      </button>
      <button type="button" class="settings-row" id="exportCsvBtn">
        <span class="sr-icon">${ICONS.download}</span>
        <span class="sr-info">
          <span class="sr-title">Exportar em CSV</span>
          <span class="sr-sub">Planilha com todas as séries registradas</span>
        </span>
        <span class="sr-chevron">${ICONS.right}</span>
      </button>
      <button type="button" class="settings-row" id="importBtn">
        <span class="sr-icon">${ICONS.upload}</span>
        <span class="sr-info">
          <span class="sr-title">Importar dados</span>
          <span class="sr-sub">Restaurar backup anterior</span>
        </span>
        <span class="sr-chevron">${ICONS.right}</span>
      </button>
      <button type="button" class="settings-row" id="openBackupsBtn">
        <span class="sr-icon">${ICONS.info}</span>
        <span class="sr-info">
          <span class="sr-title">Backups automáticos</span>
          <span class="sr-sub" id="autoBackupCountText">${backupCount} cópia(s) neste aparelho</span>
        </span>
        <span class="sr-chevron">${ICONS.right}</span>
      </button>
      <button type="button" class="settings-row" id="hardRefreshBtn">
        <span class="sr-icon">${ICONS.broom}</span>
        <span class="sr-info">
          <span class="sr-title">Limpar cache do app</span>
          <span class="sr-sub">Libera espaço — treinos e histórico não são apagados</span>
        </span>
        <span class="sr-chevron">${ICONS.right}</span>
      </button>
    </div>

    <input type="file" id="importFile" accept="application/json">`;
  return dadosBackupHtml;
}
