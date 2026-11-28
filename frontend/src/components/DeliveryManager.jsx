import { useCallback, useEffect, useMemo, useState } from "react";
import { operationsWithHistory } from "../config/operations";
import "./DeliveryManager.css";

const API_URL = "http://localhost:3001/api/deliveries";
const chileDay = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());
const defaultForm = () => ({
  cliente: "Chilexpress", bodega: "", fecha: chileDay(), comuna: "", direccion: "",
  chofer: "", vehiculo: "", horaCitacion: "", horaCarga: "", horaSalida: "",
  estado: "Pendiente", prioridad: "Media", origenProblema: "",
  tipoIncidencia: "", observacion: "",
});
const toDay = (date) => date ? new Date(date).toISOString().slice(0, 10) : "";

const STATES = ["Pendiente", "En ruta", "Entregada", "Incidencia"];
const PRIORITIES = ["Baja", "Media", "Alta", "Crítica"];
const ORIGINS = ["", "Bodega", "Cliente", "Dirección", "Tráfico", "Chofer", "Sistema", "Otro"];
const INCIDENT_TYPES = ["", "Cliente no responde", "Dirección errónea", "Ausente", "Rechazo",
  "Demora en bodega", "Falla vehicular", "Saturación", "Problema de carga", "Otro"];

