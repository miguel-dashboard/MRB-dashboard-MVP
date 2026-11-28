const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const app = require("../server");
const Driver = require("../models/Driver");
const Vehicle = require("../models/Vehicle");

const mongoUrl = process.env.FLEET_TEST_MONGODB_URI;

test("Flota: altas, edición y conservación de choferes/vehículos en Mongo aislado", {
  skip: !mongoUrl && "Configurar FLEET_TEST_MONGODB_URI para la base temporal",
  timeout: 60000,
}, async (t) => {
  const parsed = new URL(mongoUrl);
  assert.equal(parsed.protocol, "mongodb:");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname));
  const dbName = "fleet_test_" + randomUUID().replaceAll("-", "");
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

  await mongoose.connect(mongoUrl, { dbName, serverSelectionTimeoutMS: 5000 });
  await Promise.all([Driver.init(), Vehicle.init()]);
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function request(path, method="GET", payload, auth=true) {
    const response = await fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(auth ? {Authorization: "Bearer " + token} : {}),
      },
      ...(payload === undefined ? {} : {body: JSON.stringify(payload)}),
    });
    return { status: response.status, body: await response.json() };
  }

  await t.test("el API de flota permanece privado", async () => {
    assert.equal((await request("/drivers", "GET", undefined, false)).status, 401);
    assert.equal((await request("/vehicles", "GET", undefined, false)).status, 401);
  });

  await t.test("chofer se crea, modifica, desactiva y reactiva sin borrarlo", async () => {
    const driver = {
      nombre: "Conductor de prueba", rut: "TEST-001",
      telefono: "+56911111111", email: "prueba@example.com", tipoLicencia: "B",
    };
    const created = await request("/drivers", "POST", driver);
    assert.equal(created.status, 201);
    const id = created.body._id;
    assert.equal(created.body.activo, true);
    assert.equal((await request("/drivers", "POST", driver)).status, 400);
    const edited = await request("/drivers/" + id, "PUT", {...driver, nombre:"Conductor actualizado"});
    assert.equal(edited.status,200);
    assert.equal(edited.body.nombre,"Conductor actualizado");
    const disabled = await request("/drivers/" + id + "/status", "PATCH", { activo:false });
    assert.equal(disabled.status,200);
    assert.equal(disabled.body.activo,false);
    assert.equal((await request("/drivers")).body.length,1);
    const active = await request("/drivers/" + id + "/status", "PATCH", { activo:true });
    assert.equal(active.status,200);
    assert.equal((await Driver.findById(id).lean()).activo,true);
  });

  await t.test("vehículo se crea, edita y se conserva inactivo", async () => {
    const vehicle = { patente:"TEST01", tipo:"Camioneta", marca:"Demo", modelo:"Prueba", capacidad:"500 kg" };
    const created = await request("/vehicles","POST",vehicle);
    assert.equal(created.status,201);
    const id = created.body._id;
    assert.equal(created.body.patente,"TEST01");
    assert.equal((await request("/vehicles","POST",vehicle)).status,400);
    const edited = await request("/vehicles/"+id,"PUT",{...vehicle,patente:"test02"});
    assert.equal(edited.status,200);
    assert.equal(edited.body.patente,"TEST02");
    const inactive = await request("/vehicles/"+id+"/status","PATCH",{activo:false});
    assert.equal(inactive.status,200);
    assert.equal(inactive.body.activo,false);
    assert.equal((await request("/vehicles")).body.length,1);
    assert.equal((await Vehicle.findById(id).lean()).activo,false);
  });
});
