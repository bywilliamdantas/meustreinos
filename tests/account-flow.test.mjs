// v10.5 — conta por e-mail (Firebase falso): migração da sessão antiga, vínculo com o perfil do
// aparelho, esqueci/alterar senha, nova senha pelo link do e-mail e backup na conta.
// Sem argumento: roda todos os cenários, cada um num processo (o endereço da página muda entre eles).
import { spawnSync } from "child_process";
import { JSDOM } from "jsdom";
import fs from "fs";

const SCENARIOS = ["migrate", "reset", "newdevice", "gestor"];
const SCEN = process.argv[2];
if (!SCEN) {
  let bad = 0;
  for (const s of SCENARIOS) {
    const r = spawnSync(process.execPath, [new URL(import.meta.url).pathname, s], { encoding: "utf8" });
    process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
    if (r.status !== 0) bad++;
  }
  process.exit(bad ? 1 : 0);
}

const BASE = "https://bywilliamdantas.github.io/meustreinos/";
const url = SCEN === "reset" ? BASE + "?mode=resetPassword&oobCode=CODE-uw&apiKey=x&lang=pt-BR" : BASE;
const indexHtml = fs.readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const cleanedHtml = indexHtml.replace(/<script type="module".*?<\/script>/s, "").replace(/<link rel="stylesheet".*?>/s, "");
const dom = new JSDOM(cleanedHtml, { url, pretendToBeVisual: true });
const { window } = dom;
global.window = window;
global.document = window.document;
Object.defineProperty(global, "navigator", { value: window.navigator, writable: true, configurable: true });
global.localStorage = window.localStorage;
Object.defineProperty(global, "location", { value: window.location, writable: true, configurable: true });
global.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, addListener() {} }));
window.matchMedia = global.matchMedia;
global.CustomEvent = window.CustomEvent;
global.HTMLElement = window.HTMLElement;
global.requestAnimationFrame = (fn) => setTimeout(fn, 16);
global.cancelAnimationFrame = (id) => clearTimeout(id);
global.MutationObserver = window.MutationObserver;
global.getComputedStyle = window.getComputedStyle.bind(window);
global.Element = window.Element;
global.Node = window.Node;
window.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};
navigator.serviceWorker = { register: async () => ({ addEventListener() {}, waiting: null }), addEventListener() {}, controller: null };
global.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });

const { makeFakeAuth } = await import("./helpers/fake-auth.mjs");
const PASS = "senha-certa";
const fake = makeFakeAuth({
  accounts: [
    { uid: "uw", email: "williamadrianodantas@gmail.com", password: PASS, access: null }, // gestor inicial: liberação criada no 1º login
    { uid: "ux", email: "estranho@x.com", password: PASS, access: null } // conta criada por fora, sem liberação
  ]
});
window.__MT_FAKE_AUTH__ = fake;

const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const data = (name) => ({
  order: ["A"],
  workouts: { A: { name, exercises: [{ id: "e1", name: "Supino reto com barra", sets: "3", reps: "10", rest: "", mins: "", type: "strength" }] } },
  sessions: { [keyOf(new Date(Date.now() - 86400000))]: [{ id: "s1", letter: "A", log: { e1: [{ weight: 40, reps: 10, done: true }] }, startedAt: 1, endedAt: 3600001 }] }
});
if (SCEN === "migrate") {
  // aparelho com o login ANTIGO (apelido, sem conta) e os treinos do perfil "william"
  localStorage.setItem("gym-data:william", JSON.stringify(data("Peito do William")));
  localStorage.setItem("gym-data:mariana", JSON.stringify(data("Treino da Mariana")));
  localStorage.setItem("gym-session", JSON.stringify({ v: 2, username: "william", name: "William", lastOpenAt: Date.now() }));
}
if (SCEN === "reset") fake.resetCodes.set("CODE-uw", "williamadrianodantas@gmail.com"); // link recebido por e-mail
if (SCEN === "newdevice") {
  // conta que já tem perfil e backup na nuvem; aparelho vazio
  fake.profiles.set("uw", { username: "william", name: "William" });
  fake.backups.set("uw", { json: JSON.stringify(data("Treino vindo da nuvem")), savedAt: "2026-12-01T10:00:00.000Z" });
}

