/* =========================================================
   Pix "copia e cola" (BR Code estático com valor)
   Segue o padrão EMV do Banco Central (Manual do BR Code).
   Uso: buildPixPayload({ key, name, city, amount }) → string
   ========================================================= */
(function (global) {
  "use strict";

  const MAX_NAME = 25;
  const MAX_CITY = 15;
  const PIX_GUI = "br.gov.bcb.pix";
  const STATIC_TXID = "***";

  // o BR Code aceita só ASCII: remove acentos e caracteres especiais
  const toAscii = (text, max) =>
    String(text)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9 .\-]/g, "")
      .trim()
      .toUpperCase()
      .slice(0, max);

  const field = (id, value) => `${id}${String(value.length).padStart(2, "0")}${value}`;

  function crc16(payload) {
    let crc = 0xffff;
    for (let i = 0; i < payload.length; i++) {
      crc ^= payload.charCodeAt(i) << 8;
      for (let b = 0; b < 8; b++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  function buildPixPayload({ key, name, city, amount }) {
    if (!key) throw new Error("Chave Pix não configurada.");
    if (!(amount > 0)) throw new Error("Valor do Pix inválido.");

    const payload = [
      field("00", "01"),
      field("26", field("00", PIX_GUI) + field("01", String(key).trim())),
      field("52", "0000"),
      field("53", "986"),
      field("54", Number(amount).toFixed(2)),
      field("58", "BR"),
      field("59", toAscii(name, MAX_NAME)),
      field("60", toAscii(city, MAX_CITY)),
      field("62", field("05", STATIC_TXID)),
      "6304",
    ].join("");

    return payload + crc16(payload);
  }

  global.buildPixPayload = buildPixPayload;
})(window);
