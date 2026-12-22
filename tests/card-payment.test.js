"use strict";
// node --test tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));
const INIT_POINT = "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1";

const LIST = [["ID", "Presente", "Quantidade"], ["sofa", "Sofá", 20], ["boleira", "Boleira", 2]];

function fakeSheet(rows = []) {
  const styling = ["setNumberFormat", "setFontWeight", "setBackground", "setFontColor"];
  const sheet = {
    rows,
    appendRow: (row) => rows.push([...row]),
    getLastRow: () => rows.length,
    setFrozenRows() {},
    setColumnWidth() {},
    getRange(row, column, height = 1, width = 1) {
      const range = {
        getValues: () => rows.slice(row - 1, row - 1 + height).map((r) => r.slice(column - 1, column - 1 + width)),
        getValue: () => rows[row - 1][column - 1],
        setValue: (value) => { rows[row - 1][column - 1] = value; },
        setValues: (values) => values.forEach((r, y) => r.forEach((v, x) => { rows[row - 1 + y][column - 1 + x] = v; })),
      };
      styling.forEach((name) => { range[name] = () => range; });
      return range;
    },
  };
  return sheet;
}

function loadBackend({ token = "TOKEN", status = 201, body = { init_point: INIT_POINT }, payment = {} } = {}) {
  const calls = [];
  const lock = { depth: 0 };
  const sheets = { Lista: fakeSheet(LIST.map((row) => [...row])), "Quem vai dar": fakeSheet([["Data"]]) };
  const book = {
    getSheetByName: (name) => sheets[name] || null,
    insertSheet: (name) => (sheets[name] = fakeSheet()),
  };
  const context = vm.createContext({
    console: { error() {}, warn() {}, log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => token }) },
    SpreadsheetApp: { openById: () => book, flush() {} },
    LockService: { getScriptLock: () => ({ waitLock() { lock.depth += 1; }, releaseLock() { lock.depth -= 1; } }) },
    Utilities: { getUuid: () => crypto.randomUUID() },
    HtmlService: { createHtmlOutput: (html) => ({ html }) },
    UrlFetchApp: {
      fetch(url, options) {
        assert.equal(lock.depth, 0, "não pode chamar o Mercado Pago com a planilha travada");
        calls.push({ url, options });
        const reply = url.includes("/v1/payments/") ? payment : body;
        return { getResponseCode: () => status, getContentText: () => JSON.stringify(reply) };
      },
    },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text) => ({ setMimeType: () => JSON.parse(text) }),
    },
  });
  vm.runInContext(read("google-apps-script/Code.gs") + "\n" + read("google-apps-script/Pagamento.gs"), context);
  const send = (params) => plain(context.doPost({ parameter: params }));
  const post = (params) => send({ type: "checkout", ...params });
  const money = () => (sheets["Presentes em dinheiro"]?.rows || []).slice(1);
  return { context, calls, post, send, money, payment, sheets };
}

function siteGifts() {
  const main = read("assets/js/main.js");
  const home = read("assets/js/home-gifts.js");
  const list = (source, name) => {
    const start = source.indexOf(`const ${name} = Object.freeze([`);
    return source.slice(start, source.indexOf("]);", start) + 3);
  };
  return plain(vm.runInNewContext(`${list(main, "GIFTS")}${list(home, "HOME_GIFTS")}({ GIFTS, HOME_GIFTS })`));
}

test("preços e títulos do script são iguais aos do site", () => {
  const catalog = plain(vm.runInContext("CHECKOUT_GIFTS", loadBackend().context));
  const { GIFTS, HOME_GIFTS } = siteGifts();
  const shared = HOME_GIFTS.filter((gift) => gift.unitPrice);

  GIFTS.forEach((gift) => assert.deepEqual(catalog[gift.img], { title: gift.title, price: gift.price }));
  shared.forEach((gift) => {
    assert.equal(catalog[gift.id].price, gift.unitPrice);
    assert.equal(catalog[gift.id].maxUnits, gift.quantity);
  });
  assert.equal(Object.keys(catalog).length, GIFTS.length + shared.length);
});

test("cria o pagamento com o valor certo e devolve o link", () => {
  const { calls, post } = loadBackend();
  const result = post({ id: "sofa", units: "3", amount: "300", giver: "Tia Lu" });
  assert.equal(result.url, INIT_POINT);

  const preference = JSON.parse(calls[0].options.payload);
  assert.equal(calls[0].options.headers.Authorization, "Bearer TOKEN");
  assert.equal(preference.items[0].quantity, 3);
  assert.equal(preference.items[0].unit_price, 100);
  assert.match(preference.items[0].title, /de Tia Lu/);
  assert.equal(preference.external_reference, result.ref);
  assert.match(result.ref, /^[\w-]{1,64}$/);
  assert.ok(preference.statement_descriptor.length <= 13);
  assert.ok(Object.values(preference.back_urls).every((url) => url.startsWith("https://")));
});

