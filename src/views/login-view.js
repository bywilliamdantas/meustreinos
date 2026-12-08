import { chooseRole, completeLink, doLogin, doLoginPin, doSendReset, readRememberedUser, readSession } from "../auth/session.js";
import { usernameForEmail } from "../auth/account.js";
import { authErrorMessage, loadProvider, MIN_PASSWORD } from "../auth/provider.js";
import { hasPin } from "../auth/pin.js";
import { ICONS } from "../data/icons.js";
import { store } from "../store.js";
import { showToast } from "../ui/toast.js";
import { escapeAttr, escapeHtml } from "../utils/dom.js";

/* ============================================================
   LOGIN
   ============================================================ */
export function renderLogin() {
  const app = document.getElementById("app");
  const bar = document.getElementById("tabBar");
  if (bar) bar.innerHTML = "";
  if (!app) return;
  if (store.resetCode) return renderResetPassword(app);
  if (store.linkPending) return renderLinkProfile(app);
  if (store.rolePending) return renderRoleChoice(app);
  if (store.forgotMode) return renderForgot(app);
  app.innerHTML = `<div class="login-wrap">
    <div class="login-logo"><img src="icons/logo.png" alt="Meus Treinos" width="104" height="104" draggable="false"></div>
    <h1 class="login-title">Meus <span class="accent">Treinos</span></h1>
    <p class="login-sub">Sua evolução começa aqui!</p>

    <form class="login-form" id="loginForm" method="post" action="#" autocomplete="on">
      <label class="login-input-wrap">
        <span class="li-icon">${ICONS.user}</span>
        <input type="email" id="loginUser" name="email" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="email" placeholder="E-mail" aria-label="E-mail">
      </label>

      <label class="login-input-wrap">
        <span class="li-icon">${ICONS.lock}</span>
        <input type="password" id="loginPass" name="password" autocomplete="current-password" placeholder="Senha">
        <button type="button" class="pw-toggle" id="loginPwToggle" aria-label="mostrar senha">${ICONS.eye}</button>
      </label>

      <label class="login-input-wrap hidden" id="loginPinWrap">
        <span class="li-icon">${ICONS.lock}</span>
        <input type="password" id="loginPin" name="pin" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" placeholder="PIN de 4 dígitos" aria-label="PIN de 4 dígitos">
      </label>
      <a href="#" class="login-mode-link hidden" id="loginModeLink"></a>

      <label class="login-keep-row">
        <span class="switch lg">
          <input type="checkbox" id="loginKeep" checked>
          <span class="slider"></span>
        </span>
        <span>Manter conectado</span>
      </label>

      ${store.authError ? `<div class="login-error" role="alert">${escapeHtml(store.authError)}</div>` : ""}
      ${store.authInfo ? `<div class="login-info" role="status">${escapeHtml(store.authInfo)}</div>` : ""}

      <button type="submit" class="cta-btn" id="loginSubmit" ${store.authBusy ? "disabled" : ""}>${store.authBusy ? "Aguarde…" : "Entrar"}</button>
      <button type="button" class="login-forgot" id="loginForgot" ${store.authBusy ? "disabled" : ""}>Esqueci minha senha</button>
    </form>

    <div class="login-footer">
      Ainda não tem uma conta?<br>
      <a href="#" id="loginHelpLink">Fale com o seu treinador</a>
    </div>
    <div class="login-copyright">© 2026 William Dantas · Todos os direitos reservados</div>
  </div>`;
  const userInput = document.getElementById("loginUser");
  const passInput = document.getElementById("loginPass");
  const pinInput = document.getElementById("loginPin");
  const remembered = store.loginUser || readRememberedUser();
  if (remembered && !userInput.value) userInput.value = remembered;
  // PIN só aparece para quem tem PIN neste aparelho; a senha sempre está a um toque.
  const pinUser = () => usernameForEmail(userInput.value.trim()) || "";
  const pinMode = () => !!pinUser() && hasPin(pinUser()) && store.loginMode !== "password";
  const applyMode = () => {
    const withPin = pinMode();
    const canSwitch = !!pinUser() && hasPin(pinUser());
    document.getElementById("loginPinWrap").classList.toggle("hidden", !withPin);
    passInput.closest("label").classList.toggle("hidden", withPin);
    const link = document.getElementById("loginModeLink");
    link.classList.toggle("hidden", !canSwitch);
    link.textContent = withPin ? "Entrar com senha" : "Entrar com PIN";
  };
  applyMode();
  userInput.addEventListener("input", () => {
    store.loginMode = null;
    applyMode();
  });
  document.getElementById("loginModeLink").addEventListener("click", (e) => {
    e.preventDefault();
    store.loginMode = pinMode() ? "password" : "pin";
    applyMode();
    (pinMode() ? pinInput : passInput).focus();
  });
  const submitPin = () => {
    if (store.authBusy) return;
    doLoginPin(userInput.value, pinInput.value, document.getElementById("loginKeep").checked);
  };
  pinInput.addEventListener("input", () => {
    pinInput.value = pinInput.value.replace(/\D/g, "").slice(0, 4);
    if (pinInput.value.length === 4) submitPin();
  });
  // O <form> real é o que faz o navegador/iCloud Keychain oferecer salvar e
  // preencher usuário e senha. O submit (botão Entrar ou Enter) cai aqui.
  document.getElementById("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (store.authBusy) return;
    if (pinMode()) return submitPin();
    await doLogin(userInput.value, passInput.value, document.getElementById("loginKeep").checked);
  });
  document.getElementById("loginPwToggle").addEventListener("click", () => {
    const show = passInput.type === "password";
    passInput.type = show ? "text" : "password";
    document.getElementById("loginPwToggle").innerHTML = show ? ICONS.eyeOff : ICONS.eye;
  });
  document.getElementById("loginForgot").addEventListener("click", () => {
    if (store.authBusy) return;
    store.forgotMode = true;
    store.loginUser = userInput.value.trim();
    store.authError = "";
    store.authInfo = "";
    renderLogin();
  });
  const helpLink = document.getElementById("loginHelpLink");
  if (helpLink)
    helpLink.addEventListener("click", (e) => {
      e.preventDefault();
      showToast("Fale com seu treinador para criar seu acesso");
    });
  if (!store.authBusy) (userInput.value ? (pinMode() ? pinInput : passInput) : userInput).focus();
}

