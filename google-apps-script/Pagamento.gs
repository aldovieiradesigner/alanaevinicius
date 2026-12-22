/**
 * Pagamento no cartão (Mercado Pago, Checkout Pro).
 * Cole em um segundo arquivo do mesmo projeto do Apps Script, chamado "Pagamento".
 *
 * POST type=checkout → cria o pagamento e devolve o link do Mercado Pago
 *
 * O Access Token fica SÓ em Configurações do projeto → Propriedades do script,
 * com o nome MP_ACCESS_TOKEN. Nunca escreva o token neste arquivo.
 */
const MP_TOKEN_PROPERTY = "MP_ACCESS_TOKEN";
const MP_PREFERENCES_URL = "https://api.mercadopago.com/checkout/preferences";
const SITE_URL = "https://alanaevinicius.com/";
const MP_STATEMENT = "ALANAEVINI"; // nome na fatura do cartão (até 13 letras)
const MP_MAX_INSTALLMENTS = 12;
// boleto, Pix e lotérica ficam de fora: o Pix do site já é direto, sem passar pelo checkout
const MP_EXCLUDED_TYPES = ["ticket", "bank_transfer", "atm"];
const CHECKOUT_UNAVAILABLE = "Pagamento no cartão indisponível";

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
  sofa: { title: "Sofá novo (cotas)", price: 100, maxUnits: 20 },
};

// valida o pedido; o valor cobrado é sempre o deste arquivo, nunca o do navegador
function readCheckout(params) {
  const id = String(params.id || "").trim();
  const gift = Object.prototype.hasOwnProperty.call(CHECKOUT_GIFTS, id) ? CHECKOUT_GIFTS[id] : null;
  if (!gift) throw new Error("Presente não encontrado");

  const units = Number(params.units || 1);
  if (!Number.isInteger(units) || units < 1 || units > (gift.maxUnits || 1)) throw new Error("Quantidade inválida");

  // se o convidado viu outro preço no site, é melhor avisar do que cobrar diferente
  if (Number(params.amount) !== gift.price * units) throw new Error("Valor desatualizado");
  return { id, title: gift.title, price: gift.price, units };
}

function buildPreference(order) {
  const backUrl = (status) => SITE_URL + "?pagamento=" + status;
  return {
    items: [
      { id: order.id, title: order.title, quantity: order.units, unit_price: order.price, currency_id: "BRL" },
    ],
    payment_methods: {
      excluded_payment_types: MP_EXCLUDED_TYPES.map((id) => ({ id })),
      installments: MP_MAX_INSTALLMENTS,
    },
    back_urls: { success: backUrl("aprovado"), pending: backUrl("pendente"), failure: backUrl("recusado") },
    auto_return: "approved",
    statement_descriptor: MP_STATEMENT,
    external_reference: [order.id, order.units, Date.now()].join("-"),
  };
}

function requestPreference(preference) {
  const token = PropertiesService.getScriptProperties().getProperty(MP_TOKEN_PROPERTY);
  if (!token) throw new Error("Falta a propriedade " + MP_TOKEN_PROPERTY);

  const response = UrlFetchApp.fetch(MP_PREFERENCES_URL, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + token.trim() },
    payload: JSON.stringify(preference),
    muteHttpExceptions: true,
  });
  const status = response.getResponseCode();
  if (status < 200 || status >= 300) {
    throw new Error("Mercado Pago respondeu " + status + ": " + response.getContentText().slice(0, 500));
  }
  const url = JSON.parse(response.getContentText()).init_point;
  if (!url) throw new Error("Mercado Pago não devolveu o link de pagamento");
  return url;
}

function createCheckout(params) {
  const order = readCheckout(params);
  try {
    return { ok: true, url: requestPreference(buildPreference(order)) };
  } catch (error) {
    // o detalhe fica no registro do Apps Script; o convidado só vê a mensagem genérica
    console.error("Falha ao criar o pagamento:", error);
    return { ok: false, error: CHECKOUT_UNAVAILABLE };
  }
}

/**
 * Rode esta função no editor (botão Executar) depois de guardar o token.
 * Ela pede a autorização do Google e mostra um link de pagamento de R$ 30
 * no registro. Criar o link não cobra nada.
 */
function testarCartao() {
  const order = readCheckout({ id: "gelada", units: 1, amount: 30 });
  console.log("Tudo certo! Link de teste: " + requestPreference(buildPreference(order)));
}
