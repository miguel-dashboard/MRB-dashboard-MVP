// Read the password from a private pipe, never from argv or an interactive terminal.
require("dotenv").config({ quiet: true });
const mongoose = require("mongoose");
const Operator = require("../models/Operator");

async function main() {
  const [username, role] = process.argv.slice(2);
  if (!username || !["administrador", "reclutador"].includes(role) || process.stdin.isTTY) {
    throw new Error("Uso: provision-operator.js USUARIO ROL con contraseña por stdin privado.");
  }
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk;
    if (Buffer.byteLength(input) > 74) throw new Error("Entrada demasiado larga");
  }
  await mongoose.connect(process.env.MONGODB_URI);
  await Operator.provision(username, role, input.replace(/\r?\n$/, ""));
}

main().catch(() => {
  console.error("No se pudo crear la cuenta. Revisa el usuario, rol, entrada y conexión.");
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
