// Las fechas de operación se reciben como YYYY-MM-DD y Mongoose las guarda
// a las 00:00 UTC. Deben compararse como días calendario, no como horas locales.
const BUSINESS_TIME_ZONE = "America/Santiago";

function chileDayKey(value = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function storedDayKey(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function utcMonthBounds(year, month) {
  if (!Number.isInteger(year) || !Number.isInteger(month) ||
      year < 1 || month < 1 || month > 12) {
    throw new RangeError("Mes operacional inválido");
  }
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 1)),
  };
}

module.exports = { chileDayKey, storedDayKey, utcMonthBounds };