/* ============================================================
   BOOT
   ============================================================ */

/* ============================================================
   PRIMEIRO LOGIN POR E-MAIL (v10.5): de quem são os treinos deste aparelho?
   ============================================================ */
function renderLinkProfile(app) {
  const lp = store.linkPending;
  const opt = (u, label, sub, checked) => `<label class="link-opt">
      <input type="radio" name="linkProfile" value="${escapeAttr(u)}" ${checked ? "checked" : ""}>
      <span class="link-opt-text"><strong>${escapeHtml(label)}</strong>${sub ? `<span>${escapeHtml(sub)}</span>` : ""}</span>
    </label>`;
  app.innerHTML = `<div class="login-wrap link-wrap">
    <h1 class="login-title">Seus treinos</h1>
    <p class="login-sub">Conectado como <strong>${escapeHtml(lp.fb.email)}</strong>. Este aparelho já tem treinos salvos. Qual perfil é seu?</p>
    <form class="login-form" id="linkForm">
      <div class="link-opts">
        ${lp.options.map((u) => opt(u, u, "treinos salvos neste aparelho", u === lp.suggested)).join("")}
        ${opt("", "Nenhum destes", "começar do zero com esta conta", !lp.suggested)}
      </div>
      <p class="link-note">É feito só uma vez: depois, esta conta abre sempre o mesmo perfil, em qualquer aparelho.</p>
      <button type="submit" class="cta-btn" id="linkSubmit">Continuar</button>
    </form>
  </div>`;
  document.getElementById("linkForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const sel = document.querySelector('input[name="linkProfile"]:checked');
    document.getElementById("linkSubmit").disabled = true;
    completeLink(sel ? sel.value : null);
  });
}

/* ============================================================
   NOVA SENHA pelo link do e-mail (?mode=resetPassword&oobCode=…)
   ============================================================ */
export function readResetCodeFromUrl() {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get("mode") === "resetPassword" && q.get("oobCode")) return q.get("oobCode");
  } catch (e) {}
  return null;
}

function clearResetUrl() {
  try {
    window.history.replaceState(null, "", window.location.pathname);
  } catch (e) {}
}

