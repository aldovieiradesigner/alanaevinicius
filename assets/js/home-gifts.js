/* =========================================================
   Presentes físicos (para a casa)
   O convidado escolhe, informa o nome ou apelido e a escolha vai
   para a planilha "Presentes físicos". Os presentes que já foram
   escolhidos aparecem como "Já presenteado".
   Usa CONFIG, el e $ de main.js (carregado em seguida).
   ========================================================= */
// unitPrice: presente em cotas (o convidado escolhe quantas e paga por Pix ou cartão)
const HOME_GIFTS = Object.freeze([
  { id: "sofa", title: "Sofá novo (cotas de R$ 100)", quantity: 20, unitPrice: 100 },
  { id: "jantar", title: "Aparelho de jantar", quantity: 2 },
  { id: "facas", title: "Jogo de facas", quantity: 1 },
  { id: "tacas", title: "Jogo de taças (vinho)", quantity: 2 },
  { id: "sobremesa", title: "Jogo de sobremesa", quantity: 3 },
  { id: "boleira", title: "Boleira", quantity: 2 },
  { id: "cama", title: "Jogo de cama", quantity: 5 },
  { id: "lencol", title: "Jogo de lençol", quantity: 5 },
  { id: "tapete", title: "Tapete", quantity: 2 },
  { id: "triturador", title: "Triturador", quantity: 1 },
  { id: "talheres", title: "Conjunto de talheres", quantity: 1 },
  { id: "abridor", title: "Abridor de vinho", quantity: 1 },
  { id: "quadro", title: "Quadro decorativo", quantity: 1 },
  { id: "toalhas", title: "Jogo de toalhas", quantity: 1 },
  { id: "tapetes-cozinha", title: "Kit de tapetes para cozinha", quantity: 1 },
]);

const GIVER_LENGTH = Object.freeze({ min: 2, max: 60 });
const SHEET_ACTION_HOME_GIFTS = "physical-gifts";

let homeGiftState = HOME_GIFTS.map((gift) => ({ ...gift, given: 0 }));
let selectedHomeGiftId = null;
let selectedUnits = 1;
const homeGiftCards = new Map();

const remainingOf = (gift) => Math.max(gift.quantity - gift.given, 0);
const findHomeGift = (id) => homeGiftState.find((gift) => gift.id === id);

function homeStockText(gift) {
  const left = remainingOf(gift);
  if (left === 0) return "Já presenteado ✓";
  if (gift.unitPrice) return `Faltam ${left} de ${gift.quantity} cotas`;
  if (gift.quantity === 1) return "Falta 1";
  return `Faltam ${left} de ${gift.quantity}`;
}

/* ---------- cards ---------- */
function homeGiftCard(gift) {
  const li = el("li", "gift gift--home reveal");

  const art = el("div", "gift__art");
  const img = el("img");
  img.src = `assets/img/presentes/casa/${gift.id}.webp`;
  img.alt = `${gift.title} (imagem ilustrativa)`;
  img.loading = "lazy";
  img.width = 600;
  img.height = 450;
  art.append(img, el("span", "gift__stamp", "Presenteado"));

  const top = el("div", "gift__top");
  top.append(el("span", "gift__tag", "Para a casa"));

  const foot = el("div", "gift__foot");
  const button = el("button", "btn btn--small", "Presentear");
  button.type = "button";
  button.addEventListener("click", () => openHomeGiftModal(gift.id));
  foot.append(el("span", "gift__stock"), button);

  li.append(art, top, el("h3", "gift__title", gift.title), foot);
  homeGiftCards.set(gift.id, li);
  updateHomeGiftCard(gift);
  return li;
}

function updateHomeGiftCard(gift) {
  const card = homeGiftCards.get(gift.id);
  if (!card) return;
  const isGiven = remainingOf(gift) === 0;
  card.classList.toggle("is-given", isGiven);
  card.querySelector(".gift__stock").textContent = homeStockText(gift);
  const button = card.querySelector(".btn");
  button.disabled = isGiven;
  button.textContent = isGiven ? "Presenteado" : "Presentear";
}

