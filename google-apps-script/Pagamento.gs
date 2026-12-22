/**
 * Presentes em dinheiro: quem deu, recado e pagamento no cartão (Mercado Pago).
 * Cole em um segundo arquivo do mesmo projeto do Apps Script, chamado "Pagamento".
 *
 * POST type=present  → anota quem deu o presente e o recado (antes do pagamento)
 * POST type=checkout → cria o pagamento no cartão e devolve o link do Mercado Pago
 * POST type=confirm  → convidado voltou do Mercado Pago: confere a situação lá
 * POST origem=mercadopago → aviso automático do Mercado Pago: mesma conferência
 *
 * Tudo vai para a aba "Presentes em dinheiro" da planilha "Presentes físicos"
 * (a aba é criada sozinha no primeiro presente).
 *
 * O Access Token fica SÓ em Configurações do projeto → Propriedades do script,
 * com o nome MP_ACCESS_TOKEN. Nunca escreva o token neste arquivo.
 */
const MP_TOKEN_PROPERTY = "MP_ACCESS_TOKEN";
const MP_PREFERENCES_URL = "https://api.mercadopago.com/checkout/preferences";
const MP_PAYMENTS_URL = "https://api.mercadopago.com/v1/payments/";
const MP_WEBHOOK_ORIGIN = "mercadopago";
// mesmo endereço de CONFIG.sheetUrl (assets/js/main.js)
const WEB_APP_URL = "https://script.google.com/macros/s/AKfycbwbOggAXjQDQJDnFkFfZVFkHrWDt0uhZ3zf129A5SidQ_erG-eHqIdattrIcdvgczo/exec";
const SITE_URL = "https://alanaevinicius.com/";
const MP_STATEMENT = "ALANAEVINI"; // nome na fatura do cartão (até 13 letras)
const MP_MAX_INSTALLMENTS = 12;
// boleto, Pix e lotérica ficam de fora: o Pix do site já é direto, sem passar pelo checkout
const MP_EXCLUDED_TYPES = ["ticket", "bank_transfer", "atm"];
const CHECKOUT_UNAVAILABLE = "Pagamento no cartão indisponível";

const MONEY_SHEET = "Presentes em dinheiro";
const MONEY_HEADER = ["Data/hora", "De quem", "Presente", "Valor", "Forma de pagamento", "Situação", "Recado", "Código"];
const MONEY_WIDTHS = [130, 180, 340, 90, 150, 170, 340, 140];
const MONEY_COLUMN = { title: 3, payment: 5, status: 6, ref: 8 };
const MONEY_LIMITS = { message: 300 };
const UNKNOWN_GIVER = "Não informado";
const REF_PATTERN = /^AV-[0-9a-f]{12}$/;

const STATUS_PIX = "Conferir no extrato";
const STATUS_WAITING = "Aguardando pagamento";
const STATUS_PAID = "Pago";
const STATUS_REFUNDED = "Devolvido";
const STATUS_MISMATCH = "Valor diferente, confira";
const PAYMENT_STATUS = {
  approved: STATUS_PAID,
  pending: "Em análise",
  in_process: "Em análise",
  authorized: "Em análise",
  rejected: "Recusado",
  cancelled: "Cancelado",
  refunded: STATUS_REFUNDED,
  charged_back: STATUS_REFUNDED,
};

// Mesmos valores de GIFTS (assets/js/main.js) e HOME_GIFTS (assets/js/home-gifts.js).
// Mudou um preço no site? Mude aqui também e publique uma nova versão.
const CHECKOUT_GIFTS = {
  sogra: { title: "Kit sobrevivência ao almoço de domingo com a sogra", price: 150 },
  futebol: { title: "Taxa para o noivo não ver futebol no domingo", price: 170 },
  nada: { title: "Fundo de emergência para quando a noiva disser “nada”", price: 99 },
  paz: { title: "Ajuda para a noiva não matar o noivo no 1º mês", price: 150 },
  garantia: { title: "Garantia estendida do noivo", price: 200 },
  controle: { title: "Controle da TV oficialmente da noiva", price: 49 },
  churrasco: { title: "Cota do churrasco de domingo do noivo", price: 90 },
  sapato: { title: "Mais um sapato que a noiva “não tinha”", price: 160 },
  cochilo: { title: "Vale-cochilo sem interrupções para o noivo", price: 45 },
  terapia: { title: "Terapia de casal preventiva", price: 180 },
  boleto: { title: "Adote um boleto do casal", price: 70 },
  tia: { title: "Lugar longe da tia do “e os filhos?”", price: 95 },
  luademel: { title: "Cota da lua de mel", price: 200 },
  pizza: { title: "Primeira briga do casal", price: 60 },
  buque: { title: "Pra noiva jogar o buquê na sua direção", price: 130 },
  carro: { title: "Playlist do noivo no carro", price: 35 },
  papo: { title: "Fone antirruído para quem sentar do lado do noivo", price: 65 },
  paciencia: { title: "Carregador portátil de paciência para a noiva", price: 77 },
  gelada: { title: "Cota da “só uma” do noivo", price: 30 },
  resume: { title: "Botão “resume, amor” para as histórias do noivo", price: 50 },
  minutinhos: { title: "Os “cinco minutinhos” de conversa do noivo na porta", price: 55 },
  fila: { title: "Senha de fura-fila, porque a noiva não espera", price: 90 },
  saideira: { title: "Patrocínio da 5ª saideira do noivo", price: 40 },
  contaate10: { title: "Curso intensivo de contar até 10 (ela trava no 3)", price: 110 },
  penetra: { title: "Levar um convidado que não foi convidado", price: 100 },
  sofa: { title: "Sofá novo (cotas)", price: 100, maxUnits: 20 },
};

