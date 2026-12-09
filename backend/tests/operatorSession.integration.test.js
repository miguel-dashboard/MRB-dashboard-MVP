const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomBytes, randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const Operator = require("../models/Operator");
const app = require("../server");

const uri = process.env.OPERATOR_TEST_MONGODB_URI;
test("Sesiones individuales y autorización de operadores", { skip: !uri }, async t => {
  assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:(?!27017\/)[0-9]+\/mrb_session_qa_[a-z0-9]+$/);
  await mongoose.connect(uri);
  t.after(() => mongoose.disconnect());
  assert.equal(await Operator.countDocuments(), 0);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port;
  Object.assign(process.env, { NODE_ENV: "test", PANEL_ORIGIN: origin, SESSION_TTL_SECONDS: "2" });
  delete process.env.SESSION_SECRET;
  const post = (path, body, cookie) => fetch(origin + path, {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json", Cookie: cookie || "" },
    body: JSON.stringify(body),
  });
  const get = (path, cookie) => fetch(origin + path, { headers: { Cookie: cookie } });
  const login = body => post("/api/session/login", body);
  const user = { username: randomUUID(), password: randomBytes(32).toString("hex") };
  assert.equal((await login(user)).status, 503);
  process.env.SESSION_SECRET = randomBytes(32).toString("hex");

  for (const role of ["administrador", "reclutador"]) {
    user.username = randomUUID();
    await Operator.provision(user.username, role, user.password);
    const response = await login(user);
    assert.equal(response.status, 200);
    const header = response.headers.get("set-cookie");
    assert.match(header, /HttpOnly/);
    assert.match(header, /SameSite=Strict/);
    const cookie = header.split(";")[0];
    assert.equal((await get("/api/session", cookie)).status, 200);
    assert.equal((await get("/api/recruit/applicants?modoRegistro=red", cookie)).status, 200);
    assert.equal((await get("/api/drivers", cookie)).status, role === "administrador" ? 200 : 403);
    assert.equal((await fetch(origin + "/api/session/logout", { method: "POST", headers: { Cookie: cookie } })).status, 403);
    assert.equal((await post("/api/session/logout", {}, cookie)).status, 204);
    assert.equal((await get("/api/session", cookie)).status, 401);
  }
  const expiring = await login(user);
  const expiredCookie = expiring.headers.get("set-cookie").split(";")[0];
  await new Promise(resolve => setTimeout(resolve, 2200));
  assert.equal((await get("/api/recruit/applicants", expiredCookie)).status, 401);
  const unknown = await login({ ...user, username: randomUUID() });
  const incorrect = await login({ ...user, password: randomUUID() });
  assert.equal(unknown.status, 401);
  assert.equal(incorrect.status, 401);
  assert.deepEqual(await unknown.json(), await incorrect.json());
  for (let i = 0; i < 8; i++) await login({});
  assert.equal((await login(user)).status, 429);
});
