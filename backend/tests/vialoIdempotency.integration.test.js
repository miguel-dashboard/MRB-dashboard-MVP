// QA only: use a private disposable MongoDB and a unique database name.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID, randomBytes } = require("node:crypto");
const mongoose = require("mongoose");
const app = require("../server");
const RecruitApplicant = require("../models/RecruitApplicant");

const uri = process.env.VIALO_TEST_MONGODB_URI;
test("VIALO: reintento, concurrencia, campañas, rotación y cliente sin clave", { skip: !uri }, async (t) => {
  const url = new URL(uri);
  assert.equal(url.protocol, "mongodb:");
  assert.equal(url.hostname, "127.0.0.1");
  assert.ok(url.port && url.port !== "27017");
  assert.match(url.pathname, /^\/vialo_idempotency_qa_[a-z0-9]+$/);
  assert.equal(url.username + url.password + url.search, "");
  const original = process.env.VIALO_IDEMPOTENCY_SECRET;
  const originalPrevious = process.env.VIALO_IDEMPOTENCY_PREVIOUS_SECRET;
  const localSecret = randomBytes(32).toString("hex");
  process.env.VIALO_IDEMPOTENCY_SECRET = localSecret;
  delete process.env.VIALO_IDEMPOTENCY_PREVIOUS_SECRET;
  const restore = (name, value) => value === undefined ? delete process.env[name] : process.env[name] = value;
  t.after(async () => {
    restore("VIALO_IDEMPOTENCY_SECRET", original);
    restore("VIALO_IDEMPOTENCY_PREVIOUS_SECRET", originalPrevious);
    await mongoose.disconnect();
  });
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 });
  await RecruitApplicant.init();
  assert.equal(await RecruitApplicant.countDocuments(), 0, "se exige una base QA vacía");

  const server = await new Promise((resolve, reject) => {
    const pending = app.listen(0, "127.0.0.1", () => resolve(pending));
    pending.on("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const endpoint = "http://127.0.0.1:" + server.address().port + "/api/recruit/applicants";
  const base = {
    nombre: "Conductor ficticio QA", telefono: "+56910101010", comuna: "Comuna QA",
    tipoVehiculo: "Furgones", operacion: "Chilexpress", disponibilidad: "inmediata",
    observacion: "VIALO | Centro: ENEA | Consentimiento de contacto para evaluación: sí",
    campaignName: "qa_chilexpress", fuente: "otro", utmSource: "qa", utmMedium: "qa", utmCampaign: "qa_chilexpress",
  };
  const submit = async (data, key) => {
    const headers = { "Content-Type": "application/json" };
    if (key !== undefined) headers["Idempotency-Key"] = key;
    const response = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(data) });
    return { status: response.status, data: await response.json() };
  };
  const key = randomUUID();
  let firstId;
  await t.test("8 envíos simultáneos del mismo intento: uno 201, siete 200 y una sola fila", async () => {
    const batch = await Promise.all(Array.from({ length: 8 }, () => submit(base, key)));
    assert.deepEqual(batch.map(r => r.status).sort(), [200,200,200,200,200,200,200,201]);
    firstId = batch[0].data.applicant._id;
    assert.match(firstId, /^[0-9a-f]{24}$/);
    for (const response of batch) assert.deepEqual(response.data.applicant, { _id: firstId });
    assert.equal(await RecruitApplicant.countDocuments(), 1);
    const persisted = await RecruitApplicant.findById(firstId).lean();
    assert.equal(persisted.utmCampaign, "qa_chilexpress");
    assert.match(persisted.observacion, /Consentimiento/);
    assert.equal(persisted.vialoSubmissionTag, undefined);
    const raw = await RecruitApplicant.collection.findOne({ _id: new mongoose.Types.ObjectId(firstId) });
    assert.ok(raw.vialoSubmissionTag);
    assert.ok(!JSON.stringify(raw).includes(key), "no persiste el UUID crudo");
  });
  await t.test("reintento exacto devuelve mismo ID sin otra fila; dato distinto con la clave da 409", async () => {
    const again = await submit(base, key);
    assert.equal(again.status, 200);
    assert.deepEqual(again.data.applicant, { _id: firstId });
    const altered = await submit({ ...base, comuna: "Otra comuna QA" }, key);
    assert.equal(altered.status, 409);
    assert.equal(altered.data.applicant, undefined);
    assert.equal(await RecruitApplicant.countDocuments(), 1);
  });
  await t.test("la misma persona y dos intentos distintos a campañas válidas no se bloquean", async () => {
    const [starken, otherHub] = await Promise.all([
      submit({ ...base, operacion: "Starken - Hub Pudahuel", campaignName: "qa_starken" }, randomUUID()),
      submit({ ...base, observacion: "VIALO | Centro: San Bernardo | Consentimiento de contacto para evaluación: sí", campaignName: "qa_otro_hub" }, randomUUID()),
    ]);
    assert.equal(starken.status, 201);
    assert.equal(otherHub.status, 201);
    assert.equal(new Set([firstId, starken.data.applicant._id, otherHub.data.applicant._id]).size, 3);
    assert.equal(await RecruitApplicant.countDocuments(), 3);
  });
  await t.test("cliente histórico sin header, clave inválida y validaciones actuales", async () => {
    const legacy = await submit({ ...base, nombre: "QA cliente anterior" });
    assert.equal(legacy.status, 201);
    assert.equal(legacy.data.applicant.nombre, "QA cliente anterior");
    assert.equal((await submit(base, "no-valida")).status, 400);
    assert.equal((await submit({ ...base, nombre: "" }, randomUUID())).status, 400);
    assert.equal((await submit({ ...base, telefono: "000000000" }, randomUUID())).status, 400);
    assert.equal(await RecruitApplicant.countDocuments(), 4);
  });
  await t.test("ignorar UTM inválida conserva el mismo intento con etiquetas válidas", async () => {
    const again = await submit({ ...base, utmContent: ["no es texto"] }, key);
    assert.equal(again.status, 200);
    assert.deepEqual(again.data.applicant, { _id: firstId });
    const persisted = await RecruitApplicant.findById(firstId).lean();
    assert.equal(persisted.utmCampaign, "qa_chilexpress");
    assert.equal(persisted.utmContent, "");
    assert.equal(await RecruitApplicant.countDocuments(), 4);
  });
  await t.test("rotación conserva coincidencias con secreto anterior; sin configuración falla cerrado", async () => {
    process.env.VIALO_IDEMPOTENCY_PREVIOUS_SECRET = localSecret;
    process.env.VIALO_IDEMPOTENCY_SECRET = randomBytes(32).toString("hex");
    const again = await submit(base, key);
    assert.equal(again.status, 200);
    assert.deepEqual(again.data.applicant, { _id: firstId });
    delete process.env.VIALO_IDEMPOTENCY_SECRET;
    assert.equal((await submit(base, randomUUID())).status, 503);
    assert.equal(await RecruitApplicant.countDocuments(), 4);
  });
});
