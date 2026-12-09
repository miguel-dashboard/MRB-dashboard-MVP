import { useMemo, useRef, useState } from "react"
import NetworkForm from "./NetworkForm.jsx"
import "./index.css"

const campaigns = [
  { key: "starken", name: "Starken", target: 10, hubs: ["Pudahuel", "Las Condes", "San Bernardo", "Príncipe de Gales"] },
  { key: "chilexpress", name: "Chilexpress", target: 15, hubs: ["ENEA", "San Bernardo"] },
]
const vehicles = ["Furgones", "Camiones 3/4", "Camiones cerrados", "Otros camiones"]
const availability = [["inmediata", "Inmediata"], ["esta_semana", "Esta semana"], ["este_mes", "Este mes"], ["a_convenir", "A convenir"]]
const initial = { nombre: "", telefono: "", comuna: "", tipoVehiculo: "", campaign: "", hub: "", disponibilidad: "", observacion: "", consent: false }

function getTracking() {
  const p = new URLSearchParams(window.location.search)
  const get = (key) => {
    const value = p.get(key) || ""
    return value.trim().length <= 160 ? value : ""
  }
  const utmSource = get("utm_source"), utmMedium = get("utm_medium"), utmCampaign = get("utm_campaign"), utmContent = get("utm_content")
  const hint = [get("operacion"), get("operation"), utmCampaign].join(" ").toLowerCase()
  const campaign = campaigns.find(c => hint.includes(c.key))?.key || ""
  const paid = /^(paid|paid_social|cpc|ads)$/i.test(utmMedium)
  const source = utmSource.toLowerCase()
  const fuente = source === "whatsapp" ? "whatsapp" : paid && ["facebook", "instagram", "google"].includes(source) ? source + "_ads" : "otro"
  return { campaign, utmSource, utmMedium, utmCampaign, utmContent, fuente }
}

function apiEndpoint() {
  const value = (import.meta.env.VITE_RECRUIT_API_URL || "").trim()
  if (import.meta.env.DEV) return value || "http://localhost:3001/api/recruit/applicants"
  if (!value) return ""
  try {
    const url = new URL(value, window.location.origin)
    if (url.protocol !== "https:" || url.username || url.password || /^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(url.hostname)) return ""
    if (url.pathname.replace(/\/$/, "") !== "/api/recruit/applicants") return ""
    return url.href
  } catch { return "" }
}

