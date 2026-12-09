export const isRecruitNetworkRegistration = (row) => row?.modoRegistro === "red";

const formatter = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});

const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
const chileDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" });

export function formatRecruitNetworkDate(value) {
  if (!value) return "Sin registrar";
  if (typeof value === "string" && dateOnly.test(value) && Number.isFinite(Date.parse(value))) {
    const [year, month, day] = value.split("-");
    return `${day}-${month}-${year}`; // Calendar date from backend, not UTC midnight.
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? formatter.format(date) : "Sin registrar";
}

export function getRecruitNetworkUnits(row) {
  return Number.isSafeInteger(row.cantidadUnidades) && row.cantidadUnidades > 0
    ? row.cantidadUnidades
    : null;
}

export function recruitNetworkAvailability(row, now) {
  if (row.estadoDisponibilidad === "no_disponible") {
    return { key: "no_disponible", label: "No disponible", style: "closed" };
  }
  if (row.estadoDisponibilidad === "disponible") {
    const start = row.disponibleDesde ? Date.parse(row.disponibleDesde) : NaN;
    const future = Number.isFinite(start) && (dateOnly.test(row.disponibleDesde)
      ? row.disponibleDesde > chileDay.format(now)
      : start > now);
    if (future) {
      return { key: "futura", label: "Desde fecha futura · por confirmar", style: "warning" };
    }
    return { key: "disponible", label: "Declarada · por confirmar", style: "warning" };
  }
  return { key: "por_confirmar", label: "Sin estado · por confirmar", style: "warning" };
}

export function recruitNetworkTotals(rows, now) {
  const network = rows.filter(isRecruitNetworkRegistration);
  return {
    transportistas: network.length,
    unidadesDeclaradasDisponibles: network.reduce(
      (total, row) => total + (recruitNetworkAvailability(row, now).key === "disponible" ? (getRecruitNetworkUnits(row) ?? 0) : 0),
      0,
    ),
    // El contrato no expone unidades verificadas. Ni la disponibilidad ni la
    // marca documental del titular sustituyen una habilitación por unidad.
    unidadesHabilitadas: null,
  };
}

export function recruitNetworkZones(row) {
  return [...new Set([row.comuna, ...(Array.isArray(row.zonasCobertura) ? row.zonasCobertura : [])]
    .filter((value) => typeof value === "string" && value.trim())
    .map((value) => value.trim()))];
}

function zoneKey(value) {
  return value.trim().replace(/\s+/g, " ").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function recruitNetworkMinimumKg(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const kg = Number(raw);
  return Number.isSafeInteger(kg) && kg >= 1 ? kg : NaN;
}

export function recruitNetworkFilters(rows, filters, now) {
  const zone = zoneKey(filters.zone);
  const minKg = recruitNetworkMinimumKg(filters.minimumKg);
  if (Number.isNaN(minKg)) return [];
  return rows.filter((row) =>
    isRecruitNetworkRegistration(row) &&
    (!filters.vehicle || row.tipoVehiculo === filters.vehicle) &&
    (!filters.bodyType || row.carroceria === filters.bodyType) &&
    (minKg === null || (Number.isSafeInteger(row.capacidadKg) && row.capacidadKg >= minKg)) &&
    (!filters.availability || recruitNetworkAvailability(row, now).key === filters.availability) &&
    (!zone || recruitNetworkZones(row).some((item) => zoneKey(item) === zone)),
  );
}
