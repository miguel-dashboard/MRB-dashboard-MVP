import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatRecruitNetworkDate,
  getRecruitNetworkUnits,
  isRecruitNetworkRegistration,
  recruitNetworkAvailability,
  recruitNetworkFilters,
  recruitNetworkTotals,
  recruitNetworkZones,
} from "./recruitNetworkData.js";

const now = Date.parse("2026-12-09T13:00:00Z");
const available = {
  modoRegistro: "red",
  tipoVehiculo: "camion",
  comuna: "Lampa",
  zonasCobertura: ["Lampa", "Colina", " Colina "],
  cantidadUnidades: 3,
  estadoDisponibilidad: "disponible",
  disponibleDesde: "2026-12-01T15:00:00Z",
  estadoDocumentacionRed: "no_verificada",
};
const future = { ...available, tipoVehiculo: "furgon", disponibleDesde: "2026-12-11T13:00:00Z" };
const unavailable = { ...available, estadoDisponibilidad: "no_disponible", estadoDocumentacionRed: "verificada" };
const unknown = { ...available, estadoDisponibilidad: undefined };
const historicCampaign = { ...available, modoRegistro: undefined, cantidadUnidades: 99 };

test("only explicit network mode stays out of the legacy campaign table", () => {
  assert.equal(isRecruitNetworkRegistration(available), true);
  assert.equal(isRecruitNetworkRegistration(historicCampaign), false);
  assert.equal(isRecruitNetworkRegistration({ modoRegistro: "campana" }), false);
});

test("reported availability remains unconfirmed without a validity or approval signal", () => {
  assert.equal(recruitNetworkAvailability(available, now).key, "disponible");
  assert.match(recruitNetworkAvailability(available, now).label, /por confirmar/);
  assert.equal(recruitNetworkAvailability(future, now).key, "futura");
  assert.equal(recruitNetworkAvailability(unavailable, now).key, "no_disponible");
  assert.equal(recruitNetworkAvailability(unknown, now).key, "por_confirmar");
});

test("totals only include registered network rows and currently reported units", () => {
  assert.deepEqual(recruitNetworkTotals([available, future, unavailable, unknown, historicCampaign], now), {
    transportistas: 4, unidadesDeclaradasDisponibles: 3, unidadesHabilitadas: null,
  });
});

test("even a verified documentation marker never verifies the number of units", () => {
  assert.equal(recruitNetworkTotals([{ ...available, estadoDocumentacionRed: "verificada" }], now).unidadesHabilitadas, null);
});

test("invalid and missing quantities are not interpreted as units", () => {
  for (const cantidadUnidades of [null, undefined, "3", 0, -1, 1.5]) {
    assert.equal(getRecruitNetworkUnits({ cantidadUnidades }), null);
  }
});

test("combined filters use normalized exact coverage or commune, exclude legacy and preserve global totals", () => {
  const rows = [available, future, unavailable, historicCampaign];
  assert.deepEqual(recruitNetworkZones(available), ["Lampa", "Colina"]);
  assert.deepEqual(recruitNetworkFilters(rows, { vehicle: "camion", availability: "disponible", zone: " COLINA " }, now), [available]);
  assert.deepEqual(recruitNetworkFilters(rows, { vehicle: "furgon", availability: "futura", zone: "Lampa" }, now), [future]);
  assert.equal(recruitNetworkTotals(rows, now).transportistas, 3);
});

test("dates missing or illegible do not become actual declarations", () => {
  assert.equal(formatRecruitNetworkDate("not-a-date"), "Sin registrar");
  assert.equal(formatRecruitNetworkDate(null), "Sin registrar");
});

test("calendar availability starts on the Chilean day, not at UTC midnight", () => {
  const row = { ...available, disponibleDesde: "2026-12-09" };
  assert.equal(recruitNetworkAvailability(row, Date.parse("2026-12-09T02:59:00Z")).key, "futura");
  assert.equal(recruitNetworkAvailability(row, Date.parse("2026-12-09T03:01:00Z")).key, "disponible");
  assert.equal(formatRecruitNetworkDate(row.disponibleDesde), "09-12-2026");
});

test("compatibility filters combine body, minimum per unit, and exclude unreported capacity", () => {
  const exact = { ...available, capacidadKg: 1700, carroceria: "cerrada", cantidadUnidades: 7 };
  const below = { ...exact, capacidadKg: 1699 };
  const above = { ...exact, capacidadKg: 1900 };
  const unknown = { ...exact, capacidadKg: null };
  const textCapacity = { ...exact, capacidadKg: "1700" };
  const otherBody = { ...exact, carroceria: "abierta" };
  const rows = [exact, below, above, unknown, textCapacity, otherBody];
  const filters = { vehicle: "camion", availability: "disponible", zone: "Lampa", bodyType: "cerrada", minimumKg: "1700" };
  assert.deepEqual(recruitNetworkFilters(rows, filters, now), [exact, above]);
  assert.deepEqual(recruitNetworkFilters(rows, { ...filters, minimumKg: "" }, now), [exact, below, above, unknown, textCapacity]);
  assert.deepEqual(recruitNetworkFilters(rows, { ...filters, bodyType: "abierta" }, now), [otherBody]);
  assert.equal(recruitNetworkTotals(rows, now).transportistas, 6);
});

test("invalid minimum inputs never broaden results", () => {
  const filters = { vehicle: "", availability: "", zone: "", bodyType: "" };
  for (const minimumKg of ["0", "-1", "1700.5", "no informada", "Infinity", "9007199254740992"]) {
    assert.deepEqual(recruitNetworkFilters([available], { ...filters, minimumKg }, now), [], minimumKg);
  }
});
