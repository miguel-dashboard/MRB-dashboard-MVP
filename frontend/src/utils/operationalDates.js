// Las fechas de jornadas e incidencias se guardan como día calendario
// a medianoche UTC. Formatearlas con la zona local puede mostrar el día anterior.
const chileCalendarFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Santiago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function todayInChile(value = new Date()) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : chileCalendarFormatter.format(date);
}

export function storedDayKey(value) {
  if (typeof value !== "string") return "";
  const day = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "";
}

export function displayStoredDay(value) {
  const key = storedDayKey(value);
  if (!key) return "Sin fecha";
  const [year, month, day] = key.split("-");
  return `${day}/${month}/${year}`;
}
