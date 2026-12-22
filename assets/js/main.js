/* =========================================================
   Alana & Vinicius · site do casamento
   Edite CONFIG e GIFTS para personalizar.
   ========================================================= */
const CONFIG = Object.freeze({
  weddingDate: "2027-01-30T15:30:00-03:00", // horário de Assú/RN (UTC-3)
  venueQuery: "Matriz Bem-Aventurada Lindalva e São Cristóvão, Assú - RN",
  calendarTitle: "Casamento Alana & Vinicius",
  // Pix dos presentes: o QR Code de cada presente já sai com o valor exato
  pixKey: "34418b09-2262-4796-b686-c39529716872",
  pixHolder: "Banco Mercado Pago",
  pixName: "Alana e Vinicius", // nome que aparece no Pix (até 25 letras)
  pixCity: "Assu", // cidade do recebedor (até 15 letras)
  // Cartão via Mercado Pago (card-payment.js). Só mude para true depois de
  // publicar o Apps Script com o token: veja google-apps-script/README.md.
  cardPaymentEnabled: true,
  // Planilhas do Google (confirmações de presença e presentes físicos).
  // Cole aqui a URL do Apps Script publicado (termina em /exec). Veja
  // google-apps-script/README.md. Enquanto estiver vazia, a confirmação
  // e os presentes físicos não podem ser enviados.
  sheetUrl: "https://script.google.com/macros/s/AKfycbwbOggAXjQDQJDnFkFfZVFkHrWDt0uhZ3zf129A5SidQ_erG-eHqIdattrIcdvgczo/exec",
  rsvpDeadline: "15 de janeiro de 2027",
});

const GIFTS = Object.freeze([
  { img: "sogra", title: "Kit sobrevivência ao almoço de domingo com a sogra", price: 150, cat: "casal" },
  { img: "futebol", title: "Taxa para o noivo não ver futebol no domingo", price: 170, cat: "noiva" },
  { img: "nada", title: "Fundo de emergência para quando a noiva disser “nada”", price: 99, cat: "noivo" },
  { img: "paz", title: "Ajuda para a noiva não matar o noivo no 1º mês", price: 150, cat: "noiva" },
  { img: "garantia", title: "Garantia estendida do noivo", price: 200, cat: "noiva" },
  { img: "controle", title: "Controle da TV oficialmente da noiva", price: 49, cat: "noiva" },
  { img: "churrasco", title: "Cota do churrasco de domingo do noivo", price: 90, cat: "noivo" },
  { img: "sapato", title: "Mais um sapato que a noiva “não tinha”", price: 160, cat: "noiva" },
  { img: "cochilo", title: "Vale-cochilo sem interrupções para o noivo", price: 45, cat: "noivo" },
  { img: "terapia", title: "Terapia de casal preventiva", price: 180, cat: "casal" },
  { img: "boleto", title: "Adote um boleto do casal", price: 70, cat: "casal" },
  { img: "tia", title: "Lugar longe da tia do “e os filhos?”", price: 95, cat: "casal" },
  { img: "luademel", title: "Cota da lua de mel", price: 200, cat: "casal" },
  { img: "pizza", title: "Primeira briga do casal", price: 60, cat: "casal" },
  { img: "buque", title: "Pra noiva jogar o buquê na sua direção", price: 130, cat: "casal" },
  { img: "carro", title: "Playlist do noivo no carro", price: 35, cat: "noivo" },
  { img: "papo", title: "Fone antirruído para quem sentar do lado do noivo", price: 65, cat: "noivo" },
  { img: "paciencia", title: "Carregador portátil de paciência para a noiva", price: 77, cat: "noiva" },
  { img: "gelada", title: "Cota da “só uma” do noivo", price: 30, cat: "noivo" },
  { img: "resume", title: "Botão “resume, amor” para as histórias do noivo", price: 50, cat: "noiva" },
  { img: "minutinhos", title: "Os “cinco minutinhos” de conversa do noivo na porta", price: 55, cat: "noivo" },
  { img: "fila", title: "Senha de fura-fila, porque a noiva não espera", price: 90, cat: "noiva" },
  { img: "saideira", title: "Patrocínio da 5ª saideira do noivo", price: 40, cat: "noivo" },
  { img: "contaate10", title: "Curso intensivo de contar até 10 (ela trava no 3)", price: 110, cat: "noiva" },
  { img: "penetra", title: "Levar um convidado que não foi convidado", price: 100, cat: "casal" },
]);

