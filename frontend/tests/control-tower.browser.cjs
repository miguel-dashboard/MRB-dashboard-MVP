// E2E real en Chromium usando infraestructura efímera de GitHub Actions.
// Nunca se conecta al MongoDB operacional: el servidor usa una base QA local
// del runner (descartada después de cada ejecución).
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { randomBytes, randomUUID } = require("node:crypto");
const { spawnSync, spawn } = require("node:child_process");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "../..");
const output = path.join(root, "browser-qa-artifacts");
const QA_URI = "mongodb://127.0.0.1:27017/mrb_control_tower_browser_qa";
const servers = [];
const results = [];

function start(file, args, env) {
  const child = spawn(process.execPath, [file, ...args], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (data) => process.stdout.write(data));
  child.stderr.on("data", (data) => process.stderr.write(data));
  servers.push(child);
  return child;
}
async function ready(url, maxWaitMs = 60000) {
  const started = Date.now();
  while (Date.now() - started < maxWaitMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch { /* servidores en arranque */ }
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
  throw new Error("El servicio no respondió: " + url);
}
async function record(name, fn) {
  try {
    await fn();
    results.push({ name, status: "APROBADO" });
    console.log("✅ " + name);
  } catch (error) {
    results.push({ name, status: "FALLÓ", detail: error.message });
    console.error("❌ " + name + ": " + error.message);
    throw error;
  }
}
async function main() {
  if (process.env.CI !== "true") {
    throw new Error("Este test E2E solo se permite en runners de CI aislados");
  }
  fs.mkdirSync(output, { recursive: true });
  const username = randomUUID();
  const password = randomBytes(32).toString("hex");
  const provision = spawnSync(process.execPath, ["backend/scripts/provision-operator.js", username, "administrador"], {
    cwd: root, env: { ...process.env, MONGODB_URI: QA_URI }, input: password,
  });
  assert.equal(provision.status, 0, "No se pudo crear el operador QA");
  const backend = start(path.join(root, "backend/server.js"), [], {
    MONGODB_URI: QA_URI, NODE_ENV: "development", INTERNAL_API_TOKEN: "",
    PANEL_ORIGIN: "http://127.0.0.1:5173", SESSION_SECRET: randomBytes(32).toString("hex"), PORT: "3001",
  });
  const frontend = start(path.join(root, "frontend/node_modules/vite/bin/vite.js"),
    ["frontend", "--host", "127.0.0.1", "--port", "5173", "--strictPort"], {});
  let browser, page;
  try {
    await Promise.all([
      ready("http://127.0.0.1:3001/"),
      ready("http://127.0.0.1:5173/"),
    ]);
    assert.equal(backend.exitCode, null, "El backend terminó antes de probar");
    assert.equal(frontend.exitCode, null, "El frontend terminó antes de probar");

    browser = await chromium.launch({ headless: true });
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(15000);

    await record("El Dashboard CEO abre sin errores y muestra el backend conectado", async () => {
      await page.goto("http://127.0.0.1:5173/", { waitUntil: "networkidle" });
      await page.getByLabel("Usuario", { exact: true }).fill(username);
      await page.getByLabel("Contraseña").fill(password);
      await page.getByRole("button", { name: "Iniciar sesión" }).click();
      await page.getByText("Jornadas del período").waitFor();
      assert.equal((await page.locator(".sidebar-status").innerText()).includes("Online"), true);
      await page.screenshot({ path: path.join(output, "01-dashboard-vacio.png"), fullPage: true });
    });
    await record("Formulario de operación diaria registra una jornada de prueba", async () => {
      await page.getByRole("button", { name: "Operación diaria" }).click();
      await page.getByText("Registro diario por móvil").waitFor();
      await page.locator('input[name="operacion"]').fill("Chilexpress");
      await page.locator('input[name="fecha"]').fill("2026-11-28");
      await page.locator('input[name="vehiculo"]').fill("QA001");
      await page.locator('input[name="chofer"]').fill("Conductor Prueba");
      await page.locator('input[name="paquetesAsignados"]').fill("20");
      await page.locator('input[name="paquetesEntregados"]').fill("18");
      await page.getByRole("button", { name: "Registrar jornada" }).click();
      await page.getByText("Jornada registrada correctamente.").waitFor();
      await page.screenshot({ path: path.join(output, "02-jornada-registrada.png"), fullPage: true });
    });
    await record("Dashboard actualiza jornadas, paquetes y cumplimiento del período", async () => {
      await page.getByRole("button", { name: "Dashboard", exact: true }).click();
      await page.getByText("Jornadas del período").waitFor();
      await page.getByLabel("Período").selectOption("range");
      await page.getByLabel("Desde").fill("2026-11-28");
      await page.getByLabel("Hasta").fill("2026-11-28");
      const cards = page.locator(".stat-card");
      async function verify(title, value) {
        const card = cards.filter({ has: page.getByText(title, { exact: true }) });
        await card.locator("strong").filter({ hasText: value }).waitFor();
        assert.equal(await card.locator("strong").innerText(), value);
      }
      await verify("Jornadas del período", "1");
      await verify("Cumplimiento", "90%");
      await verify("Paquetes entregados", "18");
      await page.screenshot({ path: path.join(output, "03-dashboard-con-datos.png"), fullPage: true });
    });
    await record("Formulario Entregas crea y muestra una entrega ficticia", async () => {
      await page.getByRole("button", { name: "Entregas", exact: true }).click();
      await page.getByRole("heading", { name: "Registrar entrega" }).waitFor();
      await page.locator('input[name="cliente"]').fill("Brightcell");
      await page.locator('input[name="fecha"]').fill("2026-11-28");
      await page.locator('input[name="comuna"]').fill("Las Condes");
      await page.locator('input[name="direccion"]').fill("Calle QA 123");
      await page.getByRole("button", { name: "Crear entrega" }).click();
      await page.getByText("Entrega guardada correctamente.").waitFor();
      await page.getByText("Calle QA 123").waitFor();
      await page.screenshot({ path: path.join(output, "04-entregas.png"), fullPage: true });
    });
    await record("Formulario Choferes crea un registro, sin borrar historial", async () => {
      await page.getByRole("button", { name: "Choferes", exact: true }).click();
      await page.locator('input[name="nombre"]').fill("Chofer QA");
      await page.locator('input[name="rut"]').fill("QA-RUT-001");
      await page.locator('input[name="telefono"]').fill("+56911111111");
      await page.locator('input[name="email"]').fill("choferqa@example.com");
      await page.locator('input[name="tipoLicencia"]').fill("B");
      await page.getByRole("button", { name: "Registrar", exact: true }).click();
      await page.getByText("Registro de chofer guardado correctamente.").waitFor();
      await page.getByText("Chofer QA").waitFor();
      await page.screenshot({ path: path.join(output, "05-choferes.png"), fullPage: true });
    });
    await record("Formulario Vehículos crea y muestra una camioneta ficticia", async () => {
      await page.getByRole("button", { name: "Vehículos", exact: true }).click();
      await page.locator('input[name="patente"]').fill("QAXX01");
      await page.locator('input[name="tipo"]').fill("Camioneta");
      await page.locator('input[name="marca"]').fill("Marca QA");
      await page.locator('input[name="modelo"]').fill("Modelo QA");
      await page.locator('input[name="capacidad"]').fill("500 kg");
      await page.getByRole("button", { name: "Registrar", exact: true }).click();
      await page.getByText("Registro de vehículo guardado correctamente.").waitFor();
      await page.getByText("QAXX01").waitFor();
      await page.screenshot({ path: path.join(output, "06-vehiculos.png"), fullPage: true });
    });
  } catch (err) {
    if (page) await page.screenshot({
      path: path.join(output, "error-ultimo-paso.png"), fullPage: true,
    }).catch(() => {});
    throw err;
  } finally {
    fs.writeFileSync(path.join(output, "resultados.json"),
      JSON.stringify({ results, testDatabase: QA_URI, checkedAt: new Date().toISOString() }, null, 2));
    if (browser) await browser.close();
    for (const child of servers.reverse()) {
      if (!child.killed) child.kill("SIGTERM");
    }
  }
}
main().catch((error) => { console.error(error.stack || error); process.exitCode = 1; });
