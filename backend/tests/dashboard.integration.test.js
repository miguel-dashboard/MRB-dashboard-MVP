const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const app = require("../server");
const OperationDay = require("../models/OperationDay");
const Incident = require("../models/Incident");
const StarkenHubRecord = require("../models/StarkenHubRecord");
const { chileDayKey } = require("../utils/businessDates");

const uri = process.env.DASHBOARD_TEST_MONGODB_URI;

test("Dashboard CEO: filtros HTTP y KPIs con MongoDB temporal", {
  skip: !uri && "Configurar DASHBOARD_TEST_MONGODB_URI para ejecutar",
  timeout: 60000,
}, async (t) => {
  const parsed = new URL(uri);
  assert.equal(parsed.protocol, "mongodb:");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname));
  const dbName = "dashboard_test_" + randomUUID().replaceAll("-", "");
  const oldEnv = process.env.NODE_ENV;
  const oldToken = process.env.INTERNAL_API_TOKEN;
  const token = randomUUID();
  process.env.NODE_ENV = "production";
  process.env.INTERNAL_API_TOKEN = token;
  let server;
  t.after(async () => {
    try {
      if (server) await new Promise((resolve) => server.close(resolve));
      if (mongoose.connection.readyState === 1) {
        assert.equal(mongoose.connection.name, dbName);
        await mongoose.connection.dropDatabase();
      }
    } finally {
      await mongoose.disconnect();
      if (oldEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = oldEnv;
      if (oldToken === undefined) delete process.env.INTERNAL_API_TOKEN;
      else process.env.INTERNAL_API_TOKEN = oldToken;
    }
  });
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));

  async function getSummary(query, auth = true) {
    const url = `http://127.0.0.1:${server.address().port}/api/dashboard/summary${query}`;
    const response = await fetch(url, {
      headers: auth ? { Authorization: `Bearer ${token}` } : {},
    });
    return { status: response.status, body: await response.json() };
  }
  await t.test("protege el endpoint", async () => {
    assert.equal((await getSummary("", false)).status, 401);
  });
  const today = chileDayKey();
  const monthStart = today.slice(0, 7) + "-01";
  const [year, month] = monthStart.split("-").map(Number);
  const nextMonth = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  await OperationDay.create([
    { fecha: new Date(monthStart), operacion: "Chilexpress", vehiculo: "TST01", paquetesAsignados: 10, paquetesEntregados: 8 },
    { fecha: new Date(today), operacion: "Chilexpress", vehiculo: "TST02", paquetesAsignados: 10, paquetesEntregados: 10 },
    { fecha: new Date(nextMonth), operacion: "Brightcell", vehiculo: "TST03", paquetesAsignados: 50, paquetesEntregados: 2 },
  ]);
  await Incident.create([
    { fecha: new Date(monthStart), operacion: "Chilexpress", tipo: "Carga tardía", descripcion: "Ejemplo", estado: "Resuelta", severidad: "Crítica" },
    { fecha: new Date(today), operacion: "Chilexpress", tipo: "Bodega", descripcion: "Ejemplo", estado: "Abierta", severidad: "Crítica", origen: "Bodega" },
    { fecha: new Date(nextMonth), operacion: "Brightcell", tipo: "Cliente", descripcion: "Ejemplo", estado: "Abierta", severidad: "Crítica" },
  ]);
  await StarkenHubRecord.create([
    { fecha: new Date(monthStart), movil: "TST01", tipoMovimiento: "rendicion", entregadas: 6 },
    { fecha: new Date(nextMonth), movil: "TST02", tipoMovimiento: "rendicion", entregadas: 90 },
  ]);
  await t.test("mes incluye primer y último día; excluye mes siguiente", async () => {
    const response = await getSummary(`?from=${monthStart}&to=${today}`);
    assert.equal(response.status, 200);
    assert.equal(response.body.operation.totalJornadas, 2);
    assert.equal(response.body.operation.paquetesAsignados, 20);
    assert.equal(response.body.operation.paquetesEntregados, 18);
    assert.equal(response.body.operation.cumplimiento, 90);
    assert.equal(response.body.incidents.total, 2);
    assert.equal(response.body.incidents.critical, 1);
    assert.equal(response.body.incidents.attention.length, 1);
    assert.equal(response.body.starkenLasCondes.delivered, 6);
  });
  await t.test("filtro hoy aísla sus jornadas e incidencias", async () => {
    const response = await getSummary(`?from=${today}&to=${today}`);
    assert.equal(response.status, 200);
    assert.equal(response.body.operation.totalJornadas, 1);
    assert.equal(response.body.operation.paquetesEntregados, 10);
    assert.equal(response.body.incidents.total, 1);
    assert.equal(response.body.incidents.critical, 1);
  });
  await t.test("rango inválido responde 400", async () => {
    assert.equal((await getSummary("?from=2026-02-30&to=2026-03-01")).status, 400);
  });
});