const CATEGORY_LABEL = Object.freeze({ casal: "Para o casal", noiva: "Para a noiva", noivo: "Para o noivo" });
const COUNTDOWN_TICK_MS = 1000;
const TEAR_HEIGHT = 34;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ---------- aleatório com semente (bordas sempre iguais) ---------- */
function seededRandom(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/* ---------- papel rasgado entre seções ---------- */
function tornPath(width, height, seed) {
  const rand = seededRandom(seed);
  const points = [`M0 0`, `L0 ${height * 0.45}`];
  for (let x = 0; x <= width; x += 6 + rand() * 14) {
    const y = height * (0.3 + rand() * 0.45);
    points.push(`L${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  points.push(`L${width} ${height * 0.5}`, `L${width} 0`, "Z");
  return points.join(" ");
}

function renderTears() {
  $$(".tear").forEach((svg, i) => {
    const width = 1440;
    svg.setAttribute("viewBox", `0 0 ${width} ${TEAR_HEIGHT}`);
    svg.setAttribute("preserveAspectRatio", "none");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", tornPath(width, TEAR_HEIGHT, 1234 + i * 977));
    svg.replaceChildren(path);
  });
}

/* ---------- borda pincelada da foto principal ---------- */
function brushPolygon(isVertical, seed) {
  const rand = seededRandom(seed);
  const pts = [];
  const steps = 160;
  const phase = rand() * Math.PI * 2;
  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * 100;
    // onda suave (pincelada) + fibras finas + respingos ocasionais
    const wave = 3.2 + Math.sin(t / 9 + phase) * 1.8 + Math.sin(t / 3.1) * 0.7;
    const fibre = rand() * 1.4;
    const splash = rand() > 0.93 ? rand() * 3.5 : 0;
    const jag = wave + fibre + splash;
    pts.push(isVertical ? `${jag.toFixed(2)}% ${t.toFixed(2)}%` : `${t.toFixed(2)}% ${(100 - jag).toFixed(2)}%`);
  }
  return isVertical
    ? `polygon(100% 0%, ${pts.join(", ")}, 100% 100%)`
    : `polygon(0% 0%, 100% 0%, ${pts.reverse().join(", ")})`;
}

function applyHeroEdge() {
  const photo = $(".hero__photo");
  if (!photo) return;
  const stacked = window.matchMedia("(max-width: 960px)").matches;
  photo.style.clipPath = brushPolygon(!stacked, 42);
}

/* ---------- contagem regressiva ---------- */
function splitTime(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}

function startCountdown() {
  const target = new Date(CONFIG.weddingDate).getTime();
  const grid = $("#countdown");
  if (!grid || Number.isNaN(target)) return;
  const cells = Object.fromEntries($$("[data-unit]", grid).map((node) => [node.dataset.unit, node]));
  let timer = 0;

  const tick = () => {
    const remaining = target - Date.now();
    if (remaining <= 0) {
      grid.hidden = true;
      $("#countdownDone").hidden = false;
      clearInterval(timer);
      return;
    }
    Object.entries(splitTime(remaining)).forEach(([unit, value]) => {
      const text = unit === "days" ? String(value) : String(value).padStart(2, "0");
      if (cells[unit] && cells[unit].textContent !== text) cells[unit].textContent = text;
    });
  };
  timer = setInterval(tick, COUNTDOWN_TICK_MS);
  tick();
}

/* ---------- links de mapa e agenda ---------- */
function toCalendarStamp(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function setupLinks() {
  const query = encodeURIComponent(CONFIG.venueQuery);
  $("#mapsLink").href = `https://www.google.com/maps/search/?api=1&query=${query}`;

  const start = new Date(CONFIG.weddingDate);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: CONFIG.calendarTitle,
    dates: `${toCalendarStamp(start)}/${toCalendarStamp(end)}`,
    location: CONFIG.venueQuery,
    details: "Contamos com a sua presença! ♥",
  });
  $("#calendarLink").href = `https://calendar.google.com/calendar/render?${params}`;
}

/* ---------- lista de presentes ---------- */
const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function giftCard(gift) {
  const li = el("li", "gift reveal");
  li.dataset.cat = gift.cat;

  const art = el("div", "gift__art");
  const img = el("img");
  img.src = `assets/img/presentes/${gift.img}.webp`;
  img.alt = `${gift.title} (imagem ilustrativa)`;
  img.loading = "lazy";
  img.width = 600;
  img.height = 450;
  art.append(img);

  const top = el("div", "gift__top");
  top.append(el("span", "gift__tag", CATEGORY_LABEL[gift.cat]));

  const foot = el("div", "gift__foot");
  const button = el("button", "btn btn--small", "Presentear");
  button.type = "button";
  button.addEventListener("click", () => openGiftModal({ id: gift.img, title: gift.title, price: gift.price }));
  foot.append(el("span", "gift__price", currency.format(gift.price)), button);

  li.append(art, top, el("h3", "gift__title", gift.title), foot);
  return li;
}

function renderGifts() {
  const grid = $("#giftGrid");
  if (grid) grid.replaceChildren(...GIFTS.map(giftCard));
}

function setupFilters() {
  const chips = $$(".chip");
  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const filter = chip.dataset.filter;
      chips.forEach((c) => {
        const active = c === chip;
        c.classList.toggle("is-active", active);
        c.setAttribute("aria-selected", String(active));
      });
      $$("#giftGrid .gift").forEach((card) => {
        card.hidden = filter !== "todos" && card.dataset.cat !== filter;
      });
    });
  });
}

