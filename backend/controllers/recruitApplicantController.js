const mongoose = require("mongoose");
const { createHash, createHmac, timingSafeEqual } = require("node:crypto");
const normalizePhone = require("../utils/normalizePhone");
const { readCampaignUtm } = require("../services/recruitCampaignUtm");
const RecruitApplicant = require("../models/RecruitApplicant");
const {
  buildRecruitAutomation,
  buildStatusAutomation,
  isAutomatedAction,
} = require("../services/recruitAutomationService");

const {
  normalizarRed, camposInternosRed, readFilters, VIALO_RED_CONTROLLED,
} = require("../services/vialoRedRegistration");

const { applicantStatuses } = RecruitApplicant;

const buildApplicantFilters = (query) => {
  const filters = {};

  if (query.estado) {
    filters.estado = query.estado;
  }

  if (query.fuente) {
    filters.fuente = query.fuente;
  }

  if (query.prioridad) {
    filters.prioridad = query.prioridad;
  }

  if (query.search) {
    const searchRegex = new RegExp(query.search, "i");
    filters.$or = [
      { nombre: searchRegex },
      { apellido: searchRegex },
      { telefono: searchRegex },
      { whatsapp: searchRegex },
      { email: searchRegex },
      { comuna: searchRegex },
    ];
  }

  return filters;
};

const validateApplicantId = (id) => mongoose.Types.ObjectId.isValid(id);

// GET - obtener todos los postulantes Recruit
const getRecruitApplicants = async (req, res) => {
  try {
    const scope = readFilters(req.query);
    if (scope.message) return res.status(400).json({ message: scope.message });
    const filters = scope.red ? scope.filters : { ...buildApplicantFilters(req.query), modoRegistro: { $ne:"red" } };
    const applicants = await RecruitApplicant.find(filters).sort({ createdAt: -1 });

    res.json(applicants);
  } catch (error) {
    res.status(500).json({
      message: "Error al obtener postulantes Recruit",
      error: error.message,
    });
  }
};

// GET - obtener un postulante Recruit por ID
const getRecruitApplicantById = async (req, res) => {
  try {
    if (!validateApplicantId(req.params.id)) {
      return res.status(400).json({
        message: "ID de postulante inválido",
      });
    }

    const applicant = await RecruitApplicant.findById(req.params.id);

    if (!applicant) {
      return res.status(404).json({
        message: "Postulante no encontrado",
      });
    }

    res.json(applicant);
  } catch (error) {
    res.status(500).json({
      message: "Error al obtener el postulante",
      error: error.message,
    });
  }
};

// Solo VIALO envía una clave UUID v4 por intento. El _id único de MongoDB
// arbitra inserciones concurrentes sin índices adicionales ni limpiar datos.
const vialoKeyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validSecret = (secret) => typeof secret === "string" && Buffer.byteLength(secret) >= 32;
const vialoSubmissionId = (key) => new mongoose.Types.ObjectId(
  createHash("sha256").update("vialo-applicant-id:v1:").update(key).digest("hex").slice(0, 24)
);
const vialoSubmissionTag = (secret, key, applicantInput) => createHmac("sha256", secret)
  .update(JSON.stringify(["vialo-applicant-payload:v1", key, applicantInput]))
  .digest("hex");
const tagsMatch = (left, right) => typeof left === "string" && /^[0-9a-f]{64}$/.test(left)
  && timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));

async function persistIdempotent(key, secret, applicantInput, applicantData, res) {
  const id = vialoSubmissionId(key);
  const tag = vialoSubmissionTag(secret, key, applicantInput);
  // No devolver datos de postulación ni el comprobante a quien reintenta.
  const reply = (status) => res.status(status).json({
    message: status === 201 ? "Postulación recibida." : "Postulación ya recibida.",
    applicant: { _id: id },
  });
  try {
    await new RecruitApplicant({ ...applicantData, _id: id, vialoSubmissionTag: tag }).save();
    return reply(201);
  } catch (error) {
    if (error.code !== 11000 || !error.keyPattern?._id) throw error;
    const existing = await RecruitApplicant.findById(id).select("+vialoSubmissionTag").lean();
    if (!existing) throw error;
    const previous = process.env.VIALO_IDEMPOTENCY_PREVIOUS_SECRET;
    if (tagsMatch(existing.vialoSubmissionTag, tag) ||
        (validSecret(previous) && tagsMatch(existing.vialoSubmissionTag, vialoSubmissionTag(previous, key, applicantInput)))) {
      return reply(200);
    }
    return res.status(409).json({ message: "La clave de envío ya corresponde a otra versión de la postulación." });
  }
}

