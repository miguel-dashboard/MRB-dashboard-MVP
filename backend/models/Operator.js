const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const schema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120 },
  role: { type: String, required: true, enum: ["administrador", "reclutador"] },
  passwordHash: { type: String, required: true, select: false },
});

schema.statics.provision = async function (username, role, password) {
  if (typeof password !== "string" || password.length < 12 || bcrypt.truncates(password)) {
    throw new Error("La contraseña requiere al menos 12 caracteres y como máximo 72 bytes.");
  }
  await this.init();
  return this.create({ username, role, passwordHash: await bcrypt.hash(password, 12) });
};
module.exports = mongoose.model("Operator", schema);
