require("dotenv").config();

const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const internalAccess = require("./middleware/internalAccess");

const deliveryRoutes = require("./models/routes/deliveryRoutes");
const driverRoutes = require("./models/routes/driverRoutes");
const vehicleRoutes = require("./models/routes/vehicleRoutes");
const dashboardRoutes = require("./models/routes/dashboardRoutes");
const recruitApplicantRoutes = require("./models/routes/recruitApplicantRoutes");
const operationDayRoutes = require("./models/routes/operationDayRoutes");
const incidentRoutes = require("./models/routes/incidentRoutes");
const starkenHubRoutes = require("./models/routes/starkenHubRoutes");
const smartDispatchRoutes = require("./models/routes/smartDispatchRoutes");

const app = express();
const PORT = process.env.PORT || 3001;

app.set("case sensitive routing", true);
if (process.env.PANEL_TRUSTED_PROXY) app.set("trust proxy", process.env.PANEL_TRUSTED_PROXY);
const path = require("node:path");
const panelDist = path.resolve(__dirname, "../frontend/dist");
app.get("/", (req, res) => res.json({ message: "API MR&B funcionando correctamente" }));
app.get("/login", (req, res) => res.sendFile(path.join(panelDist, "index.html")));
app.use("/assets", express.static(path.join(panelDist, "assets")));
const publicCors = cors({ methods: ["POST"], allowedHeaders: ["Content-Type", "Idempotency-Key"] });
const publicEndpoint = "/api/recruit/applicants";
app.options(publicEndpoint, (req, res, next) =>
  req.path === publicEndpoint && req.get("Access-Control-Request-Method") === "POST"
    ? publicCors(req, res, next) : next());
app.post(publicEndpoint, (req, res, next) => req.path === publicEndpoint ? next() : next("route"),
  publicCors, express.json({ limit: "16kb" }), require("./controllers/recruitApplicantController").createRecruitApplicant);
app.use(internalAccess);
app.get("/panel", (req, res) => res.sendFile(path.join(panelDist, "index.html")));
app.use(express.json());

app.use("/api/deliveries", deliveryRoutes);
app.use("/api/drivers", driverRoutes);
app.use("/api/vehicles", vehicleRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/recruit/applicants", recruitApplicantRoutes);
app.use("/api/operation-days", operationDayRoutes);
app.use("/api/incidents", incidentRoutes);
app.use("/api/starken-las-condes", starkenHubRoutes);
app.use("/api/smart-dispatch", smartDispatchRoutes);

if (require.main === module) {
mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("MongoDB conectado correctamente");

    app.listen(PORT, () => {
      console.log(`Servidor backend corriendo en http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Error al conectar con MongoDB:", error);
  });
}

module.exports = app;