const errors = [];
process.on("unhandledRejection", (e) => errors.push("(promise) " + ((e && e.stack) || e)));
window.addEventListener("error", (e) => errors.push((e.error && e.error.stack) || e.message));
await import("../dist/app.js");
const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms));
await wait(800);

let fails = 0;
const check = (name, cond, extra = "") => {
  console.log((cond ? "OK   " : "FALHA") + ` - [${SCEN}] ` + name + (cond ? "" : " " + extra));
  if (!cond) fails++;
};
const $ = (s) => document.querySelector(s);
const onLogin = () => !!$(".login-wrap");
const text = () => document.getElementById("app").textContent;
const setVal = (el, v) => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, v);
  el.dispatchEvent(new window.Event("input", { bubbles: true }));
};
const login = async (email, pass) => {
  setVal($("#loginUser"), email);
  setVal($("#loginPass"), pass);
  $("#loginSubmit").click();
  await wait(700);
};
const sess = () => JSON.parse(localStorage.getItem("gym-session") || "null");

if (SCEN === "migrate") {
  check("sessão antiga continua aberta (ninguém é derrubado)", !onLogin());
  check("Início mostra o convite 'Novo login por e-mail'", /Novo login por e-mail/.test(text()));
  $(".fb-connect-btn").click();
  await wait();
  check("botão Entrar leva à tela de login por e-mail", onLogin() && $("#loginUser").type === "email");

  await login("williamadrianodantas@gmail.com", "errada");
  check("senha errada: mensagem genérica", /E-mail ou senha inválidos/.test($(".login-error")?.textContent || ""));

  await login("williamadrianodantas@gmail.com", PASS);
  check("conta do gestor inicial (aluno + gestor): pergunta como entrar", !!document.querySelector('[data-role-choice="aluno"]') && !!document.querySelector('[data-role-choice="gestor"]'));
  check("liberação do gestor inicial criada sozinha", fake.access.get("williamadrianodantas@gmail.com")?.gestor === true && fake.access.get("williamadrianodantas@gmail.com")?.uid === "uw");
  document.querySelector('[data-role-choice="aluno"]').click();
  await wait(600);
  check("1º login com treinos no aparelho: pergunta qual perfil é seu", !!$("#linkForm"));
  const opts = [...document.querySelectorAll('input[name="linkProfile"]')].map((i) => i.value);
  check("opções: os perfis do aparelho + começar do zero", JSON.stringify(opts) === JSON.stringify(["mariana", "william", ""]), JSON.stringify(opts));
  check("perfil sugerido pelo e-mail já vem marcado (william)", $('input[name="linkProfile"]:checked')?.value === "william");
  $("#linkSubmit").click();
  await wait(900);
  check("entrou no app com os treinos antigos do perfil", !onLogin() && /Peito do William/.test(text()));
  check("sessão agora tem a conta (uid/e-mail)", sess() && sess().uid === "uw" && sess().email === "williamadrianodantas@gmail.com", JSON.stringify(sess()));
  check("vínculo gravado na conta (perfil na nuvem)", fake.profiles.get("uw")?.username === "william");
  check("convite some depois do login por e-mail", !/Novo login por e-mail/.test(text()));

  // alterar senha (Ajustes → Conta e acesso)
  $('[data-role="gotab"][data-tab="ajustes"]').click();
  await wait();
  $('[data-role="ajustessection"][data-section="conta"]').click();
  await wait();
  check("Conta e acesso mostra o e-mail conectado", /williamadrianodantas@gmail.com/.test(text()) && !!$("#changePassForm"));
  setVal($("#cpCurrent"), "errada");
  setVal($("#cpNew"), "nova-senha-1");
  setVal($("#cpNew2"), "nova-senha-1");
  $("#changePassForm").dispatchEvent(new window.Event("submit", { cancelable: true }));
  await wait();
  check("senha atual errada é recusada", /Senha atual incorreta/.test($("#cpError").textContent));
  setVal($("#cpCurrent"), PASS);
  setVal($("#cpNew2"), "outra");
  $("#changePassForm").dispatchEvent(new window.Event("submit", { cancelable: true }));
  await wait();
  check("confirmação diferente é recusada", /não são iguais/.test($("#cpError").textContent));
  setVal($("#cpNew2"), "nova-senha-1");
  $("#changePassForm").dispatchEvent(new window.Event("submit", { cancelable: true }));
  await wait();
  check("senha alterada na conta", fake.calls.some((c) => c[0] === "changePassword") && /Senha alterada/.test($("#toast").textContent));
  $("#cpSendLinkBtn").click();
  await wait();
  check("'Esqueci a senha atual' manda o link para o e-mail da conta", fake.calls.some((c) => c[0] === "sendReset" && c[1] === "williamadrianodantas@gmail.com"));

  // backup na conta
  $("#ajustesBackBtn").click();
  await wait();
  $("#openDadosBackupBtn").click();
  await wait();
  check("Dados e backup mostra 'Backup na sua conta'", /Backup na sua conta/.test(text()) && !!$("#acctBackupNowBtn"));
  $("#acctBackupNowBtn").click();
  await wait(600);
  const saved = fake.backups.get("uw");
  check("Enviar agora grava o backup na conta", saved && /Peito do William/.test(saved.json));
  check("status mostra o último envio", /Último envio: \d/.test(text()), text().slice(0, 300));

  // finalizar treino faz backup automático
  fake.backups.delete("uw");
  $('[data-role="gotab"][data-tab="inicio"]').click();
  await wait();
  $("#dadosBackupBackBtn")?.click();
  $("#startBtn").click();
  await wait(400);
  $("#endBtn").click();
  await wait(400);
  if ($("#confirmYes")) {
    $("#confirmYes").click();
    await wait(400);
  }
  await wait(2200);
  check("ao finalizar o treino, backup automático na conta", !!fake.backups.get("uw"));

  // sair (sem PIN) desconecta a conta; entrar de novo vai direto, sem perguntar o perfil
  $('[data-role="gotab"][data-tab="ajustes"]').click();
  await wait();
  $("#openPerfilFromAjustesBtn").click();
  await wait();
  $("#logoutBtn").click();
  await wait();
  $("#confirmYes").click();
  await wait();
  check("sair sem PIN desconecta a conta", onLogin() && fake.calls.some((c) => c[0] === "signOut"));
  check("e-mail lembrado no campo", $("#loginUser").value === "williamadrianodantas@gmail.com");
  setVal($("#loginPass"), "nova-senha-1");
  $("#loginSubmit").click();
  await wait(700);
  document.querySelector('[data-role-choice="aluno"]')?.click();
  await wait(700);
  check("2º login vai direto ao perfil certo (sem perguntar), abrindo no Início", !onLogin() && /Peito do William/.test(text()) && !!$("#heroCard"));

  // esqueci minha senha (tela de login)
  $('[data-role="gotab"][data-tab="ajustes"]').click();
  await wait();
  $("#openPerfilFromAjustesBtn").click();
  await wait();
  $("#logoutBtn").click();
  await wait();
  $("#confirmYes").click();
  await wait();
  $("#loginForgot").click();
  await wait();
  check("'Esqueci minha senha' abre a tela própria 'Recuperar senha'", /Recuperar senha/.test(text()) && !!$("#forgotForm"));
  setVal($("#forgotEmail"), "");
  $("#forgotForm").dispatchEvent(new window.Event("submit", { cancelable: true }));
  await wait();
  check("recuperar senha sem e-mail: pede um e-mail válido", /e-mail válido/.test($(".login-error")?.textContent || ""));
  setVal($("#forgotEmail"), "williamadrianodantas@gmail.com");
  $("#forgotForm").dispatchEvent(new window.Event("submit", { cancelable: true }));
  await wait();
  const sent = fake.calls.filter((c) => c[0] === "sendReset").pop();
  check("recuperar senha: envia o link e avisa (sem dizer se a conta existe)", /Se existir uma conta/.test($(".login-info")?.textContent || "") && sent[1] === "williamadrianodantas@gmail.com");
  $("#forgotBackLink").click();
  await wait();
  check("'Voltar para o login' volta com o e-mail preenchido", !!$("#loginForm") && $("#loginUser").value === "williamadrianodantas@gmail.com");
  check("o link volta para o endereço do app", sent[2] === BASE, sent[2]);
}