test("recusa pedidos inválidos sem chamar o Mercado Pago", () => {
  const { calls, post } = loadBackend();
  const invalid = [
    { id: "nao-existe", units: 1, amount: 10 },
    { id: "constructor", units: 1, amount: 10 },
    { id: "gelada", units: 1, amount: 1 },
    { id: "gelada", units: 2, amount: 60 },
    { id: "sofa", units: 21, amount: 2100 },
    { id: "sofa", units: 0.5, amount: 50 },
    { id: "sofa", units: -1, amount: -100 },
  ];
  invalid.forEach((params) => assert.equal(post(params).ok, false, JSON.stringify(params)));
  assert.equal(calls.length, 0);
});

test("falha do Mercado Pago ou token ausente não vaza detalhes", () => {
  const failures = [{ status: 401, body: { message: "segredo" } }, { token: null }, { body: {} }];
  failures.forEach((options) => {
    const result = loadBackend(options).post({ id: "gelada", units: 1, amount: 30 });
    assert.deepEqual(result, { ok: false, error: "Pagamento no cartão indisponível" });
  });
});

const PRESENT = { type: "present", id: "gelada", units: "1", amount: "30", giver: "Zé", message: "Felicidades!" };
const notice = (id) => ({ origem: "mercadopago", type: "payment", "data.id": id });

test("anota quem deu, presente, valor e recado", () => {
  const { send, money } = loadBackend();
  const { ok, ref } = send(PRESENT);
  assert.equal(ok, true);
  assert.deepEqual(money()[0].slice(1), ["Zé", "Cota da “só uma” do noivo", 30, "Pix", "Conferir no extrato", "Felicidades!", ref]);
  assert.equal(send({ ...PRESENT, giver: "" }).ok, false);
  assert.equal(money().length, 1);
});

test("nome e recado não viram fórmula na planilha", () => {
  const { send, money } = loadBackend();
  send({ ...PRESENT, giver: "=SOMA(1)", message: "+55" });
  assert.equal(money()[0][1], "'=SOMA(1)");
  assert.equal(money()[0][6], "'+55");
});

test("cartão atualiza a mesma linha e o aviso marca como pago", () => {
  const { send, post, money, payment, context } = loadBackend();
  const { ref } = send(PRESENT);
  assert.equal(post({ ...PRESENT, type: "checkout", ref }).ref, ref);
  assert.equal(money().length, 1);
  assert.deepEqual(money()[0].slice(4, 6), ["Cartão", "Aguardando pagamento"]);

  Object.assign(payment, { status: "approved", external_reference: ref });
  assert.equal(send(notice("123456789")).html, "ok");
  assert.equal(money()[0][5], "Pago");

  payment.status = "rejected";
  send(notice("123456780"));
  assert.equal(money()[0][5], "Pago");

  payment.status = "refunded";
  context.doPost({ parameter: { origem: "mercadopago" }, postData: { contents: JSON.stringify({ data: { id: "123456789" } }) } });
  assert.equal(money()[0][5], "Devolvido");
});

test("volta do convidado confere a situação; aviso falso não muda nada", () => {
  const { send, money, payment, calls } = loadBackend();
  const { ref } = send(PRESENT);
  assert.equal(send({ type: "confirm", payment_id: "../users/me" }).ok, false);
  assert.equal(calls.length, 0);
  Object.assign(payment, { status: "approved", external_reference: "AV-000000000000" });
  assert.equal(send({ type: "confirm", payment_id: "123456789" }).ok, false);
  assert.equal(money()[0][5], "Conferir no extrato");
  payment.external_reference = ref;
  assert.equal(send({ type: "confirm", payment_id: "123456789" }).ok, true);
  assert.equal(money()[0][5], "Pago");
});

test("cartão sem registro anterior cria a linha com o nome", () => {
  const { post, money } = loadBackend();
  post({ ...PRESENT, type: "checkout", ref: "" });
  post({ id: "gelada", units: 1, amount: 30 });
  assert.equal(money()[0][1], "Zé");
  assert.equal(money()[1][1], "Não informado");
});

test("cotas do sofá entram nas duas abas; presente físico só na sua", () => {
  const { send, money, sheets } = loadBackend();
  const sofa = send({ type: "gift", id: "sofa", giver: "Bia", units: "2", amount: "200" });
  assert.equal(sofa.given, 2);
  assert.deepEqual(money()[0].slice(1, 4), ["Bia", "Sofá novo (cotas) x 2", 200]);
  assert.equal(money()[0][7], sofa.ref);
  assert.equal(send({ type: "gift", id: "boleira", giver: "Bia" }).ref, undefined);
  assert.equal(money().length, 1);
  assert.equal(sheets["Quem vai dar"].rows.length, 3);
});

test("endereço do aviso é o mesmo do site e tipos desconhecidos são recusados", () => {
  const { context, send } = loadBackend();
  assert.ok(read("assets/js/main.js").includes(vm.runInContext("WEB_APP_URL", context)));
  assert.equal(send({ type: "constructor" }).ok, false);
});