function App() {
  const tracking = useMemo(() => getTracking(), [])
  const [form, setForm] = useState({ ...initial, campaign: tracking.campaign })
  const [status, setStatus] = useState("idle")
  const [message, setMessage] = useState("")
  const [canStartNew, setCanStartNew] = useState(false)
  const attempt = useRef(null)
  const busy = useRef(false)
  const selected = campaigns.find(c => c.key === form.campaign)
  const setField = (e) => {
    if (busy.current) return
    const { name, type, value, checked } = e.target
    setForm(prev => ({ ...prev, [name]: type === "checkbox" ? checked : value, ...(name === "campaign" ? { hub: "" } : {}) }))
  }
  function choose(campaign) {
    if (busy.current) return
    setForm(prev => ({ ...prev, campaign, hub: "" }))
    document.getElementById("postula")?.scrollIntoView({ behavior: "smooth" })
  }
  function startNewAttempt() {
    if (busy.current) return
    attempt.current = null
    setCanStartNew(false)
    setStatus("idle")
    setMessage("Nuevo intento iniciado. Revisa tus datos antes de enviarlo.")
  }
  async function submit(e) {
    e.preventDefault()
    if (busy.current) return
    const phone = form.telefono.replace(/[\s()-]/g, "")
    const endpoint = apiEndpoint()
    if (!endpoint) { setStatus("error"); setMessage("El formulario aún no está habilitado. Escríbenos por Instagram @vialo.cl."); return }
    if (!selected?.hubs.includes(form.hub) || !vehicles.includes(form.tipoVehiculo) || !availability.some(([v]) => v === form.disponibilidad) || !form.consent || !form.nombre.trim() || !form.comuna.trim() || !/^(?:\+?56)?9\d{8}$/.test(phone)) {
      setStatus("error"); setMessage("Revisa los campos obligatorios y tu número celular chileno."); return
    }
    const operacion = selected.key === "starken" ? "Starken - Hub " + form.hub : "Chilexpress"
    const payload = JSON.stringify({
      nombre: form.nombre.trim(), telefono: phone, comuna: form.comuna.trim(),
      tipoVehiculo: form.tipoVehiculo, operacion, disponibilidad: form.disponibilidad,
      observacion: ["VIALO | Centro: " + form.hub, "Consentimiento de contacto para evaluación: sí", form.observacion.trim()].filter(Boolean).join(" | "),
      campaignName: tracking.utmCampaign || "vialo_" + selected.key + "_captacion",
      fuente: tracking.fuente, utmSource: tracking.utmSource, utmMedium: tracking.utmMedium,
      utmCampaign: tracking.utmCampaign, utmContent: tracking.utmContent
    })
    if (attempt.current && attempt.current.payload !== payload) {
      setStatus("error"); setCanStartNew(true)
      setMessage("Cambiaste datos de un envío sin confirmar. Restáuralos para reintentar o inicia una postulación nueva solo si corresponde.")
      return
    }
    if (!attempt.current) {
      const key = globalThis.crypto?.randomUUID?.()
      if (!key) {
        setStatus("error"); setMessage("Para enviar con seguridad, abre este formulario en una conexión segura.")
        return
      }
      // Memoria del formulario, no localStorage ni registro de datos personales.
      attempt.current = { key, payload }
    }
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    busy.current = true
    setCanStartNew(false)
    setStatus("sending"); setMessage("Enviando…")
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": attempt.current.key },
        signal: controller.signal, body: payload
      })
      if (response.status === 400) {
        attempt.current = null
        setStatus("error"); setMessage("No se aceptó el formulario. Revisa tus datos antes de volver a enviarlo.")
        return
      }
      if (response.status === 409) {
        setStatus("error"); setCanStartNew(true)
        setMessage("Este envío no coincide con la postulación registrada. Inicia otra solo si corresponde.")
        return
      }
      if (!response.ok) throw new Error("No se confirmó el registro")
      const data = await response.json()
      if (!data?.applicant?._id) throw new Error("Respuesta sin identificador")
      attempt.current = null
      setStatus("success"); setMessage("¡Postulación recibida! El equipo revisará tus antecedentes y te contactará si existe compatibilidad.")
      setForm({ ...initial, campaign: tracking.campaign })
    } catch {
      setStatus("error"); setMessage("No pudimos confirmar el registro. Puedes reintentar este mismo envío sin duplicar la postulación.")
    } finally {
      clearTimeout(timeout)
      busy.current = false
    }
  }
  return (
    <div className="vialo">
      <header className="hero">
        <nav className="shell nav"><a className="wordmark" href="#inicio">vialo<span>.</span></a><a className="nav-link" href="#postula">Postular</a></nav>
        <section className="shell hero-grid" id="inicio">
          <div><span className="eyebrow">RED DE TRANSPORTISTAS · CHILE</span><h1>Tu vehículo.<br/>Tu próxima oportunidad.</h1>
            <p>Buscamos furgones y camiones propios para operaciones de distribución en Santiago. Pago por entrega.</p>
            <div className="hero-actions">
              <a className="button primary" href="#red">Quiero integrar la red de transportistas</a>
              <a className="button campaign-link" href="#operaciones">Ver oportunidades</a>
            </div>
          </div>
          <aside className="hero-panel"><span className="eyebrow">CONVOCATORIA INICIAL</span><strong className="big">25</strong><p>móviles requeridos entre Starken y Chilexpress. Cupos sujetos a confirmación.</p></aside>
        </section>
      </header>
      <main className="shell">
        <NetworkForm endpoint={apiEndpoint()}/>
        <section id="operaciones" className="section"><span className="eyebrow">CAPTACIÓN</span><h2>Elige tu operación</h2>
          <div className="campaigns">{campaigns.map(c => <article className="campaign" key={c.key}><span className="eyebrow">REQUERIMIENTO INICIAL</span><h3>{c.name}</h3><strong className="count">{c.target} móviles</strong><p>{c.hubs.join(" · ")}</p><p>Furgones y camiones propios · Pago por entrega</p><button className="button primary" type="button" onClick={() => choose(c.key)}>Postular a {c.name}</button></article>)}</div>
        </section>
        <section id="postula" className="section form-layout">
          <div><span className="eyebrow">POSTULACIÓN</span><h2>Incorpora tu vehículo a nuestra red</h2><p>Completa tus datos. MR&B revisará tu perfil y coordinará contigo los requisitos, tarifas y disponibilidad. La postulación no garantiza una asignación.</p><p>No envíes RUT, licencias ni documentación personal en este formulario.</p><a href="https://www.instagram.com/vialo.cl/" target="_blank" rel="noreferrer">Consultas: @vialo.cl</a></div>
          <form onSubmit={submit} className="form">
            <label>Nombre completo<input name="nombre" required maxLength={120} autoComplete="name" value={form.nombre} onChange={setField}/></label>
            <label>Celular / WhatsApp<input type="tel" name="telefono" required maxLength={20} autoComplete="tel" placeholder="+56912345678" value={form.telefono} onChange={setField}/></label>
            <label>Comuna<input name="comuna" required maxLength={80} value={form.comuna} onChange={setField}/></label>
            <label>Tipo de vehículo<select name="tipoVehiculo" required value={form.tipoVehiculo} onChange={setField}><option value="">Selecciona</option>{vehicles.map(v => <option key={v}>{v}</option>)}</select></label>
            <label>Operación<select name="campaign" required value={form.campaign} onChange={setField}><option value="">Selecciona</option>{campaigns.map(c => <option key={c.key} value={c.key}>{c.name}</option>)}</select></label>
            <label>Centro de operación<select name="hub" required disabled={!selected} value={form.hub} onChange={setField}><option value="">Selecciona</option>{selected?.hubs.map(h => <option key={h}>{h}</option>)}</select></label>
            <label>Disponibilidad<select name="disponibilidad" required value={form.disponibilidad} onChange={setField}><option value="">Selecciona</option>{availability.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="wide">Detalles del vehículo (opcional)<textarea name="observacion" rows={3} maxLength={500} value={form.observacion} onChange={setField} placeholder="Marca, modelo y capacidad de carga"/></label>
            <label className="wide consent"><input name="consent" type="checkbox" required checked={form.consent} onChange={setField}/> Autorizo a Transportes MR&B SpA a usar estos datos para evaluar mi postulación y contactarme por teléfono o WhatsApp. Puedo solicitar su eliminación mediante @vialo.cl.</label>
            <button className="button primary wide" disabled={status === "sending"}>{status === "sending" ? "Enviando…" : "Enviar postulación"}</button>
            {canStartNew && <button className="button wide" type="button" onClick={startNewAttempt}>Iniciar una postulación nueva</button>}
            {message && <p role="status" className={"wide message " + status}>{message}</p>}
          </form>
        </section>
      </main>
      <footer><div className="shell footer-inner"><a className="wordmark" href="#inicio">vialo<span>.</span></a><p>Red de transportistas · Gestionada por Transportes MR&B SpA. No es una página oficial de Starken ni Chilexpress.</p><a href="https://www.tiktok.com/@vialochile" target="_blank" rel="noreferrer">TikTok</a></div></footer>
    </div>
  )
}
export default App
