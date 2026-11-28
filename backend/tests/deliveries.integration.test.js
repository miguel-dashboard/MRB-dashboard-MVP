const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const app = require("../server");
const Delivery = require("../models/Delivery");

const uri = process.env.DELIVERY_TEST_MONGODB_URI;

test("Entregas: API HTTP y CRUD con MongoDB temporal", {
  skip: !uri && "Configurar DELIVERY_TEST_MONGODB_URI",
  timeout: 60000,
}, async (t) => {
  const parsed = new URL(uri);
  assert.equal(parsed.protocol, "mongodb:");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname));
  const dbName = "deliveries_test_" + randomUUID().replaceAll("-", "");
  const previousEnv = process.env.NODE_ENV, previousToken = process.env.INTERNAL_API_TOKEN;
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
      if (previousEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousEnv;
      if (previousToken === undefined) delete process.env.INTERNAL_API_TOKEN;
      else process.env.INTERNAL_API_TOKEN = previousToken;
    }
  });
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/deliveries`;
  async function request(method, suffix="", payload, authorized=true) {
    const response = await fetch(url+suffix, {
      method, headers: {"Content-Type":"application/json", ...(authorized?{Authorization:`Bearer ${token}`}:{})},
      ...(payload===undefined?{}:{body:JSON.stringify(payload)}),
    });
    return {status: response.status, body: await response.json()};
  }
  const sample = {
    cliente: "Brightcell", comuna:"Las Condes", direccion:"Prueba 123",
    fecha:"2026-11-28", estado:"Pendiente", prioridad:"Media",
  };
  await t.test("es privado para usuarios no autorizados", async () => {
    assert.equal((await request("GET","",undefined,false)).status,401);
    assert.equal((await request("DELETE","/000000000000000000000001",undefined,false)).status,401);
  });
  await t.test("crear, actualizar y eliminar una entrega de prueba", async () => {
    const created = await request("POST","",sample);
    assert.equal(created.status,201);
    assert.equal(created.body.delivery.estado,"Pendiente");
    const id = created.body.delivery._id;
    assert.equal((await Delivery.findById(id).lean()).cliente,"Brightcell");
    const updated = await request("PUT","/"+id,{...sample,estado:"Entregada",prioridad:"Alta"});
    assert.equal(updated.status,200);
    assert.equal(updated.body.delivery.estado,"Entregada");
    assert.equal((await request("GET")).body.length,1);
    const deleted = await request("DELETE","/"+id);
    assert.equal(deleted.status,200);
    assert.equal(await Delivery.countDocuments(),0);
  });
  await t.test("rechaza datos incompletos", async () => {
    assert.equal((await request("POST","",{cliente:"Brightcell"})).status,400);
  });
});