/* ---------- modal Pix ---------- */
let currentPixPayload = "";
let currentGift = null; // { id, units, price, giver, message, ref } do presente aberto no modal

function renderPixQr(container, payload) {
  const svg = new DOMParser().parseFromString(qrToSvg(payload, { color: "#3b4230", background: "#ffffff" }), "image/svg+xml").documentElement;
  container.replaceChildren(document.importNode(svg, true));
}

// gift.price é o valor total. Nas cotas o nome já foi pedido antes: vem com
// units, giver e ref, e o modal abre direto no pagamento.
function openGiftModal(gift) {
  currentGift = { units: 1, giver: "", message: "", ref: "", ...gift };
  const modal = $("#giftModal");
  const qr = $("#pixQr");
  $("#modalTitle").textContent = gift.title;
  $("#modalPrice").textContent = currency.format(gift.price);
  $("#pixKey").textContent = CONFIG.pixKey;
  $("#pixHolder").textContent = CONFIG.pixHolder;
  $("#copyPix").textContent = "Copiar Pix copia e cola";
  resetCardPayment();
  showGiverStep(!gift.giver);

  try {
    currentPixPayload = buildPixPayload({
      key: CONFIG.pixKey,
      name: CONFIG.pixName,
      city: CONFIG.pixCity,
      amount: gift.price,
    });
    renderPixQr(qr, currentPixPayload);
  } catch (error) {
    console.error("Não foi possível gerar o QR Code Pix:", error);
    currentPixPayload = "";
    qr.replaceChildren(el("p", "modal__note", "Não foi possível gerar o QR Code. Use a chave Pix abaixo."));
  }

  if (typeof modal.showModal === "function") modal.showModal();
  else modal.setAttribute("open", "");
  if (!gift.giver) $("#giverName").focus();
}

function setupModal() {
  const modal = $("#giftModal");
  $("#modalClose").addEventListener("click", () => modal.close());
  modal.addEventListener("click", (event) => {
    if (event.target === modal) modal.close();
  });
  $("#copyPix").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const text = currentPixPayload || CONFIG.pixKey;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "Copiado ✓";
    } catch (error) {
      console.warn("Não foi possível copiar o Pix:", error);
      button.textContent = "Copie manualmente";
    }
  });
  modal.addEventListener("close", () => { currentGift = null; });
  $("#payCard").addEventListener("click", () => {
    const gift = currentGift;
    if (gift) payWithCard(gift, () => currentGift === gift);
  });
  setupGiverStep();
}

/* ---------- confirmação de presença ---------- */
const MIN_NAME_LENGTH = 3;
const PHONE_DIGITS = { min: 10, max: 13 };

function readRsvp(form) {
  const data = new FormData(form);
  return {
    name: String(data.get("name") || "").trim().replace(/\s+/g, " "),
    nickname: String(data.get("nickname") || "").trim().replace(/\s+/g, " "),
    attending: data.get("attending") === "sim",
    guests: Number(data.get("guests") || 0),
    phone: String(data.get("phone") || "").trim(),
    message: String(data.get("message") || "").trim(),
  };
}

function validateRsvp(rsvp) {
  const errors = {};
  if (rsvp.name.length < MIN_NAME_LENGTH) errors.rsvpName = "Conta pra gente o seu nome completo.";
  const digits = rsvp.phone.replace(/\D/g, "");
  if (rsvp.phone && (digits.length < PHONE_DIGITS.min || digits.length > PHONE_DIGITS.max)) {
    errors.rsvpPhone = "Confira o número (com DDD).";
  }
  return errors;
}

function showFieldErrors(form, errors) {
  $$("[data-error-for]", form).forEach((slot) => {
    const message = errors[slot.dataset.errorFor] || "";
    slot.textContent = message;
    slot.closest(".field").classList.toggle("has-error", Boolean(message));
  });
}