// POST - crear un postulante Recruit
const createRecruitApplicant = async (req, res) => {
  const suppliedKey = req.headers?.["idempotency-key"];
  try {
    if (suppliedKey !== undefined && (typeof suppliedKey !== "string" || !vialoKeyPattern.test(suppliedKey))) {
      return res.status(400).json({ message: "Clave de envío inválida." });
    }
    const key = suppliedKey?.toLowerCase();
    const secret = process.env.VIALO_IDEMPOTENCY_SECRET;
    if (key && !validSecret(secret)) {
      return res.status(503).json({ message: "No pudimos confirmar el registro. Reintenta el mismo envío." });
    }
    const telefono = normalizePhone(req.body?.telefono);

    if (!/^\+?\d{8,15}$/.test(telefono) || /^(\d)\1+$/.test(telefono.replace(/^\+/, ""))) {
      return res.status(400).json({
        message: "Ingresa un teléfono válido, por ejemplo +56912345678.",
      });
    }

    if (req.body?.modoRegistro === "red") {
      if (!key) return res.status(400).json({ message: "La inscripción en Red VIALO requiere una clave de envío." });
      const registration = normalizarRed(req.body, telefono);
      if (registration.message) return res.status(400).json({ message: registration.message });
      const input = registration.input;
      return await persistIdempotent(key, secret, input, {
        ...input,
        ...camposInternosRed(input, new Date()),
      }, res);
    }

    const automation = buildRecruitAutomation(req.body?.operacion);

    // Solo datos de postulación usados por la landing y el formulario del dashboard.
    // Los campos de gestión enviados por el cliente se ignoran y se inicializan con reglas internas.
    const applicantInput = {
      nombre: req.body.nombre,
      apellido: req.body.apellido,
      telefono,
      whatsapp: normalizePhone(req.body.whatsapp),
      comuna: req.body.comuna,
      region: req.body.region,
      tipoPostulante: req.body.tipoPostulante,
      tipoVehiculo: req.body.tipoVehiculo,
      patente: req.body.patente,
      capacidadCarga: req.body.capacidadCarga,
      anosExperiencia: req.body.anosExperiencia,
      operacion: req.body.operacion,
      campaignName: req.body.campaignName,
      ...readCampaignUtm(req.body),
      disponibilidad: req.body.disponibilidad,
      experiencia: req.body.experiencia,
      observacion: req.body.observacion,
      // Comentario del postulante en PublicRecruitForm; no son notas internas.
      notas: req.body.notas,
      fuente: req.body.fuente,
    };
    const applicantData = {
      ...applicantInput,
      asignadoA: automation.asignadoA,
      prioridad: automation.prioridad,
      proximaAccion: automation.proximaAccion,
      fechaProximaAccion: automation.fechaProximaAccion,
    };

    if (key) return await persistIdempotent(key, secret, applicantInput, applicantData, res);

    const newApplicant = new RecruitApplicant(applicantData);
    const savedApplicant = await newApplicant.save();

    res.status(201).json({
      message: "Postulante Recruit creado correctamente",
      applicant: savedApplicant,
    });
  } catch (error) {
    if (suppliedKey !== undefined) {
      if (error instanceof mongoose.Error.ValidationError) {
        return res.status(400).json({ message: "Revisa los datos de la postulación." });
      }
      return res.status(503).json({ message: "No pudimos confirmar el registro. Reintenta el mismo envío." });
    }
    res.status(400).json({
      message: "Error al crear postulante Recruit",
      error: error.message,
    });
  }
};