function DeliveryManager() {
  const [records, setRecords] = useState([]);
  const [form, setForm] = useState(defaultForm);
  const [editingId, setEditingId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("Todas");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadRecords = useCallback(async (signal) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(API_URL, { signal });
      if (!response.ok) throw new Error("No se pudieron cargar las entregas");
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error("La API devolvió datos inesperados");
      if (!signal?.aborted) setRecords(data);
    } catch (requestError) {
      if (requestError.name !== "AbortError" && !signal?.aborted) {
        setRecords([]);
        setError(requestError.message);
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    loadRecords(controller.signal);
    return () => controller.abort();
  }, [loadRecords]);

  const customers = useMemo(() =>
    operationsWithHistory(records.map((record) => ({ operacion: record.cliente }))),
  [records]);
  const visible = useMemo(() => {
    const text = search.trim().toLocaleLowerCase("es-CL");
    return records.filter((record) =>
      (statusFilter === "Todas" || record.estado === statusFilter) &&
      (!text || [record.cliente, record.comuna, record.direccion, record.chofer, record.vehiculo]
        .some((field) => String(field || "").toLocaleLowerCase("es-CL").includes(text)))
    );
  }, [records, search, statusFilter]);

  const update = (event) =>
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const reset = () => { setForm(defaultForm()); setEditingId(null); };
  const edit = (record) => {
    const initial = defaultForm();
    const merged = Object.fromEntries(Object.keys(initial).map((key) =>
      [key, record[key] ?? initial[key]]));
    setForm({ ...merged, fecha: toDay(record.fecha) || chileDay() });
    setEditingId(record._id);
    setError("");
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  async function save(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!form.cliente.trim() || !form.comuna.trim() || !form.direccion.trim()) {
      setError("Completa cliente, comuna y dirección.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`${API_URL}${editingId ? `/${editingId}` : ""}`, {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "No se pudo guardar la entrega");
      const saved = editingId ? data.delivery : data.delivery;
      if (!saved?._id) throw new Error("La API no confirmó el registro guardado");
      setRecords((current) => editingId
        ? current.map((item) => item._id === saved._id ? saved : item)
        : [saved, ...current]);
      reset();
      setMessage("Entrega guardada correctamente.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }
  async function remove(record) {
    if (!window.confirm(`¿Eliminar permanentemente la entrega de ${record.cliente} en ${record.direccion}? Esta acción no se puede deshacer.`)) return;
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const response = await fetch(`${API_URL}/${record._id}`, { method: "DELETE" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "No se pudo eliminar la entrega");
      setRecords((current) => current.filter((item) => item._id !== record._id));
      if (editingId === record._id) reset();
      setMessage("Entrega eliminada.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="delivery-module">
      <section className="panel simple-section">
        <div className="section-header">
          <div>
            <span className="section-kicker">OPERACIÓN · ÚLTIMA MILLA</span>
            <h3>{editingId ? "Editar entrega" : "Registrar entrega"}</h3>
            <p>El registro queda asociado a la operación y sirve para trazabilidad.</p>
          </div>
          {editingId && <button type="button" className="refresh-btn" onClick={reset} disabled={saving}>Cancelar edición</button>}
        </div>
        {error && <p className="delivery-feedback delivery-feedback-error" role="alert">{error}</p>}
        {message && <p className="delivery-feedback" role="status">{message}</p>}
        <form onSubmit={save} className="delivery-form">
          <div className="delivery-form-grid">
            <label>Cliente
              <input name="cliente" list="delivery-customers" value={form.cliente} onChange={update} required />
              <datalist id="delivery-customers">
                {customers.map((name) => <option key={name} value={name} />)}
              </datalist>
            </label>
            <label>Fecha <input name="fecha" type="date" value={form.fecha} onChange={update} required /></label>
            <label>Comuna <input name="comuna" value={form.comuna} onChange={update} required /></label>
            <label>Dirección <input name="direccion" value={form.direccion} onChange={update} required /></label>
            <label>Chofer <input name="chofer" value={form.chofer} onChange={update} /></label>
            <label>Vehículo <input name="vehiculo" value={form.vehiculo} onChange={update} /></label>
            <label>Estado <select name="estado" value={form.estado} onChange={update}>
              {STATES.map((value) => <option key={value} value={value}>{value}</option>)}
            </select></label>
            <label>Prioridad <select name="prioridad" value={form.prioridad} onChange={update}>
              {PRIORITIES.map((value) => <option key={value} value={value}>{value}</option>)}
            </select></label>
          </div>
          <details className="delivery-additional">
            <summary>Detalles de bodega, horarios e incidencias</summary>
            <div className="delivery-form-grid">
              <label>Bodega <input name="bodega" value={form.bodega} onChange={update} /></label>
              <label>Hora citación <input name="horaCitacion" type="time" value={form.horaCitacion} onChange={update} /></label>
              <label>Hora carga <input name="horaCarga" type="time" value={form.horaCarga} onChange={update} /></label>
              <label>Hora salida <input name="horaSalida" type="time" value={form.horaSalida} onChange={update} /></label>
              <label>Origen del problema <select name="origenProblema" value={form.origenProblema} onChange={update}>
                {ORIGINS.map((value) => <option key={value} value={value}>{value || "No determinado"}</option>)}
              </select></label>
              <label>Tipo de incidencia <select name="tipoIncidencia" value={form.tipoIncidencia} onChange={update}>
                {INCIDENT_TYPES.map((value) => <option key={value} value={value}>{value || "Sin incidencia"}</option>)}
              </select></label>
              <label>Observación <textarea name="observacion" value={form.observacion} onChange={update} /></label>
            </div>
          </details>
          <button type="submit" className="incident-submit" disabled={saving}>
            {saving ? "Guardando..." : editingId ? "Guardar cambios" : "Crear entrega"}
          </button>
        </form>
      </section>

      <section className="panel simple-section">
        <div className="section-header">
          <div>
            <span className="section-kicker">TRAZABILIDAD</span>
            <h3>Entregas registradas</h3>
            <p>{visible.length} de {records.length} entregas visibles</p>
          </div>
          <button type="button" className="refresh-btn" onClick={() => loadRecords()} disabled={loading || saving}>
            {loading ? "Cargando..." : "Actualizar"}
          </button>
        </div>
        <div className="delivery-filters">
          <label>Estado <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="Todas">Todos</option>
            {STATES.map((state) => <option key={state} value={state}>{state}</option>)}
          </select></label>
          <label>Buscar <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cliente, comuna, dirección, chofer..." /></label>
        </div>
        {loading ? <p className="empty-text">Cargando entregas...</p> :
          visible.length === 0 ? <p className="empty-text">No hay entregas para este filtro.</p> :
          <div className="delivery-table-wrap">
            <table className="delivery-table">
              <thead><tr><th>Fecha</th><th>Cliente</th><th>Comuna / Dirección</th><th>Chofer / Vehículo</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>{visible.map((record) => (
                <tr key={record._id}>
                  <td>{toDay(record.fecha)}</td>
                  <td>{record.cliente}</td>
                  <td>{record.comuna}<small>{record.direccion}</small></td>
                  <td>{record.chofer || "Sin chofer"}<small>{record.vehiculo || "Sin vehículo"}</small></td>
                  <td>{record.estado}</td>
                  <td>
                    <div className="delivery-actions">
                      <button type="button" className="refresh-btn" onClick={() => edit(record)} disabled={saving}>Editar</button>
                      <button type="button" className="refresh-btn" onClick={() => remove(record)} disabled={saving}>Eliminar</button>
                    </div>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        }
      </section>
    </div>
  );
}

export default DeliveryManager;
