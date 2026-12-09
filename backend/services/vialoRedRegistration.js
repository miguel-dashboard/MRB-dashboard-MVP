const label = value => typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
const code = value => label(value).toLowerCase().normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").replace(/[\s/-]+/g, "_");
const zoneKey = value => label(value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const tipos = new Map([
  ["furgon","furgon"],["furgones","furgon"],
  ["camion_3_4","camion_3_4"],["camiones_3_4","camion_3_4"],
  ["camion_cerrado","camion_cerrado"],["camiones_cerrados","camion_cerrado"],
  ["otros_camiones","otros_camiones"],["camioneta","camioneta"],["tractocamion","tractocamion"],["otro","otro"],
]);
const carrocerias = new Set(["cerrada","abierta","refrigerada","plana","furgon","otra"]);
const validDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
const isWhole = (n, limit) => Number.isInteger(n) && n >= 1 && n <= limit;
const validLabel = (value, max) => value.length >= 2 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
const AVISO_VERSION = "VIALO_RED_PRIVACIDAD_V1";
const OPT_IN_FINALIDAD = "FUTURAS_OPORTUNIDADES";
const OPT_IN_VERSION = "VIALO_RED_OPORTUNIDADES_V1";
const CONTROLLED = new Set([
  "modoRegistro","etiquetaRegistro","tipoTitular","nombreEmpresa","capacidadKg","carroceria","cantidadUnidades",
  "zonasCobertura","zonasCoberturaClaves","estadoDisponibilidad","disponibleDesde","disponibilidadDeclaradaEn",
  "estadoDocumentacionRed","aceptaAvisoPrivacidad","avisoPrivacidadVersion","avisoPrivacidadAceptadoEn",
  "consentimientoOportunidades","consentimientoOportunidadesFinalidad","consentimientoOportunidadesVersion",
  "consentimientoOportunidadesOtorgadoEn","consentimientoOportunidadesRevocadoEn","vialoSubmissionTag",
]);

function normalizarRed(body, telefono) {
  const err = message => ({ message });
  if (body.aceptaAvisoPrivacidad !== true) return err("Debes aceptar el aviso de privacidad de la Red VIALO.");
  if (body.consentimientoOportunidades !== undefined && typeof body.consentimientoOportunidades !== "boolean") {
    return err("El consentimiento para futuras oportunidades debe ser una elección expresa.");
  }
  const nombre = label(body.nombre);
  const comuna = label(body.comuna);
  const tipoTitular = body.tipoTitular;
  const nombreEmpresa = tipoTitular === "empresa" ? label(body.nombreEmpresa) : "";
  if (!validLabel(nombre, 120) || !validLabel(comuna, 80)) return err("Ingresa un nombre y comuna válidos.");
  if (!["persona","empresa"].includes(tipoTitular) || (tipoTitular === "empresa" && !validLabel(nombreEmpresa, 120))) {
    return err("Selecciona el titular e indica el nombre de la empresa cuando corresponda.");
  }
  const tipoVehiculo = tipos.get(code(body.tipoVehiculo));
  const carroceria = code(body.carroceria);
  if (!tipoVehiculo || !carrocerias.has(carroceria)) return err("Selecciona un tipo de vehículo y carrocería válidos.");
  if (!isWhole(body.capacidadKg,100000) || !isWhole(body.cantidadUnidades,250)) return err("Ingresa capacidad en kg y número de unidades como enteros válidos.");
  if (!Array.isArray(body.zonasCobertura) || body.zonasCobertura.length < 1 || body.zonasCobertura.length > 12
    || body.zonasCobertura.some(z => !validLabel(label(z),80))) return err("Indica entre una y doce zonas de cobertura válidas.");
  const zonas = new Map();
  for (const z of body.zonasCobertura) if (!zonas.has(zoneKey(z))) zonas.set(zoneKey(z),label(z));
  const estadoDisponibilidad = body.estadoDisponibilidad;
  if (!["disponible","no_disponible"].includes(estadoDisponibilidad)) return err("Selecciona el estado de disponibilidad.");
  const disponibleDesde = body.disponibleDesde === undefined || body.disponibleDesde === null || body.disponibleDesde === ""
    ? null : body.disponibleDesde;
  if (estadoDisponibilidad === "disponible" ? !validDate(disponibleDesde) : disponibleDesde !== null) {
    return err("Indica una fecha válida si declaras disponibilidad.");
  }
  return { input: {
    modoRegistro:"red",nombre,telefono,tipoTitular,nombreEmpresa,comuna,tipoVehiculo,carroceria,
    capacidadKg:body.capacidadKg,cantidadUnidades:body.cantidadUnidades,
    zonasCobertura:[...zonas.values()],zonasCoberturaClaves:[...zonas.keys()],
    estadoDisponibilidad,disponibleDesde,aceptaAvisoPrivacidad:true,
    consentimientoOportunidades:body.consentimientoOportunidades === true,
  } };
}

function camposInternosRed(input, now) {
  return {
    etiquetaRegistro:"VIALO_RED",
    estadoDocumentacionRed:"no_verificada",
    disponibilidadDeclaradaEn:now,
    avisoPrivacidadVersion:AVISO_VERSION,
    avisoPrivacidadAceptadoEn:now,
    ...(input.consentimientoOportunidades ? {
      consentimientoOportunidadesOtorgadoEn:now,
      consentimientoOportunidadesFinalidad:OPT_IN_FINALIDAD,
      consentimientoOportunidadesVersion:OPT_IN_VERSION,
    } : {}),
  };
}

function readFilters(query) {
  const mode = query.modoRegistro;
  if (!mode || mode === "postulacion") return { red:false };
  if (mode !== "red") return { message:"Modo de registro no válido." };
  const filters = { modoRegistro:"red" };
  for (const [field, normalize] of Object.entries({
    estadoDisponibilidad:v=>["disponible","no_disponible"].includes(v)&&v,
    tipoVehiculo:v=>tipos.get(code(v)),
    zonaCobertura:v=>validLabel(label(v),80)&&zoneKey(v),
  })) {
    if (query[field] === undefined) continue;
    const value = normalize(query[field]);
    if (!value) return { message:"Filtro de red no válido." };
    filters[field === "zonaCobertura" ? "zonasCoberturaClaves" : field] = value;
  }
  return { red:true, filters };
}

module.exports = { normalizarRed, camposInternosRed, readFilters, VIALO_RED_CONTROLLED:CONTROLLED };
