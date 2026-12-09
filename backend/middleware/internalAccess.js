const { createHash, randomUUID, timingSafeEqual } = require("node:crypto");
const { rateLimit } = require("express-rate-limit");
const session = require("express-session");
const { MongoStore } = require("connect-mongo");
const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Operator = require("../models/Operator");

const router = express.Router({ caseSensitive: true });
const cookieName = "mrb.sid";
function unauthorized(res) {
  if (res.req.path === "/panel" && res.req.accepts("html")) return res.redirect(303, "/login");
  return res.status(401).json({ message: "Acceso interno no autorizado" });
}
const unavailable = (res) => res.status(503).json({ message: "Sesión no disponible" });
const forbidden = (res) => res.status(403).json({ message: "Permiso insuficiente" });
const operations = /^\/api\/(deliveries|drivers|vehicles|dashboard|operation-days|incidents|starken-las-condes|smart-dispatch)(\/|$)/;
const digest = value => createHash("sha256").update(value).digest();
let sessions;
let dummyHashPromise;

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  // Explicit service-to-service compatibility for operations only.
  const serviceToken = process.env.INTERNAL_API_TOKEN;
  if (operations.test(req.path) && serviceToken && !req.get("Origin") && !req.get("Cookie") &&
      timingSafeEqual(digest(req.get("Authorization") || ""), digest("Bearer " + serviceToken))) {
    return next("router");
  }
  if (req.path !== "/api/session/login" && !req.headers.cookie) return unauthorized(res);

  const origin = process.env.PANEL_ORIGIN;
  const secret = process.env.SESSION_SECRET || "";
  const local = ["development", "test"].includes(process.env.NODE_ENV) &&
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || "");
  if (Buffer.byteLength(secret) < 32 || !(local || /^https:\/\/[^/?#@]+$/.test(origin || "")) ||
      mongoose.connection.readyState !== 1) return unavailable(res);
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.get("Origin") !== origin) return forbidden(res);
  if (!sessions) {
    const seconds = Number(process.env.SESSION_TTL_SECONDS ?? 28800);
    if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 86400) return unavailable(res);
    sessions = session({
      name: cookieName, secret, resave: false, saveUninitialized: false,
      store: MongoStore.create({ client: mongoose.connection.getClient(), dbName: mongoose.connection.name }),
      cookie: { httpOnly: true, sameSite: "strict", secure: !local, maxAge: seconds * 1000 },
    });
  }
  return sessions(req, res, next);
});

router.post("/api/session/login", rateLimit({ windowMs: 15 * 60000, limit: 10, skipSuccessfulRequests: true,
  standardHeaders: "draft-7", legacyHeaders: false, message: { message: "Demasiados intentos" } }),
  express.json({ limit: "2kb" }), async (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== "string" || username.length > 120 || typeof password !== "string" ||
        bcrypt.truncates(password)) return unauthorized(res);
    const operator = await Operator.findOne({ username: username.trim().toLowerCase() }).select("+passwordHash");
    dummyHashPromise ||= bcrypt.hash(randomUUID(), 12);
    const dummyHash = await dummyHashPromise;
    const matches = await bcrypt.compare(password, operator?.passwordHash || dummyHash);
    if (!matches || !operator) return unauthorized(res);
    await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
    req.session.operatorId = operator.id;
    req.session.expiresAt = Date.now() + req.session.cookie.originalMaxAge;
    await new Promise((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()));
    return res.json({ role: operator.role, expiresAt: req.session.expiresAt });
  });

router.use(async (req, res, next) => {
  if (!req.session.operatorId || !(req.session.expiresAt > Date.now())) return unauthorized(res);
  const operator = await Operator.findById(req.session.operatorId).select("role").lean();
  if (!operator) return unauthorized(res);
  req.operatorRole = operator.role;
  next();
});
router.get("/api/session", (req, res) => res.json({ role: req.operatorRole, expiresAt: req.session.expiresAt }));
router.post("/api/session/logout", (req, res, next) => {
  req.session.destroy(err => {
    if (err) return next(err);
    res.clearCookie(cookieName, { path: "/", httpOnly: true, sameSite: "strict" }).sendStatus(204);
  });
});
router.use((req, res, next) => {
  if (req.operatorRole === "administrador" || (req.operatorRole === "reclutador" &&
      (req.path === "/panel" || /^\/api\/recruit\/applicants(\/|$)/.test(req.path)))) return next();
  return forbidden(res);
});
module.exports = router;