function isMoneyGift(id) {
  return Object.prototype.hasOwnProperty.call(CHECKOUT_GIFTS, id);
}

// valida o pedido; o valor cobrado é sempre o deste arquivo, nunca o do navegador
function readOrder(params) {
  const id = String(params.id || "").trim();
  if (!isMoneyGift(id)) throw publicError("Presente não encontrado");
  const gift = CHECKOUT_GIFTS[id];

  const units = Number(params.units || 1);
  if (!Number.isInteger(units) || units < 1 || units > (gift.maxUnits || 1)) throw publicError("Quantidade inválida");

  // se o convidado viu outro preço no site, é melhor avisar do que cobrar diferente
  if (Number(params.amount) !== gift.price * units) throw publicError("Valor desatualizado");
  return {
    id,
    title: gift.title,
    price: gift.price,
    units,
    giver: clean(params.giver, LIMITS.giver),
    message: clean(params.message, MONEY_LIMITS.message),
  };
}

/* ---------- aba "Presentes em dinheiro" ---------- */
function moneySheet() {
  const book = giftsBook();
  const existing = book.getSheetByName(MONEY_SHEET);
  if (existing) return existing;

  const sheet = book.insertSheet(MONEY_SHEET);
  sheet.appendRow(MONEY_HEADER);
  sheet.getRange(1, 1, 1, MONEY_HEADER.length).setFontWeight("bold").setBackground("#3b4230").setFontColor("#ffffff");
  sheet.setFrozenRows(1);
  MONEY_WIDTHS.forEach((width, index) => sheet.setColumnWidth(index + 1, width));
  return sheet;
}

function newRef() {
  return "AV-" + Utilities.getUuid().replace(/-/g, "").slice(0, 12).toLowerCase();
}

function orderTitle(order) {
  return order.units > 1 ? order.title + " x " + order.units : order.title;
}

function recordOrder(order, payment, status) {
  const ref = newRef();
  const title = orderTitle(order);
  const sheet = moneySheet();
  const giver = order.giver || UNKNOWN_GIVER;
  appendWithDate(sheet, [new Date(), giver, title, order.price * order.units, payment, status, order.message, ref]);
  sheet.getRange(sheet.getLastRow(), 4).setNumberFormat('"R$" #,##0.00');
  return ref;
}

// linha do presente na aba, ou 0 se não existir
function findOrderRow(sheet, ref) {
  if (!REF_PATTERN.test(String(ref || "")) || sheet.getLastRow() < 2) return 0;
  const refs = sheet.getRange(2, MONEY_COLUMN.ref, sheet.getLastRow() - 1, 1).getValues();
  const index = refs.findIndex(([value]) => value === ref);
  return index === -1 ? 0 : index + 2;
}

function savePresent(params) {
  const order = readOrder(params);
  if (order.giver.length < 2) throw publicError("Nome inválido");
  return { ok: true, ref: recordOrder(order, "Pix", STATUS_PIX) };
}

// cotas do sofá: a reserva já foi gravada; um erro aqui não pode desfazer nem repetir a reserva
function recordReservedGift(id, units, giver) {
  try {
    const gift = CHECKOUT_GIFTS[id];
    return recordOrder({ title: gift.title, price: gift.price, units, giver, message: "" }, "Pix", STATUS_PIX);
  } catch (error) {
    console.error("Cotas reservadas, mas sem linha em " + MONEY_SHEET + ":", error);
    return "";
  }
}

// a linha só serve se for do mesmo presente e valor e ainda não tiver sido paga:
// sem isso, o código de um presente caro poderia ser quitado pagando um barato
function canReuseRow(sheet, row, order) {
  if (!row) return false;
  const [title, value, , status] = sheet.getRange(row, MONEY_COLUMN.title, 1, 4).getValues()[0];
  return title === orderTitle(order) && Number(value) === order.price * order.units && !isFinalStatus(status);
}

function isFinalStatus(status) {
  return status === STATUS_PAID || status === STATUS_MISMATCH;
}

// o convidado preferiu o cartão: atualiza a linha dele, ou cria se não existir
function markAsCard(order, ref) {
  const sheet = moneySheet();
  const row = findOrderRow(sheet, ref);
  if (!canReuseRow(sheet, row, order)) return recordOrder(order, "Cartão", STATUS_WAITING);
  sheet.getRange(row, MONEY_COLUMN.payment, 1, 2).setValues([["Cartão", STATUS_WAITING]]);
  return ref;
}

