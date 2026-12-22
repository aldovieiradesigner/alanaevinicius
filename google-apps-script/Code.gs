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
const LOCK_TIMEOUT_MS = 10000;
// envios aceitos por tipo a cada 10 minutos, somando todos os visitantes
// (o Apps Script não informa de quem é o pedido). Freia robôs, não convidados.
const RATE_WINDOW_SECONDS = 600;
const RATE_LIMITS = { rsvp: 60, gift: 40, present: 40, checkout: 40, payments: 200 };
const GENERIC_ERROR = "Não foi possível registrar agora";

/* ---------- utilitários ---------- */
// impede que um texto começando com = + - @ vire fórmula na planilha
function clean(value, max) {
  const text = String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function respond(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

// erro com mensagem que o convidado pode ver; os demais viram GENERIC_ERROR
function publicError(message) {
  return Object.assign(new Error(message), { isPublic: true });
}

// falha do cache não pode derrubar o site: nesse caso só registra e deixa passar
function checkRate(type) {
  const windowId = Math.floor(Date.now() / 1000 / RATE_WINDOW_SECONDS);
  const key = "envios-" + type + "-" + windowId;
  let count = 0;
  try {
    const cache = CacheService.getScriptCache();
    count = (parseInt(cache.get(key), 10) || 0) + 1;
    cache.put(key, String(count), RATE_WINDOW_SECONDS);
  } catch (error) {
    console.error("Limite de envios indisponível:", error);
  }
  if (count > RATE_LIMITS[type]) throw publicError("Muitos envios agora. Tente de novo em alguns minutos.");
}

function appendWithDate(sheet, row) {
  sheet.appendRow(row);
  sheet.getRange(sheet.getLastRow(), 1).setNumberFormat(DATE_FORMAT);
}

/* ---------- confirmação de presença ---------- */
function readRsvp(params) {
  const name = clean(params.name, LIMITS.name);
  if (name.length < 3) throw publicError("Nome inválido");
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
  if (giver.length < 2) throw publicError("Nome inválido");

  const units = parseInt(params.units, 10) || 1;
  // só presentes em cotas aceitam mais de uma unidade por vez; o valor sai do catálogo, não do navegador
  const isShared = isMoneyGift(id);
  if (units < 1 || (!isShared && units > 1)) throw publicError("Quantidade inválida");
  const amount = isShared ? units * CHECKOUT_GIFTS[id].price : "";

  const book = giftsBook();
  const gift = readGiftCounts(book).find((item) => item.id === id);
  if (!gift) throw publicError("Presente não encontrado");
  if (gift.given + units > gift.quantity) {
    return { ok: false, error: "esgotado", id, quantity: gift.quantity, given: gift.given };
  }

  appendWithDate(book.getSheetByName(GIFTS_GIVERS_SHEET), [new Date(), id, gift.title, giver, units, amount]);
  const reply = { ok: true, id, quantity: gift.quantity, given: gift.given + units };
  return isShared ? { ...reply, ref: recordReservedGift(id, units, giver) } : reply;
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
  rsvp: (params) => withLock(() => { checkRate("rsvp"); return saveRsvp(params); }),
  gift: (params) => withLock(() => { checkRate("gift"); return saveGift(params); }),
  present: (params) => withLock(() => { checkRate("present"); return savePresent(params); }),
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
    return respond({ ok: false, error: error.isPublic ? error.message : GENERIC_ERROR });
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
