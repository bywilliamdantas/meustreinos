/**
 * Meus Treinos — backup na nuvem (Google Drive)
 *
 * Como publicar (uma vez só):
 *  1. Acesse https://script.google.com e crie um projeto novo ("Meus Treinos Backup").
 *  2. Apague o conteúdo de Code.gs e cole ESTE arquivo inteiro.
 *  3. Troque o valor de CHAVE abaixo por uma senha só sua (mínimo 8 caracteres).
 *  4. Implantar → Nova implantação → tipo "App da Web":
 *       - Executar como: Eu
 *       - Quem pode acessar: Qualquer pessoa
 *     Autorize o acesso ao Drive quando o Google pedir.
 *  5. Copie a URL que termina em /exec e cole no app em
 *     Ajustes → Dados e backup → Backup na nuvem, junto com a mesma CHAVE.
 *
 * O que ele faz: grava cada backup na pasta "Meus Treinos - backups" do seu Drive,
 * um arquivo "atual" por usuário (meus-treinos-<usuário>.json) e uma cópia por dia
 * (as 30 mais recentes ficam guardadas). Se mudar o código depois, publique uma
 * NOVA VERSÃO da mesma implantação para a URL continuar a mesma.
 */

var CHAVE = "troque-esta-chave";
var PASTA = "Meus Treinos - backups";
var COPIAS_DIARIAS = 30;

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (CHAVE === "troque-esta-chave" || CHAVE.length < 8) return resposta({ ok: false, error: "Defina a CHAVE no script antes de usar" });
    if (body.key !== CHAVE) return resposta({ ok: false, error: "Chave incorreta" });
    var user = String(body.user || "").toLowerCase().replace(/[^a-z0-9_-]/g, "");
    if (!user) return resposta({ ok: false, error: "Usuário inválido" });

    var pasta = obterPasta();
    var nomeAtual = "meus-treinos-" + user + ".json";

    if (body.action === "save") {
      if (!body.data || typeof body.data !== "object") return resposta({ ok: false, error: "Backup vazio" });
      var conteudo = JSON.stringify(body.data);
      gravar(pasta, nomeAtual, conteudo);
      var hoje = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
      gravar(pasta, "meus-treinos-" + user + "-" + hoje + ".json", conteudo);
      limparCopias(pasta, user);
      return resposta({ ok: true, savedAt: new Date().toISOString() });
    }

    if (body.action === "load") {
      var it = pasta.getFilesByName(nomeAtual);
      if (!it.hasNext()) return resposta({ ok: true, data: null });
      var arq = it.next();
      return resposta({ ok: true, data: JSON.parse(arq.getBlob().getDataAsString()), savedAt: arq.getLastUpdated().toISOString() });
    }

    return resposta({ ok: false, error: "Ação desconhecida" });
  } catch (err) {
    return resposta({ ok: false, error: "Erro no script: " + err });
  }
}

function obterPasta() {
  var it = DriveApp.getFoldersByName(PASTA);
  return it.hasNext() ? it.next() : DriveApp.createFolder(PASTA);
}

function gravar(pasta, nome, conteudo) {
  var it = pasta.getFilesByName(nome);
  if (it.hasNext()) it.next().setContent(conteudo);
  else pasta.createFile(nome, conteudo, MimeType.PLAIN_TEXT);
}

function limparCopias(pasta, user) {
  var padrao = new RegExp("^meus-treinos-" + user + "-\\d{4}-\\d{2}-\\d{2}\\.json$");
  var copias = [];
  var it = pasta.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (padrao.test(f.getName())) copias.push(f);
  }
  copias.sort(function (a, b) {
    return a.getName() < b.getName() ? 1 : -1;
  });
  for (var i = COPIAS_DIARIAS; i < copias.length; i++) copias[i].setTrashed(true);
}

function resposta(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
