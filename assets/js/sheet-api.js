/* =========================================================
   Comunicação com o Google Apps Script (planilhas)
   GET  ?action=...  → lê dados (ex.: presentes físicos já escolhidos)
   POST type=...     → grava (confirmação de presença, presente físico)
   O Apps Script responde JSON com { ok, ... }.
   ========================================================= */
(function (global) {
  "use strict";

  async function readJson(response) {
    if (!response.ok) throw new Error(`Planilha respondeu ${response.status}`);
    const data = await response.json();
    if (!data || typeof data !== "object") throw new Error("Resposta inválida da planilha");
    return data;
  }

  async function sheetGet(url, action) {
    const target = new URL(url);
    target.searchParams.set("action", action);
    return readJson(await fetch(target, { method: "GET" }));
  }

  // corpo form-urlencoded = requisição "simples" (sem preflight CORS),
  // formato que o Apps Script aceita e lê em e.parameter
  async function sheetPost(url, params) {
    return readJson(await fetch(url, { method: "POST", body: new URLSearchParams(params) }));
  }

  global.sheetApi = Object.freeze({ get: sheetGet, post: sheetPost });
})(window);