function renderHomeGifts() {
  const grid = $("#homeGiftGrid");
  if (grid) grid.replaceChildren(...homeGiftState.map(homeGiftCard));
}

/* ---------- dados da planilha ---------- */
function isValidCount(entry) {
  return (
    entry &&
    typeof entry.id === "string" &&
    Number.isInteger(entry.quantity) && entry.quantity >= 0 &&
    Number.isInteger(entry.given) && entry.given >= 0
  );
}

function applyHomeGiftCounts(entries) {
  const counts = new Map(entries.filter(isValidCount).map((entry) => [entry.id, entry]));
  homeGiftState = homeGiftState.map((gift) => {
    const count = counts.get(gift.id);
    return count ? { ...gift, quantity: count.quantity, given: count.given } : gift;
  });
  homeGiftState.forEach(updateHomeGiftCard);
}

async function loadHomeGiftCounts() {
  if (!CONFIG.sheetUrl) return;
  try {
    const data = await sheetApi.get(CONFIG.sheetUrl, SHEET_ACTION_HOME_GIFTS);
    if (!data.ok || !Array.isArray(data.gifts)) throw new Error(data.error || "Lista inválida");
    applyHomeGiftCounts(data.gifts);
  } catch (error) {
    console.error("Não foi possível carregar os presentes já escolhidos:", error);
  }
}

/* ---------- cotas ---------- */
function setUnits(gift, units) {
  const max = Math.max(remainingOf(gift), 1);
  selectedUnits = Math.min(Math.max(units, 1), max);
  $("#homeUnits").textContent = String(selectedUnits);
  $("#homeUnitsMinus").disabled = selectedUnits <= 1;
  $("#homeUnitsPlus").disabled = selectedUnits >= max;
  const label = selectedUnits === 1 ? "cota" : "cotas";
  $("#homeUnitsTotal").textContent = `${selectedUnits} ${label} · ${currency.format(selectedUnits * gift.unitPrice)}`;
}

function setupUnitsControl(gift) {
  const field = $("#homeUnitsField");
  field.hidden = !gift.unitPrice;
  $("#homeGiftSubmit").textContent = gift.unitPrice ? "Continuar para o pagamento" : "Confirmar presente";
  if (gift.unitPrice) setUnits(gift, 1);
}

// pagamento das cotas: reaproveita o modal de Pix/cartão dos presentes de brincadeira
function openUnitsPayment(gift, units, giver, ref = "") {
  $("#homeGiftModal").close();
  const label = units === 1 ? "1 cota" : `${units} cotas`;
  openGiftModal({
    id: gift.id,
    units,
    giver,
    ref,
    title: `${gift.title.replace(/\s*\(.*\)$/, "")} · ${label}`,
    price: units * gift.unitPrice,
  });
}

/* ---------- modal ---------- */
function setHomeGiftStatus(text, isError = false) {
  const status = $("#homeGiftStatus");
  status.textContent = text;
  status.classList.toggle("is-error", isError);
}

function openHomeGiftModal(id) {
  const gift = findHomeGift(id);
  if (!gift || remainingOf(gift) === 0) return;
  selectedHomeGiftId = id;

  const form = $("#homeGiftForm");
  form.reset();
  form.hidden = false;
  $("#homeGiverError").textContent = "";
  $("#homeGiver").closest(".field").classList.remove("has-error");
  $("#homeModalTitle").textContent = gift.title;
  $("#homeModalStock").textContent = homeStockText(gift);
  $("#homeGiftThanks").hidden = true;
  setHomeGiftStatus("");
  setupUnitsControl(gift);

  const modal = $("#homeGiftModal");
  if (typeof modal.showModal === "function") modal.showModal();
  else modal.setAttribute("open", "");
  $("#homeGiver").focus();
}

