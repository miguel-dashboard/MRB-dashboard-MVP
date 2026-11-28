// Un período operativo se expresa mediante fechas calendario (YYYY-MM-DD).
// Para registros Mongoose guardados a medianoche UTC, el final es exclusivo.
const DAY_MS = 86400000;
function validDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function dashboardPeriod(query = {}) {
  const { from, to } = query;
  if (from === undefined && to === undefined) {
    return { filter: {}, period: { mode: "historical", from: null, to: null } };
  }
  if (!validDay(from) || !validDay(to)) {
    throw new RangeError("Debes indicar from y to con fechas válidas YYYY-MM-DD");
  }
  const start = Date.parse(from + "T00:00:00.000Z");
  const end = Date.parse(to + "T00:00:00.000Z");
  if (end < start || (end - start) / DAY_MS > 365) {
    throw new RangeError("El rango debe ser ascendente y cubrir como máximo 366 días");
  }
  return {
    filter: { fecha: { $gte: new Date(start), $lt: new Date(end + DAY_MS) } },
    period: { mode: "range", from, to },
  };
}
module.exports = { validDay, dashboardPeriod };