async function renderResetPassword(app) {
  app.innerHTML = `<div class="login-wrap">
    <h1 class="login-title">Nova senha</h1>
    <p class="login-sub" id="resetSub">Conferindo o link…</p>
    <form class="login-form hidden" id="resetForm">
      <label class="login-input-wrap">
        <span class="li-icon">${ICONS.lock}</span>
        <input type="password" id="resetPass" autocomplete="new-password" placeholder="Nova senha (mínimo ${MIN_PASSWORD})" aria-label="Nova senha">
      </label>
      <label class="login-input-wrap">
        <span class="li-icon">${ICONS.lock}</span>
        <input type="password" id="resetPass2" autocomplete="new-password" placeholder="Repita a nova senha" aria-label="Repita a nova senha">
      </label>
      <div class="login-error hidden" id="resetError" role="alert"></div>
      <button type="submit" class="cta-btn" id="resetSubmit">Salvar nova senha</button>
    </form>
    <button type="button" class="login-forgot" id="resetBack">Voltar para o login</button>
  </div>`;
  const $ = (id) => document.getElementById(id);
  const code = store.resetCode;
  const back = (info) => {
    store.resetCode = null;
    clearResetUrl();
    // já havia uma sessão aberta neste aparelho: recarrega para abrir o app normalmente
    if (readSession()) return window.location.reload();
    store.authInfo = info || "";
    renderLogin();
  };
  $("resetBack").addEventListener("click", () => back(""));
  const showErr = (msg) => {
    $("resetError").textContent = msg;
    $("resetError").classList.remove("hidden");
    $("resetSubmit").disabled = false;
  };
  let p, email;
  try {
    p = await loadProvider();
    email = await p.verifyResetCode(code);
  } catch (e) {
    $("resetSub").textContent = authErrorMessage(e);
    return;
  }
  if (store.resetCode !== code) return; // saiu da tela enquanto conferia
  $("resetSub").innerHTML = `Crie uma nova senha para <strong>${escapeHtml(email)}</strong>.`;
  $("resetForm").classList.remove("hidden");
  $("resetPass").focus();
  $("resetForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = $("resetPass").value;
    if (a.length < MIN_PASSWORD) return showErr(`A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`);
    if (a !== $("resetPass2").value) return showErr("As duas senhas não são iguais.");
    $("resetSubmit").disabled = true;
    try {
      await p.confirmReset(code, a);
    } catch (err) {
      return showErr(authErrorMessage(err));
    }
    store.loginUser = email;
    back("Senha alterada! Entre com a nova senha.");
  });
}

/* ============================================================
   CONTA ALUNO + GESTOR (v10.6): como quer entrar?
   ============================================================ */
function renderRoleChoice(app) {
  const rp = store.rolePending;
  app.innerHTML = `<div class="login-wrap link-wrap">
    <h1 class="login-title">Entrar como</h1>
    <p class="login-sub">Conectado como <strong>${escapeHtml(rp.fb.email)}</strong></p>
    <div class="role-opts">
      <button type="button" class="role-opt" data-role-choice="aluno">
        <span class="role-ico">${ICONS.dumbbell}</span>
        <span class="link-opt-text"><strong>Aluno</strong><span>Meus treinos, histórico e progresso</span></span>
      </button>
      <button type="button" class="role-opt" data-role-choice="gestor">
        <span class="role-ico">${ICONS.user}</span>
        <span class="link-opt-text"><strong>Gestor</strong><span>Cadastrar alunos e gerenciar acessos</span></span>
      </button>
    </div>
    <p class="link-note">Dá para trocar depois sem sair da conta.</p>
  </div>`;
  app.querySelectorAll("[data-role-choice]").forEach((b) =>
    b.addEventListener("click", () => {
      app.querySelectorAll("[data-role-choice]").forEach((x) => (x.disabled = true));
      chooseRole(b.dataset.roleChoice);
    })
  );
}

/* ============================================================
   RECUPERAR SENHA (v10.7): tela própria
   ============================================================ */
function renderForgot(app) {
  app.innerHTML = `<div class="login-wrap link-wrap forgot-wrap">
    <button type="button" class="forgot-back" id="forgotBack" aria-label="Voltar para o login">${ICONS.left}</button>
    <div class="forgot-ico">${ICONS.mailBig}</div>
    <h1 class="login-title">Recuperar senha</h1>
    <p class="login-sub">Digite seu e-mail para receber o link de criar uma nova senha.</p>
    <form class="login-form" id="forgotForm">
      <label class="login-input-wrap">
        <span class="li-icon">${ICONS.mail}</span>
        <input type="email" id="forgotEmail" inputmode="email" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="E-mail" aria-label="E-mail" value="${escapeAttr(store.loginUser || "")}">
      </label>
      ${store.authError ? `<div class="login-error" role="alert">${escapeHtml(store.authError)}</div>` : ""}
      ${store.authInfo ? `<div class="login-info" role="status">${escapeHtml(store.authInfo)}</div>` : ""}
      <button type="submit" class="cta-btn" id="forgotSubmit" ${store.authBusy ? "disabled" : ""}>${store.authBusy ? "Enviando…" : "Enviar link"}</button>
      <button type="button" class="login-forgot" id="forgotBackLink">Voltar para o login</button>
    </form>
  </div>`;
  const back = () => {
    store.forgotMode = false;
    store.loginUser = document.getElementById("forgotEmail").value.trim();
    store.authError = "";
    renderLogin();
  };
  document.getElementById("forgotBack").addEventListener("click", back);
  document.getElementById("forgotBackLink").addEventListener("click", back);
  document.getElementById("forgotForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!store.authBusy) doSendReset(document.getElementById("forgotEmail").value);
  });
  if (!store.authInfo) document.getElementById("forgotEmail").focus();
}
