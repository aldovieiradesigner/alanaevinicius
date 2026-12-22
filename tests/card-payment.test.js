"use strict";
// node --test tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const plain = (value) => JSON.parse(JSON.stringify(value));
const INIT_POINT = "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1";

function loadBackend({ token = "TOKEN", status = 201, body = { init_point: INIT_POINT } } = {}) {
  const calls = [];
  const context = vm.createContext({
    console: { error() {}, log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => token }) },
    UrlFetchApp: {
      fetch(url, options) {
        calls.push({ url, options });
        return { getResponseCode: () => status, getContentText: () => JSON.stringify(body) };
      },
    },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text) => ({ setMimeType: () => JSON.parse(text) }),
    },
  });
  vm.runInContext(read("google-apps-script/Code.gs") + "\n" + read("google-apps-script/Pagamento.gs"), context);
  const post = (params) => plain(context.doPost({ parameter: { type: "checkout", ...params } }));
  return { context, calls, post };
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
  assert.deepEqual(post({ id: "sofa", units: "3", amount: "300" }), { ok: true, url: INIT_POINT });

  const preference = JSON.parse(calls[0].options.payload);
  assert.equal(calls[0].options.headers.Authorization, "Bearer TOKEN");
  assert.equal(preference.items[0].quantity, 3);
  assert.equal(preference.items[0].unit_price, 100);
  assert.match(preference.external_reference, /^[\w-]{1,64}$/);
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