if (SCEN === "reset") {
  await wait(400);
  check("link do e-mail abre a tela 'Nova senha'", /Nova senha/.test(text()) && /williamadrianodantas@gmail.com/.test(text()));
  setVal($("#resetPass"), "123");
  setVal($("#resetPass2"), "123");
  $("#resetForm").dispatchEvent(new window.Event("submit", { cancelable: true }));
  await wait();
  check("senha curta recusada", /pelo menos 6/.test($("#resetError").textContent));
  setVal($("#resetPass"), "senha-nova-9");
  setVal($("#resetPass2"), "senha-nova-9");
  $("#resetForm").dispatchEvent(new window.Event("submit", { cancelable: true }));
  await wait(500);
  check("senha trocada: volta ao login com aviso e e-mail preenchido", onLogin() && /Senha alterada/.test(text()) && $("#loginUser").value === "williamadrianodantas@gmail.com");
  check("endereço limpo (sem o código na URL)", !/oobCode/.test(window.location.href));
  await login("williamadrianodantas@gmail.com", "senha-nova-9");
  check("entra com a senha nova", !onLogin() || !!$("#linkForm") || !!document.querySelector("[data-role-choice]"));
}

if (SCEN === "newdevice") {
  await login("williamadrianodantas@gmail.com", PASS);
  document.querySelector('[data-role-choice="aluno"]')?.click();
  await wait(800);
  check("aparelho novo: entra direto no perfil da conta", !onLogin() && sess()?.username === "william");
  check("oferece restaurar o backup da conta (mesclar/substituir)", !!document.querySelector("#sheetRoot .sheet") && /Encontramos o backup/.test($("#toast").textContent));
}

