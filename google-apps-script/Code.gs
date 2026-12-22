/**
 * Backend do site do casamento (Google Apps Script).
 * Cole este arquivo em Extensões → Apps Script, dentro da planilha
 * "Confirmações de presença". Ele também grava na planilha
 * "Presentes físicos" (pelo ID abaixo).
 *
 * POST type=rsvp  → nova linha na aba "Confirmações"
 * POST type=gift  → nova linha na aba "Quem vai dar" (se ainda houver unidades;
 *                   units > 1 para presentes em cotas, ex.: sofá)
 * POST type=present, checkout, confirm e avisos do Mercado Pago → Pagamento.gs
 * GET  action=physical-gifts → quantidades e quantos já foram escolhidos
 */
const RSVP_SHEET = "Confirmações";
const GIFTS_SPREADSHEET_ID = "10sBQh4_PDHzln9tHxmk8b4O1xg2E92Kb05YOSpjjr5I";
const GIFTS_LIST_SHEET = "Lista";
const GIFTS_GIVERS_SHEET = "Quem vai dar";
const DATE_FORMAT = "dd/MM/yyyy HH:mm";
const LIMITS = { name: 80, nickname: 40, phone: 20, message: 400, giver: 60 };
const MAX_GUESTS = 4;
const MAX_AMOUNT = 100000;
const LOCK_TIMEOUT_MS = 10000;

/* ---------- utilitários ---------- */
// impede que um texto começando com = + - @ vire fórmula na planilha
function clean(value, max) {
  const text = String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function respond(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function appendWithDate(sheet, row) {
  sheet.appendRow(row);
  sheet.getRange(sheet.getLastRow(), 1).setNumberFormat(DATE_FORMAT);
}

/* ---------- confirmação de presença ---------- */
function readRsvp(params) {
  const name = clean(params.name, LIMITS.name);
  if (name.length < 3) throw new Error("Nome inválido");
  const attending = params.attending === "Sim";
  const guests = attending ? Math.min(Math.max(parseInt(params.guests, 10) || 0, 0), MAX_GUESTS) : 0;
  return [
    new Date(),
    name,
    clean(params.nickname, LIMITS.nickname),
    attending ? "Sim" : "Não",
    guests,
    attending ? guests + 1 : 0,
    clean(params.phone, LIMITS.phone),
    clean(params.message, LIMITS.message),
  ];
}

function saveRsvp(params) {
  const row = readRsvp(params);
  appendWithDate(SpreadsheetApp.getActiveSpreadsheet().getSheetByName(RSVP_SHEET), row);
  return { ok: true };
}

/* ---------- presentes físicos ---------- */
function giftsBook() {
  return SpreadsheetApp.openById(GIFTS_SPREADSHEET_ID);
}

// soma direto a coluna Quantidade da aba "Quem vai dar"
// (não depende das fórmulas da "Lista"; linha sem quantidade conta 1)
function readGiftCounts(book) {
  const list = book.getSheetByName(GIFTS_LIST_SHEET);
  const givers = book.getSheetByName(GIFTS_GIVERS_SHEET);
  const listRows = list.getLastRow() > 1 ? list.getRange(2, 1, list.getLastRow() - 1, 3).getValues() : [];
  const giverRows = givers.getLastRow() > 1 ? givers.getRange(2, 2, givers.getLastRow() - 1, 4).getValues() : [];

  const given = {};
  giverRows.forEach(([id, , , units]) => {
    const key = String(id).trim();
    given[key] = (given[key] || 0) + (parseInt(units, 10) || 1);
  });

  return listRows
    .filter(([id]) => String(id).trim())
    .map(([id, title, quantity]) => ({
      id: String(id).trim(),
      title: String(title),
      quantity: Math.max(parseInt(quantity, 10) || 0, 0),
      given: given[String(id).trim()] || 0,
    }));
}

function listGifts() {
  const gifts = readGiftCounts(giftsBook()).map(({ id, quantity, given }) => ({ id, quantity, given }));
  return { ok: true, gifts };
}

function saveGift(params) {
  const id = String(params.id || "").trim();
  const giver = clean(params.giver, LIMITS.giver);
  if (giver.length < 2) throw new Error("Nome inválido");

  const units = parseInt(params.units, 10) || 1;
  if (units < 1) throw new Error("Quantidade inválida");
  const amount = Math.min(Math.max(parseFloat(params.amount) || 0, 0), MAX_AMOUNT);

  const book = giftsBook();
  const gift = readGiftCounts(book).find((item) => item.id === id);
  if (!gift) throw new Error("Presente não encontrado");
  if (gift.given + units > gift.quantity) {
    return { ok: false, error: "esgotado", id, quantity: gift.quantity, given: gift.given };
  }

  appendWithDate(book.getSheetByName(GIFTS_GIVERS_SHEET), [new Date(), id, gift.title, giver, units, amount || ""]);
  const reply = { ok: true, id, quantity: gift.quantity, given: gift.given + units };
  return isMoneyGift(id) ? { ...reply, ref: recordReservedGift(id, units, giver) } : reply;
}

/* ---------- entrada ---------- */
// gravações na planilha: uma de cada vez
function withLock(action) {
  const lock = LockService.getScriptLock();
  lock.waitLock(LOCK_TIMEOUT_MS);
  try {
    const result = action();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

// checkout e confirm falam com o Mercado Pago, então só travam na hora de gravar
const POST_HANDLERS = {
  rsvp: (params) => withLock(() => saveRsvp(params)),
  gift: (params) => withLock(() => saveGift(params)),
  present: (params) => withLock(() => savePresent(params)),
  checkout: (params) => createCheckout(params),
  confirm: (params) => confirmPayment(params),
};

function doPost(e) {
  const params = (e && e.parameter) || {};
  if (params.origem === MP_WEBHOOK_ORIGIN) return handlePaymentNotice(e);

  const type = params.type || "rsvp";
  if (!Object.prototype.hasOwnProperty.call(POST_HANDLERS, type)) return respond({ ok: false, error: "Tipo inválido" });
  try {
    return respond(POST_HANDLERS[type](params));
  } catch (error) {
    console.error("Falha ao atender (" + type + "):", error);
    return respond({ ok: false, error: String(error.message || error) });
  }
}

function doGet(e) {
  const action = e && e.parameter && e.parameter.action;
  try {
    if (action === "physical-gifts") return respond(listGifts());
    return respond({ ok: false, error: "Ação inválida" });
  } catch (error) {
    console.error("Falha ao ler (" + action + "):", error);
    return respond({ ok: false, error: "Não foi possível ler a lista" });
  }
}