/* ---------- Mercado Pago ---------- */
function buildPreference(order, ref) {
  const backUrl = (status) => SITE_URL + "?pagamento=" + status;
  // o nome aparece junto do presente no extrato do Mercado Pago
  const title = order.giver ? order.title + " (de " + order.giver.replace(/^'/, "") + ")" : order.title;
  return {
    items: [
      { id: order.id, title, quantity: order.units, unit_price: order.price, currency_id: "BRL" },
    ],
    payment_methods: {
      excluded_payment_types: MP_EXCLUDED_TYPES.map((id) => ({ id })),
      installments: MP_MAX_INSTALLMENTS,
    },
    back_urls: { success: backUrl("aprovado"), pending: backUrl("pendente"), failure: backUrl("recusado") },
    auto_return: "approved",
    statement_descriptor: MP_STATEMENT,
    external_reference: ref,
    // source_news=webhooks: recebe só o formato novo de aviso
    notification_url: WEB_APP_URL + "?origem=" + MP_WEBHOOK_ORIGIN + "&source_news=webhooks",
  };
}

function callMercadoPago(url, options) {
  const token = PropertiesService.getScriptProperties().getProperty(MP_TOKEN_PROPERTY);
  if (!token) throw new Error("Falta a propriedade " + MP_TOKEN_PROPERTY);

  const response = UrlFetchApp.fetch(url, {
    ...options,
    headers: { Authorization: "Bearer " + token.trim() },
    muteHttpExceptions: true,
  });
  const status = response.getResponseCode();
  if (status < 200 || status >= 300) {
    throw new Error("Mercado Pago respondeu " + status + ": " + response.getContentText().slice(0, 500));
  }
  return JSON.parse(response.getContentText());
}

function requestPreference(preference) {
  const url = callMercadoPago(MP_PREFERENCES_URL, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(preference),
  }).init_point;
  if (!url) throw new Error("Mercado Pago não devolveu o link de pagamento");
  return url;
}

function createCheckout(params) {
  const order = readOrder(params);
  try {
    const ref = withLock(() => {
      checkRate("checkout");
      return markAsCard(order, params.ref);
    });
    return { ok: true, ref, url: requestPreference(buildPreference(order, ref)) };
  } catch (error) {
    // o detalhe fica no registro do Apps Script; o convidado só vê a mensagem genérica
    console.error("Falha ao criar o pagamento:", error);
    return { ok: false, error: CHECKOUT_UNAVAILABLE };
  }
}

/* ---------- situação do pagamento ---------- */
// a situação vem sempre do Mercado Pago, nunca de quem chamou: um aviso falso não marca nada como pago
function syncPayment(paymentId) {
  const id = String(paymentId || "");
  if (!/^\d{5,20}$/.test(id)) return false;
  checkRate("payments");
  const payment = callMercadoPago(MP_PAYMENTS_URL + id, { method: "get" });
  const status = PAYMENT_STATUS[payment.status];
  if (!status) return false;

  return withLock(() => {
    const sheet = moneySheet();
    const row = findOrderRow(sheet, payment.external_reference);
    if (!row) return false;
    const [value, , current] = sheet.getRange(row, MONEY_COLUMN.title + 1, 1, 3).getValues()[0];
    // uma tentativa recusada antes não pode apagar um pagamento aprovado
    if (isFinalStatus(current) && status !== STATUS_REFUNDED) return true;
    // "Pago" só quando o valor aprovado cobre o valor da linha
    const isShort = status === STATUS_PAID && !(Number(payment.transaction_amount) >= Number(value));
    sheet.getRange(row, MONEY_COLUMN.status).setValue(isShort ? STATUS_MISMATCH : status);
    return true;
  });
}

function confirmPayment(params) {
  try {
    return { ok: syncPayment(params.payment_id) };
  } catch (error) {
    console.error("Falha ao conferir o pagamento:", error);
    return { ok: false, error: "Não foi possível conferir o pagamento" };
  }
}

function readNoticePaymentId(e) {
  const params = e.parameter || {};
  if (params["data.id"]) return params["data.id"];
  try {
    const body = JSON.parse((e.postData && e.postData.contents) || "{}");
    return (body.data && body.data.id) || "";
  } catch (error) {
    console.warn("Aviso do Mercado Pago sem JSON válido:", error);
    return "";
  }
}

function handlePaymentNotice(e) {
  try {
    syncPayment(readNoticePaymentId(e));
  } catch (error) {
    console.error("Falha ao processar aviso do Mercado Pago:", error);
  }
  // HtmlService responde 200 direto; o ContentService redireciona e o Mercado Pago trataria como falha
  return HtmlService.createHtmlOutput("ok");
}

/**
 * Rode esta função no editor (botão Executar) depois de guardar o token.
 * Ela pede a autorização do Google e mostra um link de pagamento de R$ 30
 * no registro. Criar o link não cobra nada.
 */
function testarCartao() {
  const order = readOrder({ id: "gelada", units: 1, amount: 30, giver: "Teste" });
  console.log("Tudo certo! Link de teste: " + requestPreference(buildPreference(order, newRef())));
}
