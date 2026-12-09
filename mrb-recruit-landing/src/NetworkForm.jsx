import { useRef, useState } from "react"

const tiposVehiculo = [
  ["camioneta", "Camioneta"], ["furgon", "Furgón"], ["camion_3_4", "Camión 3/4"],
  ["camion_cerrado", "Camión cerrado"], ["otros_camiones", "Otro camión"],
  ["tractocamion", "Tractocamión"], ["otro", "Otro vehículo"]
]
const carrocerias = [
  ["cerrada", "Cerrada"], ["abierta", "Abierta"], ["refrigerada", "Refrigerada"],
  ["plana", "Plana"], ["furgon", "Furgón"], ["otra", "Otra"]
]
const initial = {
  nombre: "", telefono: "", tipoTitular: "persona", nombreEmpresa: "",
  tipoVehiculo: "", capacidadKg: "", carroceria: "", cantidadUnidades: "1",
  comuna: "", zonas: "", estadoDisponibilidad: "", disponibleDesde: "",
  aceptaAvisoPrivacidad: false, consentimientoOportunidades: false
}
const clean = (value) => value.trim().replace(/\s+/g, " ")
const normalizePhone = (value) => value.replace(/[\s()-]/g, "")

function coverage(value) {
  const zones = new Map()
  for (const name of value.split(/[,;\n]/).map(clean).filter(Boolean)) {
    const key = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    if (!zones.has(key)) zones.set(key, name)
  }
  return [...zones.values()]
}

function buildSubmission(form) {
  const nombre = clean(form.nombre)
  const telefono = normalizePhone(form.telefono)
  const comuna = clean(form.comuna)
  const zonasCobertura = coverage(form.zonas)
  const capacidadKg = Number(form.capacidadKg)
  const cantidadUnidades = Number(form.cantidadUnidades)
  const nombreEmpresa = form.tipoTitular === "empresa" ? clean(form.nombreEmpresa) : ""
  if (!nombre || !comuna || !/^(?:\+?56)?9\d{8}$/.test(telefono)) {
    throw new Error("Revisa tu nombre, comuna y número de celular chileno.")
  }
  if (!["persona", "empresa"].includes(form.tipoTitular) || (form.tipoTitular === "empresa" && !nombreEmpresa)) {
    throw new Error("Indica quién registra el vehículo y, si es empresa, su nombre.")
  }
  if (!tiposVehiculo.some(([value]) => value === form.tipoVehiculo) || !carrocerias.some(([value]) => value === form.carroceria)
    || !Number.isInteger(capacidadKg) || capacidadKg < 1 || capacidadKg > 100000
    || !Number.isInteger(cantidadUnidades) || cantidadUnidades < 1 || cantidadUnidades > 250) {
    throw new Error("Revisa el vehículo, la carrocería, la carga útil en kg y la cantidad de unidades.")
  }
  if (zonasCobertura.length < 1 || zonasCobertura.length > 12 || zonasCobertura.some((zone) => zone.length < 2 || zone.length > 80)) {
    throw new Error("Ingresa de 1 a 12 comunas o zonas, separadas por comas.")
  }
  const disponible = form.estadoDisponibilidad === "disponible"
  if (!["disponible", "no_disponible"].includes(form.estadoDisponibilidad)
    || (disponible && !/^\d{4}-\d{2}-\d{2}$/.test(form.disponibleDesde))) {
    throw new Error("Selecciona tu disponibilidad. Si puedes operar, indica desde qué fecha.")
  }
  if (!form.aceptaAvisoPrivacidad) throw new Error("Lee y confirma el aviso de uso de datos.")
  return {
    modoRegistro: "red", tipoTitular: form.tipoTitular,
    ...(nombreEmpresa ? { nombreEmpresa } : {}),
    nombre, telefono, tipoVehiculo: form.tipoVehiculo, capacidadKg, carroceria: form.carroceria,
    cantidadUnidades, comuna, zonasCobertura, estadoDisponibilidad: form.estadoDisponibilidad,
    disponibleDesde: disponible ? form.disponibleDesde : null,
    aceptaAvisoPrivacidad: true, consentimientoOportunidades: form.consentimientoOportunidades
  }
}

