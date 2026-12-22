/* =========================================================
   Quem está dando o presente (nome e recado), antes do pagamento
   A escolha vai para a aba "Presentes em dinheiro" da planilha.
   Usa CONFIG, $, currentGift (main.js) e giverError (home-gifts.js).
   ========================================================= */
const GIVER_BUTTON_LABEL = "Continuar para o pagamento";

function showGiverStep(isVisible) {
  $("#giverForm").hidden = !isVisible;
  $("#giftPayment").hidden = isVisible;
  $("#giverNote").textContent = "";
  $("#giverMessage").value = ""; // o nome fica, para quem der mais de um presente
  setGiverError("");
  setGiverBusy(false);
}

function setGiverError(text) {
  $("#giverError").textContent = text;
  $("#giverName").closest(".field").classList.toggle("has-error", Boolean(text));
}

function setGiverBusy(isBusy) {
  const button = $("#giverSubmit");
  button.disabled = isBusy;
  button.textContent = isBusy ? "Só um instante…" : GIVER_BUTTON_LABEL;
}

function cleanText(value) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

async function recordPresent(gift) {
  const result = await sheetApi.post(CONFIG.sheetUrl, {
    type: "present",
    id: gift.id,
    units: gift.units,
    amount: gift.price,
    giver: gift.giver,
    message: gift.message,
  });
  if (!result.ok || !result.ref) throw new Error(result.error || "Planilha recusou o presente");
  return result.ref;
}

async function submitGiver(event) {
  event.preventDefault();
  const opened = currentGift;
  if (!opened) return;

  const giver = cleanText($("#giverName").value);
  const message = cleanText($("#giverMessage").value);
  const error = giverError(giver);
  setGiverError(error);
  if (error) {
    $("#giverName").focus();
    return;
  }

  setGiverBusy(true);
  let ref = "";
  try {
    ref = await recordPresent({ ...opened, giver, message });
  } catch (requestError) {
    console.error("Falha ao registrar quem deu o presente:", requestError);
  }
  // o convidado fechou o modal ou abriu outro presente enquanto enviava
  if (currentGift !== opened) return;

  currentGift = { ...opened, giver, message, ref };
  showGiverStep(false);
  $("#copyPix").focus();
  // sem registro, o presente continua possível: no cartão o nome vai junto, no Pix pedimos ajuda
  if (!ref) $("#giverNote").textContent = "Não conseguimos guardar seu nome. Se pagar com Pix, escreva seu nome na mensagem do Pix.";
}

function setupGiverStep() {
  $("#giverForm").addEventListener("submit", submitGiver);
}
