// Etiquetas de atribución declaradas por el cliente; no son permisos ni una fuente verificada.
const fields = Object.freeze(["utmSource", "utmMedium", "utmCampaign", "utmContent"]);
const allowed = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._+:-]*$/u;
const control = /[\p{Cc}\p{Cf}]/u;

function readCampaignUtm(body) {
  const tags = {};
  for (const field of fields) {
    if (!Object.prototype.hasOwnProperty.call(body ?? {}, field)) continue;
    const raw = body[field];
    if (typeof raw !== "string" || control.test(raw)) continue;
    const value = raw.trim();
    // Truncar podría unir etiquetas distintas: el atributo inválido se omite.
    if (!value || value.length > 160 || !allowed.test(value)) continue;
    tags[field] = value;
  }
  return tags;
}

module.exports = { readCampaignUtm };
