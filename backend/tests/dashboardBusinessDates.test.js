const assert = require("node:assert/strict");
const { test } = require("node:test");

const Delivery = require("../models/Delivery");
const Driver = require("../models/Driver");
const Vehicle = require("../models/Vehicle");
const OperationDay = require("../models/OperationDay");
const Incident = require("../models/Incident");
const RecruitApplicant = require("../models/RecruitApplicant");
const StarkenHubRecord = require("../models/StarkenHubRecord");
const { getDashboardSummary } = require("../controllers/dashboardController");
const { getRecords } = require("../controllers/starkenHubController");
const { chileDayKey, storedDayKey, utcMonthBounds } = require("../utils/businessDates");

test("Chile: hoy operacional no depende de la zona horaria del servidor", () => {
  assert.equal(chileDayKey("2026-11-01T02:30:00.000Z"), "2026-10-31");
  assert.equal(chileDayKey("2026-11-01T04:00:00.000Z"), "2026-11-01");
  assert.equal(storedDayKey("2026-11-01T00:00:00.000Z"), "2026-11-01");
  assert.equal(storedDayKey("invalid"), "");
});

test("mes almacenado como YYYY-MM-DD inicia y termina a medianoche UTC", () => {
  const { start, end } = utcMonthBounds(2026, 11);
  assert.equal(start.toISOString(), "2026-11-01T00:00:00.000Z");
  assert.equal(end.toISOString(), "2026-12-01T00:00:00.000Z");
  assert.throws(() => utcMonthBounds(2026, 13), /inválido/);
});

test("Dashboard CEO reconoce jornada hoy y consulta solo Starken del mes Chile", async (t) => {
  const today = chileDayKey(new Date());
  const yesterday = new Date(Date.parse(today + "T00:00:00.000Z") - 86_400_000)
    .toISOString().slice(0, 10);
  const operations = [
    {
      fecha: new Date(today + "T00:00:00.000Z"), operacion: "Chilexpress",
      paquetesAsignados: 10, paquetesEntregados: 8, estado: "Cerrada",
    },
    {
      fecha: new Date(yesterday + "T00:00:00.000Z"), operacion: "Chilexpress",
      paquetesAsignados: 10, paquetesEntregados: 7, estado: "Cerrada",
    },
  ];
  const deliveries = [
    { fecha: new Date(today + "T00:00:00.000Z"), estado: "Entregada" },
    { fecha: new Date(yesterday + "T00:00:00.000Z"), estado: "Entregada" },
  ];
  let actualStarkenFilter;
  t.mock.method(Delivery, "find", () => ({ lean: async () => deliveries }));
  t.mock.method(Driver, "find", () => ({ lean: async () => [] }));
  t.mock.method(Vehicle, "find", () => ({ lean: async () => [] }));
  const emptySorted = () => ({ sort: () => ({ lean: async () => [] }) });
  t.mock.method(OperationDay, "find", () => ({
    sort: () => ({ lean: async () => operations }),
  }));
  t.mock.method(Incident, "find", emptySorted);
  t.mock.method(RecruitApplicant, "find", emptySorted);
  t.mock.method(StarkenHubRecord, "find", (filter) => {
    actualStarkenFilter = filter;
    return { sort: () => ({ lean: async () => [] }) };
  });

  const response = { code: 200 };
  const res = {
    status(code) { response.code = code; return this; },
    json(data) { response.body = data; return this; },
  };
  await getDashboardSummary({}, res);

  assert.equal(response.code, 200);
  assert.equal(response.body.operation.todayJornadas, 1);
  assert.equal(response.body.operation.totalJornadas, 2);
  assert.equal(response.body.legacyDeliveries.today, 1);
  const [year, month] = today.split("-").map(Number);
  const { start, end } = utcMonthBounds(year, month);
  assert.equal(actualStarkenFilter.fecha.$gte.toISOString(), start.toISOString());
  assert.equal(actualStarkenFilter.fecha.$lt.toISOString(), end.toISOString());
  assert.equal(response.body.starkenLasCondes.month, today.slice(0, 7));
});

test("Starken mensual aplica el mismo rango que el Dashboard CEO", async (t) => {
  let actualFilter;
  t.mock.method(StarkenHubRecord, "find", (filter) => {
    actualFilter = filter;
    return { sort: async () => [] };
  });
  const res = { json() {} };
  await getRecords({ query: { month: "2026-11" } }, res);
  assert.equal(actualFilter.fecha.$gte.toISOString(), "2026-11-01T00:00:00.000Z");
  assert.equal(actualFilter.fecha.$lt.toISOString(), "2026-12-01T00:00:00.000Z");
});


test("Starken no devuelve el historial completo por mes inválido", async (t) => {
  t.mock.method(StarkenHubRecord, "find", () => {
    throw new Error("No debe consultar MongoDB");
  });
  let status, payload;
  await getRecords({ query: { month: "2026-13" } }, {
    status(code) { status = code; return this; },
    json(body) { payload = body; return this; },
  });
  assert.equal(status, 400);
  assert.match(payload.message, /Mes inválido/);
});