function setRsvpStatus(text, isError = false) {
  const status = $("#rsvpStatus");
  status.textContent = text;
  status.classList.toggle("is-error", isError);
}

function rsvpSheetBody(rsvp) {
  return {
    type: "rsvp",
    name: rsvp.name,
    nickname: rsvp.nickname,
    attending: rsvp.attending ? "Sim" : "Não",
    guests: String(rsvp.attending ? rsvp.guests : 0),
    total: String(rsvp.attending ? rsvp.guests + 1 : 0),
    phone: rsvp.phone,
    message: rsvp.message,
  };
}

async function sendRsvpToSheet(rsvp) {
  const result = await sheetApi.post(CONFIG.sheetUrl, rsvpSheetBody(rsvp));
  if (!result.ok) throw new Error(result.error || "Planilha recusou a confirmação");
}

function firstName(rsvp) {
  return rsvp.nickname || rsvp.name.split(" ")[0];
}

function rsvpThanks(rsvp) {
  const who = firstName(rsvp);
  if (rsvp.attending) {
    const party = rsvp.guests > 0 ? `Você e mais ${rsvp.guests} ${rsvp.guests === 1 ? "pessoa" : "pessoas"}` : "Sua presença";
    return {
      script: "presença confirmada",
      title: `Oba, ${who}!`,
      text: `${party} ${rsvp.guests > 0 ? "estão confirmados" : "está confirmada"} para 30 de janeiro de 2027, às 15h30. Mal podemos esperar para celebrar com você!`,
    };
  }
  return {
    script: "obrigado por avisar",
    title: `Que pena, ${who}!`,
    text: "Vamos sentir sua falta, mas agradecemos muito o carinho de responder. Sua resposta foi registrada.",
  };
}

function showRsvpDone(form, rsvp) {
  const done = $("#rsvpDone");
  const message = rsvpThanks(rsvp);
  $("#rsvpDoneScript").textContent = message.script;
  $("#rsvpDoneTitle").textContent = message.title;
  $("#rsvpDoneText").textContent = message.text;
  form.hidden = true;
  done.hidden = false;
  done.focus();
}

function resetRsvp(form) {
  form.reset();
  $("#guestsField").hidden = false;
  setRsvpStatus("");
  $("#rsvpDone").hidden = true;
  form.hidden = false;
  $("#rsvpName").focus();
}

function setupRsvp() {
  const form = $("#rsvpForm");
  if (!form) return;
  $("#rsvpDeadline").textContent = CONFIG.rsvpDeadline;

  const guestsField = $("#guestsField");
  $$("input[name=attending]", form).forEach((radio) =>
    radio.addEventListener("change", () => {
      guestsField.hidden = !readRsvp(form).attending;
    })
  );

  $("#rsvpAgain").addEventListener("click", () => resetRsvp(form));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const rsvp = readRsvp(form);
    const errors = validateRsvp(rsvp);
    showFieldErrors(form, errors);
    if (Object.keys(errors).length > 0) {
      setRsvpStatus("Falta só um detalhe acima.", true);
      return;
    }
    if (!CONFIG.sheetUrl) {
      setRsvpStatus("A confirmação ainda está sendo preparada. Tente de novo em breve.", true);
      return;
    }

    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    setRsvpStatus("Enviando…");
    try {
      await sendRsvpToSheet(rsvp);
      setRsvpStatus("");
      showRsvpDone(form, rsvp);
    } catch (error) {
      console.error("Falha ao enviar a confirmação para a planilha:", error);
      setRsvpStatus("Não conseguimos enviar agora. Confira sua internet e tente de novo.", true);
    } finally {
      button.disabled = false;
    }
  });
}

/* ---------- navegação ---------- */
function setupNav() {
  const nav = $("#nav");
  const toggle = $("#navToggle");
  const menu = $("#navMenu");

  const setOpen = (open) => {
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Fechar menu" : "Abrir menu");
    menu.classList.toggle("is-open", open);
    document.body.style.overflow = open ? "hidden" : "";
  };
  toggle.addEventListener("click", () => setOpen(toggle.getAttribute("aria-expanded") !== "true"));
  $$("a", menu).forEach((a) => a.addEventListener("click", () => setOpen(false)));

  // no desktop o menu fica sempre na versão clara (fixa); no mobile muda ao rolar
  const desktop = window.matchMedia("(min-width: 961px)");
  const onScroll = () => nav.classList.toggle("is-scrolled", desktop.matches || window.scrollY > 40);
  window.addEventListener("scroll", onScroll, { passive: true });
  desktop.addEventListener("change", onScroll);
  onScroll();

  const links = new Map($$("a", menu).map((a) => [a.getAttribute("href").slice(1), a]));
  const spy = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        links.forEach((a, id) => a.classList.toggle("is-active", id === entry.target.id));
      });
    },
    { rootMargin: "-45% 0px -50% 0px" }
  );
  links.forEach((_, id) => {
    const section = document.getElementById(id);
    if (section) spy.observe(section);
  });
}

