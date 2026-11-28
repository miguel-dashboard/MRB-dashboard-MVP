const assert = require("node:assert/strict");
const { test } = require("node:test");
const { dashboardPeriod, validDay } = require("../utils/dashboardPeriod");
const Delivery = require("../models/Delivery");
const Driver = require("../models/Driver");
const Vehicle = require("../models/Vehicle");
const OperationDay = require("../models/OperationDay");
const Incident = require("../models/Incident");
const RecruitApplicant = require("../models/RecruitApplicant");
const StarkenHubRecord = require("../models/StarkenHubRecord");
const { getDashboardSummary } = require("../controllers/dashboardController");

test("período rechaza fechas inválidas, invertidas y superiores a 366 días", () => {
  for (const value of ["2026-02-30", "2026-2-01", "2026-13-01", "n/a"]) {
    assert.equal(validDay(value), false);
  }
  for (const query of [
    { from: "2026-11-01" },
    { to: "2026-11-30" },
    { from: "2026-11-29", to: "2026-11-28" },
    { from: "2024-01-01", to: "2026-11-28" },
  ]) assert.throws(() => dashboardPeriod(query), RangeError);
  assert.equal(dashboardPeriod({}).period.mode, "historical");
});

test("período incluye día de término y excluye siguiente día a medianoche UTC", () => {
  const { filter, period } = dashboardPeriod({ from: "2026-11-01", to: "2026-11-28" });
  assert.equal(filter.fecha.$gte.toISOString(), "2026-11-01T00:00:00.000Z");
  assert.equal(filter.fecha.$lt.toISOString(), "2026-11-29T00:00:00.000Z");
  assert.deepEqual(period, { mode: "range", from: "2026-11-01", to: "2026-11-28" });
});

test("Dashboard CEO filtra jornadas e incidencias y prioriza críticas abiertas", async (t) => {
  const selected = { from: "2026-11-01", to: "2026-11-28" };
  let operationFilter;
  let incidentFilter;
  const empty = () => ({ lean: async () => [] });
  const emptySorted = () => ({ sort: () => ({ lean: async () => [] }) });
  t.mock.method(Delivery, "find", empty);
  t.mock.method(Driver, "find", empty);
  t.mock.method(Vehicle, "find", empty);
  t.mock.method(OperationDay, "find", (filter) => {
    operationFilter = filter;
    return { sort: () => ({ lean: async () => [
      { operacion: "Chilexpress", paquetesAsignados: 10, paquetesEntregados: 9, fecha: new Date("2026-11-12") },
    ] }) };
  });
  t.mock.method(Incident, "find", (filter) => {
    incidentFilter = filter;
    return { sort: () => ({ lean: async () => [
      { _id: "closed", estado: "Resuelta", severidad: "Crítica", origen: "Bodega", tipo: "Falta carga" },
      { _id: "medium", estado: "Abierta", severidad: "Media", origen: "No determinado", causaRaiz: "", tipo: "Cliente", fecha: new Date("2026-11-14") },
      { _id: "critical", estado: "En análisis", severidad: "Crítica", origen: "Bodega", causaRaiz: "", tipo: "Carga tardía", fecha: new Date("2026-11-10") },
    ] }) };
  });
  t.mock.method(RecruitApplicant, "find", emptySorted);
  t.mock.method(StarkenHubRecord, "find", emptySorted);
  let result, code=200;
  const res = { status(n) { code=n; return this; }, json(v) { result=v; return this; } };
  await getDashboardSummary({query:selected},res);
  assert.equal(code,200);
  assert.equal(result.period.from, selected.from);
  assert.equal(result.operation.totalJornadas,1);
  assert.equal(result.operation.cumplimiento,90);
  assert.equal(result.incidents.critical,1);
  assert.equal(result.incidents.open,2);
  assert.equal(result.incidents.withoutRootCause,2);
  assert.equal(result.incidents.withoutOrigin,1);
  assert.deepEqual(result.incidents.attention.map(x=>x._id),["critical","medium"]);
  assert.equal(operationFilter.fecha.$lt.toISOString(),"2026-11-29T00:00:00.000Z");
  assert.equal(incidentFilter.fecha.$gte.toISOString(),"2026-11-01T00:00:00.000Z");
});

test("Dashboard CEO responde 400 por rango inválido sin tocar MongoDB", async () => {
  let status, body;
  const res={status(x){status=x;return this;},json(x){body=x;return this;}};
  await getDashboardSummary({query:{from:"2026-02-30",to:"2026-03-01"}},res);
  assert.equal(status,400);
  assert.match(body.message,/fechas válidas/);
});