if (SCEN === "gestor") {
  await login("estranho@x.com", PASS);
  check("conta sem liberação não entra", onLogin() && /não foi liberado/.test($(".login-error")?.textContent || "") && fake.calls.some((c) => c[0] === "signOut"));

  await login("williamadrianodantas@gmail.com", PASS);
  document.querySelector('[data-role-choice="gestor"]').click();
  await wait(900);
  check("modo gestor: painel de gestão, sem abas de treino", /Gestão/.test(text()) && !!$("#gestorAddForm") && document.getElementById("tabBar").children.length === 0 && !$("#heroCard"));
  check("lista mostra o próprio gestor", /williamadrianodantas@gmail.com/.test($("#gestorList").textContent) && /\(você\)/.test($("#gestorList").textContent));

  check("visão geral com números reais", /Pessoas/.test($("#gestorOverview").textContent) && /Ativas/.test($("#gestorOverview").textContent));
  $("#gestorAddToggle").click();
  await wait(100);
  check("'Cadastrar pessoa' abre o formulário", !$("#gestorAddForm").classList.contains("hidden"));
  const add = async (nome, email, senha, gestor) => {
    setVal($("#gaNome"), nome);
    setVal($("#gaEmail"), email);
    setVal($("#gaSenha"), senha);
    $("#gaGestor").checked = !!gestor;
    $("#gestorAddForm").dispatchEvent(new window.Event("submit", { cancelable: true }));
    await wait(600);
  };
  await add("Mariana", "mariana@x.com", "123", false);
  check("senha inicial curta recusada", /pelo menos 6/.test($("#gaError").textContent));
  await add("Mariana", "Mariana@X.com", "senha-mari", false);
  check("cadastra a aluna: cria a conta e libera o acesso", fake.calls.some((c) => c[0] === "createAccount") && fake.access.get("mariana@x.com")?.aluno === true && !!fake.access.get("mariana@x.com")?.uid);
  check("aluna aparece na lista", /mariana@x.com/.test($("#gestorList").textContent));
  check("o gestor continua logado como ele mesmo depois de cadastrar", (await fake.currentUser()).uid === "uw");
  await add("Estranho", "estranho@x.com", "qualquer1", false);
  check("e-mail que já tinha conta: só libera o acesso", fake.access.get("estranho@x.com")?.aluno === true && !fake.access.get("estranho@x.com")?.uid && /já existia/.test($("#toast").textContent));

  setVal($("#gestorSearch"), "mari");
  await wait(100);
  check("busca filtra a lista", /mariana@x.com/.test($("#gestorList").textContent) && !/estranho@x.com/.test($("#gestorList").textContent));
  document.querySelector('[data-gfilter="pendentes"]').click();
  await wait(100);
  check("filtro 'Pendentes' + busca: ninguém (Mariana já tem conta)", /Ninguém encontrado/.test($("#gestorList").textContent));
  document.querySelector('[data-gfilter="todos"]').click();
  setVal($("#gestorSearch"), "");
  await wait(100);
  check("ações ficam num menu por pessoa (fechado por padrão)", !document.querySelector('[data-g-action="reset"]'));
  document.querySelector('[data-g-menu="mariana@x.com"]').click();
  await wait(100);
  document.querySelector('[data-g-action="reset"][data-email="mariana@x.com"]').click();
  await wait();
  check("link de nova senha enviado para a aluna", fake.calls.some((c) => c[0] === "sendReset" && c[1] === "mariana@x.com"));
  document.querySelector('[data-g-menu="williamadrianodantas@gmail.com"]').click();
  await wait(100);
  check("gestor não pode bloquear a si mesmo", !document.querySelector('[data-g-action="block"][data-email="williamadrianodantas@gmail.com"]'));
  document.querySelector('[data-g-menu="mariana@x.com"]').click();
  await wait(100);
  document.querySelector('[data-g-action="block"][data-email="mariana@x.com"]').click();
  await wait();
  $("#confirmYes").click();
  await wait(500);
  check("bloquear grava no acesso e a lista mostra 'Bloqueado'", fake.access.get("mariana@x.com")?.bloqueado === true && /Bloqueado/.test($("#gestorList").textContent));

  // trocar para aluno sem sair da conta
  $("#gestorAsAlunoBtn").click();
  await wait(900);
  check("botão Aluno troca para o modo aluno sem pedir senha", !onLogin() && !$("#gestorAddForm") && document.getElementById("tabBar").children.length > 0);
  $('[data-role="gotab"][data-tab="ajustes"]').click();
  await wait();
  $('[data-role="ajustessection"][data-section="conta"]').click();
  await wait();
  check("Conta e acesso (aluno) oferece 'Entrar como gestor'", !!$("#asGestorBtn"));
  $("#asGestorBtn").click();
  await wait(900);
  check("e volta para o painel do gestor", !!$("#gestorAddForm"));

  // sair e testar as contas cadastradas
  $("#gestorLogoutBtn").click();
  await wait();
  $("#confirmYes").click();
  await wait();
  await login("mariana@x.com", "senha-mari");
  check("aluna bloqueada não entra", onLogin() && /bloqueado/.test($(".login-error")?.textContent || ""));
  fake.access.get("mariana@x.com").bloqueado = false;
  await login("mariana@x.com", "senha-mari");
  check("aluna liberada (só aluno) entra direto, sem a tela de escolha", !onLogin() && !document.querySelector("[data-role-choice]") && !!$("#heroCard"));
  check("sessão da aluna sem papel de gestor", sess()?.role === "aluno" && sess()?.roles?.gestor === false);
}

check("sem erros de JavaScript", errors.length === 0, errors.join("\n"));
process.exit(fails ? 1 : 0);