// PUT - actualizar un postulante Recruit
const updateRecruitApplicant = async (req, res) => {
  try {
    if (!validateApplicantId(req.params.id)) {
      return res.status(400).json({
        message: "ID de postulante inválido",
      });
    }

    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
        Object.keys(req.body).some(key => key.startsWith("$") || key.includes(".") || VIALO_RED_CONTROLLED.has(key))) {
      return res.status(400).json({ message: "La edición incluye campos no permitidos." });
    }
    const updatedApplicant = await RecruitApplicant.findOneAndUpdate(
      { _id:req.params.id, modoRegistro:{ $ne:"red" } },
      req.body,
      {
        returnDocument: "after",
        runValidators: true,
      }
    );

    if (!updatedApplicant) {
      return res.status(404).json({
        message: "Postulante no encontrado",
      });
    }

    res.json({
      message: "Postulante Recruit actualizado correctamente",
      applicant: updatedApplicant,
    });
  } catch (error) {
    res.status(400).json({
      message: "Error al actualizar postulante Recruit",
      error: error.message,
    });
  }
};

// PATCH - actualizar estado de un postulante Recruit
const updateRecruitApplicantStatus = async (req, res) => {
  try {
    if (!validateApplicantId(req.params.id)) {
      return res.status(400).json({
        message: "ID de postulante inválido",
      });
    }

    const { estado } = req.body;

    if (!applicantStatuses.includes(estado)) {
      return res.status(400).json({
        message: "Estado de postulante inválido",
        validStatuses: applicantStatuses,
      });
    }

    const currentApplicant = await RecruitApplicant.findOne({ _id:req.params.id, modoRegistro:{ $ne:"red" } });

    if (!currentApplicant) {
      return res.status(404).json({
        message: "Postulante no encontrado",
      });
    }

    const updateData = { estado };
    const now = new Date();

    if (estado === "contactado") {
      updateData.fechaUltimoContacto = now;

      if (!currentApplicant.fechaPrimerContacto) {
        updateData.fechaPrimerContacto = now;
      }
    }

    const automation = buildStatusAutomation(estado, now);
    const isTerminalStatus =
      estado === "convertido_a_chofer" || estado === "rechazado";

    if (automation) {
      const canReplaceFollowup =
        !currentApplicant.proximaAccion ||
        isAutomatedAction(currentApplicant.proximaAccion);

      if (isTerminalStatus || canReplaceFollowup) {
        updateData.proximaAccion = automation.proximaAccion;
        updateData.fechaProximaAccion = automation.fechaProximaAccion;
      }
    }

    const updatedApplicant = await RecruitApplicant.findByIdAndUpdate(
      req.params.id,
      updateData,
      {
        new: true,
        runValidators: true,
      }
    );

    if (!updatedApplicant) {
      return res.status(404).json({
        message: "Postulante no encontrado",
      });
    }

    res.json({
      message: "Estado de postulante Recruit actualizado correctamente",
      applicant: updatedApplicant,
    });
  } catch (error) {
    res.status(400).json({
      message: "Error al actualizar estado de postulante Recruit",
      error: error.message,
    });
  }
};

// PATCH interno - solo revoca; nunca otorga consentimiento por administración.
const revokeVialoRedConsent = async (req, res) => {
  if (!validateApplicantId(req.params.id) || req.body?.revocar !== true) {
    return res.status(400).json({ message:"Petición de revocación no válida." });
  }
  try {
    const selector = { _id:req.params.id, modoRegistro:"red" };
    // Una revocación repetida no sobrescribe la hora de la primera solicitud.
    const revoked = await RecruitApplicant.findOneAndUpdate(
      { ...selector, consentimientoOportunidadesRevocadoEn:null },
      { $set:{ consentimientoOportunidades:false, consentimientoOportunidadesRevocadoEn:new Date() } },
      { returnDocument:"after" }
    ).select("_id consentimientoOportunidades consentimientoOportunidadesRevocadoEn");
    const current = revoked || await RecruitApplicant.findOne(selector)
      .select("_id consentimientoOportunidades consentimientoOportunidadesRevocadoEn");
    if (!current) return res.status(404).json({ message:"Ficha de Red VIALO no encontrada." });
    return res.json({ applicant:current });
  } catch {
    return res.status(503).json({ message:"No se pudo confirmar la revocación." });
  }
};

module.exports = {
  revokeVialoRedConsent,
  getRecruitApplicants,
  getRecruitApplicantById,
  createRecruitApplicant,
  updateRecruitApplicant,
  updateRecruitApplicantStatus,
};