function readGiver() {
  return String($("#homeGiver").value || "").trim().replace(/\s+/g, " ");
}

function giverError(giver) {
  if (giver.length < GIVER_LENGTH.min) return "Conta pra gente seu nome ou apelido.";
  if (giver.length > GIVER_LENGTH.max) return "Nome muito longo.";
  return "";
}

function showHomeGiftSuccess(gift, giver) {
  $("#homeGiftForm").hidden = true;
  $("#homeModalStock").textContent = homeStockText(gift);
  $("#homeGiftThanks").hidden = false;
  setHomeGiftStatus(`Anotado, ${giver}! Seu nome ficou guardado com esse presente. ♥`);
}

async function submitHomeGift(event) {
  event.preventDefault();
  const gift = findHomeGift(selectedHomeGiftId);
  if (!gift) return;

  const giver = readGiver();
  const error = giverError(giver);
  $("#homeGiverError").textContent = error;
  $("#homeGiver").closest(".field").classList.toggle("has-error", Boolean(error));
  if (error) return;

  const units = gift.unitPrice ? selectedUnits : 1;
  if (!CONFIG.sheetUrl && gift.unitPrice) {
    // sem planilha ainda: não registra, mas não impede o presente em dinheiro
    console.warn("CONFIG.sheetUrl vazio: cotas não registradas na planilha.");
    openUnitsPayment(gift, units, giver);
    return;
  }
  if (!CONFIG.sheetUrl) {
    console.warn("Configure CONFIG.sheetUrl (Apps Script) para registrar os presentes físicos.");
    setHomeGiftStatus("A lista ainda está sendo preparada. Tente de novo mais tarde. ♥", true);
    return;
  }

  const button = $("#homeGiftForm button[type=submit]");
  button.disabled = true;
  setHomeGiftStatus("Enviando…");
  try {
    const amount = gift.unitPrice ? units * gift.unitPrice : "";
    const result = await sheetApi.post(CONFIG.sheetUrl, { type: "gift", id: gift.id, giver, units, amount });
    if (isValidCount(result)) applyHomeGiftCounts([result]);
    if (result.ok && gift.unitPrice) {
      openUnitsPayment(findHomeGift(gift.id), units, giver, result.ref);
    } else if (result.ok) {
      showHomeGiftSuccess(findHomeGift(gift.id), giver);
    } else if (result.error === "esgotado") {
      const updated = findHomeGift(gift.id);
      if (gift.unitPrice && remainingOf(updated) > 0) setUnits(updated, selectedUnits);
      setHomeGiftStatus(
        gift.unitPrice && remainingOf(updated) > 0
          ? `Só restam ${remainingOf(updated)} cotas. Ajuste a quantidade e tente de novo. ♥`
          : "Alguém acabou de escolher o último. Que tal outro da lista? ♥",
        true
      );
    } else {
      throw new Error(result.error || "Falha ao registrar");
    }
  } catch (requestError) {
    console.error("Falha ao registrar o presente físico:", requestError);
    setHomeGiftStatus("Não conseguimos registrar agora. Confira sua internet e tente de novo.", true);
  } finally {
    button.disabled = false;
  }
}

function setupHomeGifts() {
  renderHomeGifts();
  const modal = $("#homeGiftModal");
  if (!modal) return;
  $("#homeModalClose").addEventListener("click", () => modal.close());
  modal.addEventListener("click", (event) => {
    if (event.target === modal) modal.close();
  });
  $("#homeGiftForm").addEventListener("submit", submitHomeGift);
  $("#homeUnitsMinus").addEventListener("click", () => setUnits(findHomeGift(selectedHomeGiftId), selectedUnits - 1));
  $("#homeUnitsPlus").addEventListener("click", () => setUnits(findHomeGift(selectedHomeGiftId), selectedUnits + 1));
  loadHomeGiftCounts();
}
