/* =========================================================
   Pagamento no cartão (Mercado Pago, Checkout Pro)
   O Apps Script cria o pagamento e devolve o link; o convidado paga
   na página do Mercado Pago e volta para o site com ?pagamento=...
   Usa CONFIG e $ de main.js (carregado em seguida).
   ========================================================= */
const CARD_BUTTON_LABEL = "Pagar no cartão";
const CHECKOUT_HOST = /(^|\.)mercadopago\.com(\.br)?$/;
const PAYMENT_PARAM = "pagamento";

const PAYMENT_MESSAGES = Object.freeze({
  aprovado: {
    title: "Presente recebido!",
    text: "Seu pagamento foi aprovado. Muito obrigado por fazer parte desse momento com a gente.",
    showThanks: true,
  },
  pendente: {
    title: "Pagamento em análise",
    text: "O Mercado Pago ainda está confirmando o seu pagamento e avisa você por e-mail. Não precisa pagar de novo.",
    showThanks: true,
  },
  recusado: {
    title: "O pagamento não foi concluído",
    text: "Se quiser, escolha o presente de novo para tentar outro cartão ou pagar com Pix.",
    showThanks: false,
  },
});

function setCardNote(text, isError = false) {
  const note = $("#cardNote");
  note.textContent = text;
  note.classList.toggle("is-error", isError);
}

function setCardBusy(isBusy) {
  const button = $("#payCard");
  button.disabled = isBusy;
  button.textContent = isBusy ? "Abrindo o Mercado Pago…" : CARD_BUTTON_LABEL;
}

function resetCardPayment() {
  setCardNote("");
  setCardBusy(false);
}

function isCheckoutUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && CHECKOUT_HOST.test(url.hostname);
  } catch (error) {
    return false;
  }
}

async function requestCheckoutUrl(gift) {
  const result = await sheetApi.post(CONFIG.sheetUrl, {
    type: "checkout",
    id: gift.id,
    units: gift.units,
    amount: gift.price,
    giver: gift.giver,
    message: gift.message,
    ref: gift.ref,
  });
  if (!result.ok) throw new Error(result.error || "Pagamento recusado pelo servidor");
  if (!isCheckoutUrl(result.url)) throw new Error("Link de pagamento inválido");
  return result.url;
}

// gift: { id, units, price, giver, message, ref } — price é o valor total
// isCurrent: evita redirecionar se o convidado fechou o modal ou trocou de presente
async function payWithCard(gift, isCurrent) {
  if (!CONFIG.cardPaymentEnabled) {
    setCardNote("Pagamento no cartão via Mercado Pago chega em breve. Por enquanto, use o Pix 💚");
    return;
  }
  setCardNote("");
  setCardBusy(true);
  try {
    const url = await requestCheckoutUrl(gift);
    if (isCurrent()) window.location.assign(url);
  } catch (error) {
    console.error("Falha ao abrir o pagamento no cartão:", error);
    if (!isCurrent()) return;
    setCardBusy(false);
    setCardNote("Não conseguimos abrir o pagamento agora. Tente de novo ou use o Pix.", true);
  }
}

/* ---------- volta do Mercado Pago ---------- */
// pede para a planilha conferir a situação no Mercado Pago (reforço do aviso automático)
async function confirmPaymentReturn(paymentId) {
  if (!CONFIG.sheetUrl || !/^\d+$/.test(paymentId || "")) return;
  try {
    const result = await sheetApi.post(CONFIG.sheetUrl, { type: "confirm", payment_id: paymentId });
    if (!result.ok) throw new Error(result.error || "Pagamento não encontrado");
  } catch (error) {
    console.error("Não foi possível atualizar a situação do pagamento:", error);
  }
}

function showPaymentReturn() {
  const params = new URLSearchParams(window.location.search);
  const status = params.get(PAYMENT_PARAM);
  if (!status || !Object.hasOwn(PAYMENT_MESSAGES, status)) return;
  const message = PAYMENT_MESSAGES[status];
  confirmPaymentReturn(params.get("payment_id"));

  // limpa o endereço para a mensagem não reaparecer ao atualizar a página
  window.history.replaceState(null, "", window.location.pathname + window.location.hash);

  $("#paymentTitle").textContent = message.title;
  $("#paymentText").textContent = message.text;
  $("#paymentThanks").hidden = !message.showThanks;
  const modal = $("#paymentModal");
  if (typeof modal.showModal === "function") modal.showModal();
  else modal.setAttribute("open", "");
}

function setupCardPayment() {
  const modal = $("#paymentModal");
  $("#paymentClose").addEventListener("click", () => modal.close());
  $("#paymentOk").addEventListener("click", () => modal.close());
  modal.addEventListener("click", (event) => {
    if (event.target === modal) modal.close();
  });
  // botão "voltar" do navegador pode restaurar a página com o botão travado
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) resetCardPayment();
  });
}