export default function NetworkForm({ endpoint }) {
  const [form, setForm] = useState(initial)
  const [status, setStatus] = useState("idle")
  const [message, setMessage] = useState("")
  const [canStartNew, setCanStartNew] = useState(false)
  const pending = useRef(null)
  const busy = useRef(false)

  function setField(event) {
    if (busy.current) return
    const { name, type, value, checked } = event.target
    setForm((current) => ({
      ...current, [name]: type === "checkbox" ? checked : value,
      ...(name === "tipoTitular" && value === "persona" ? { nombreEmpresa: "" } : {}),
      ...(name === "estadoDisponibilidad" && value === "no_disponible" ? { disponibleDesde: "" } : {})
    }))
  }

  function startNew() {
    if (busy.current) return
    pending.current = null
    setCanStartNew(false)
    setStatus("idle")
    setMessage("Nuevo intento iniciado. Revisa tus datos antes de enviarlo.")
  }

  async function submit(event) {
    event.preventDefault()
    if (busy.current) return
    if (!endpoint) {
      setStatus("error"); setMessage("El registro no está habilitado en este momento.")
      return
    }
    let body
    try {
      body = JSON.stringify(buildSubmission(form))
    } catch (error) {
      setStatus("error"); setMessage(error.message)
      return
    }
    if (pending.current && pending.current.body !== body) {
      setStatus("error"); setCanStartNew(true)
      setMessage("Hay un envío sin confirmar. Restaura sus datos para reintentar o inicia un registro nuevo solo si corresponde.")
      return
    }
    if (!pending.current) {
      const key = globalThis.crypto?.randomUUID?.()
      if (!key) {
        setStatus("error"); setMessage("Abre el formulario en una conexión segura para enviar tu registro.")
        return
      }
      // La clave y el cuerpo viven únicamente en esta pestaña, hasta confirmar el envío.
      pending.current = { body, key }
    }
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    busy.current = true
    setCanStartNew(false)
    setStatus("sending"); setMessage("Enviando…")
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": pending.current.key },
        signal: controller.signal,
        body
      })
      if (response.status === 400 || response.status === 422) {
        pending.current = null
        setStatus("error"); setMessage("No se aceptó el registro. Revisa tus datos y vuelve a intentarlo.")
        return
      }
      if (response.status === 409) {
        setStatus("error"); setCanStartNew(true)
        setMessage("Este envío no coincide con un registro previo. Inicia otro solo si corresponde.")
        return
      }
      if (!response.ok || !(await response.json())?.applicant?._id) throw new Error("Registro sin confirmar")
      pending.current = null
      setForm(initial)
      setStatus("success"); setMessage("Recibimos tus datos. Registrarte no garantiza una asignación ni te incorpora a una campaña.")
    } catch {
      setStatus("error"); setMessage("No pudimos confirmar el registro. Puedes reintentar este mismo envío sin crear otro intento.")
    } finally {
      clearTimeout(timeout)
      busy.current = false
    }
  }

  return (
    <section id="red" tabIndex={-1} className="section form-layout network-section" aria-labelledby="network-title">
      <div>
        <span className="eyebrow">RED VIALO</span>
        <h2 id="network-title">Quiero integrar la red de transportistas</h2>
        <p>Registra tu vehículo o flota, aunque hoy no estés disponible. No tienes que escoger cliente, centro ni campaña. El registro no garantiza una asignación.</p>
        <p>No envíes RUT, licencias, fotografías ni documentos personales.</p>
      </div>
      <form onSubmit={submit} className="form network-form" aria-label="Registro en la red VIALO" aria-busy={status === "sending"}>
        <label>Nombre completo<input name="nombre" required maxLength={120} autoComplete="name" value={form.nombre} onChange={setField}/></label>
        <label>Celular / WhatsApp<input name="telefono" type="tel" required maxLength={20} autoComplete="tel" placeholder="+56912345678" value={form.telefono} onChange={setField}/></label>
        <label>¿Quién se registra?<select name="tipoTitular" value={form.tipoTitular} onChange={setField}><option value="persona">Persona</option><option value="empresa">Empresa</option></select></label>
        {form.tipoTitular === "empresa" && <label>Nombre de la empresa<input name="nombreEmpresa" required maxLength={120} autoComplete="organization" value={form.nombreEmpresa} onChange={setField}/></label>}
        <label>Comuna base<input name="comuna" required maxLength={80} value={form.comuna} onChange={setField} placeholder="Ej.: La Florida"/></label>
        <label>Tipo de vehículo<select name="tipoVehiculo" required value={form.tipoVehiculo} onChange={setField}><option value="">Selecciona</option>{tiposVehiculo.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Carrocería<select name="carroceria" required value={form.carroceria} onChange={setField}><option value="">Selecciona</option>{carrocerias.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Carga útil por unidad (kg)<input name="capacidadKg" type="number" inputMode="numeric" min="1" max="100000" step="1" required value={form.capacidadKg} onChange={setField}/></label>
        <label>Unidades con estas características<input name="cantidadUnidades" type="number" inputMode="numeric" min="1" max="250" step="1" required value={form.cantidadUnidades} onChange={setField}/></label>
        <label className="wide">Comunas o zonas que cubres<textarea name="zonas" rows={2} required maxLength={980} aria-describedby="vialo-zones-hint" placeholder="Ej.: La Florida, Puente Alto" value={form.zonas} onChange={setField}/><small className="network-hint" id="vialo-zones-hint">De 1 a 12, separadas por comas.</small></label>
        <label>Disponibilidad<select name="estadoDisponibilidad" required value={form.estadoDisponibilidad} onChange={setField}><option value="">Selecciona</option><option value="disponible">Disponible</option><option value="no_disponible">No disponible por ahora</option></select></label>
        {form.estadoDisponibilidad === "disponible" && <label>Disponible desde<input name="disponibleDesde" type="date" required value={form.disponibleDesde} onChange={setField}/></label>}
        <div className="wide network-privacy">
          <label className="consent"><input name="aceptaAvisoPrivacidad" type="checkbox" required checked={form.aceptaAvisoPrivacidad} onChange={setField}/><span>Leí este aviso: Transportes MR&amp;B SpA, que gestiona VIALO, usa estos datos para registrar y revisar mi ficha. Puedo pedir su corrección o eliminación por mensaje privado a @vialo.cl.</span></label>
          <label className="consent"><input name="consentimientoOportunidades" type="checkbox" checked={form.consentimientoOportunidades} onChange={setField}/><span><strong>Opcional:</strong> Autorizo a VIALO, gestionada por Transportes MR&amp;B SpA, a contactarme por teléfono o WhatsApp por futuras oportunidades compatibles con mi ficha. Puedo retirar este permiso por mensaje privado a @vialo.cl.</span></label>
        </div>
        <button className="button primary wide" type="submit" disabled={status === "sending"}>{status === "sending" ? "Enviando…" : "Enviar registro a la red"}</button>
        {canStartNew && <button className="button wide" type="button" onClick={startNew}>Iniciar un registro nuevo</button>}
        {message && <p role="status" className={"wide message " + status}>{message}</p>}
      </form>
    </section>
  )
}