/* ---------- animação ao rolar ---------- */
function setupReveal() {
  const items = $$(".reveal");
  if (!("IntersectionObserver" in window)) {
    items.forEach((item) => item.classList.add("is-visible"));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
  );
  items.forEach((item) => observer.observe(item));
}

/* ---------- intro (revelação do brasão) ---------- */
function setupIntro(onDone) {
  const root = document.documentElement;
  const intro = $("#intro");
  if (!intro || !root.classList.contains("is-intro")) {
    intro?.remove();
    onDone();
    return;
  }
  let revealed = false;
  const revealSite = () => {
    if (revealed) return;
    revealed = true;
    root.classList.add("is-lifting");
    onDone();
  };
  const finish = () => {
    revealSite();
    root.classList.remove("is-intro", "is-lifting");
    intro.remove();
  };
  const skip = () => intro.classList.add("is-skipped");
  intro.addEventListener("animationstart", (event) => {
    if (event.animationName === "introOut") revealSite();
  });
  intro.addEventListener("animationend", (event) => {
    if (event.animationName === "introOut") finish();
  });
  // celular lento: o limite de segurança do index.html corta a abertura no meio
  intro.addEventListener("animationcancel", (event) => {
    if (event.animationName === "introOut") finish();
  });
  intro.addEventListener("click", skip);
  window.addEventListener("keydown", skip, { once: true });
}

/* ---------- player de música ---------- */
const PLAYER_VOLUME = 0.6;
const PLAYER_FADE_MS = 1200;

function fadeVolume(audio, target, duration) {
  const start = audio.volume;
  const startedAt = performance.now();
  const step = (now) => {
    // o timestamp do requestAnimationFrame pode vir antes de startedAt: limita 0–1
    const progress = Math.min(Math.max((now - startedAt) / duration, 0), 1);
    audio.volume = Math.min(Math.max(start + (target - start) * progress, 0), 1);
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function setupPlayer() {
  const player = $("#player");
  const button = $("#playerBtn");
  const audio = $("#playerAudio");
  if (!player || !button || !audio) return;

  const setPlaying = (isPlaying) => {
    player.classList.toggle("is-playing", isPlaying);
    button.setAttribute("aria-pressed", String(isPlaying));
    button.setAttribute("aria-label", isPlaying ? "Pausar música" : "Tocar música");
  };

  const play = async () => {
    audio.volume = 0;
    try {
      await audio.play();
      fadeVolume(audio, PLAYER_VOLUME, PLAYER_FADE_MS);
      return true;
    } catch (error) {
      setPlaying(false);
      return false;
    }
  };

  // tenta tocar ao abrir; se o navegador bloquear o autoplay,
  // começa no primeiro toque, clique ou tecla do visitante
  const UNLOCK_EVENTS = ["pointerdown", "keydown", "touchend"];
  let userPaused = false;
  const removeUnlock = () => UNLOCK_EVENTS.forEach((type) => window.removeEventListener(type, unlock, true));
  function unlock(event) {
    removeUnlock();
    if (userPaused || !audio.paused || button.contains(event.target)) return;
    play();
  }
  const autoplay = async () => {
    if (await play()) return;
    UNLOCK_EVENTS.forEach((type) => window.addEventListener(type, unlock, true));
  };

  // só mostra o player quando o arquivo de áudio existe
  audio.addEventListener("loadedmetadata", () => { player.hidden = false; });
  audio.addEventListener("error", () => { player.hidden = true; });
  audio.addEventListener("play", () => setPlaying(true));
  audio.addEventListener("pause", () => setPlaying(false));

  button.addEventListener("click", () => {
    removeUnlock();
    if (audio.paused) {
      userPaused = false;
      play();
    } else {
      userPaused = true;
      audio.pause();
    }
  });

  autoplay();
}

/* ---------- init ---------- */
function init() {
  renderTears();
  applyHeroEdge();
  window.addEventListener("resize", applyHeroEdge);
  startCountdown();
  setupLinks();
  renderGifts();
  setupFilters();
  setupHomeGifts();
  setupModal();
  setupCardPayment();
  setupRsvp();
  setupNav();
  setupPlayer();
  setupIntro(() => {
    setupReveal();
    showPaymentReturn();
  });
}

init();
