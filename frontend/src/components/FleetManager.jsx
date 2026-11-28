import "./FleetManager.css";
import { useCallback, useEffect, useMemo, useState } from "react";

const API_BASE = "http://localhost:3001/api";
const CONFIG = {
  drivers: {
    title: "Choferes",
    singular: "chofer",
    identity: "nombre",
    fields: [
      { key: "nombre", label: "Nombre completo", required: true },
      { key: "rut", label: "RUT", required: true },
      { key: "telefono", label: "Teléfono", required: true, type: "tel" },
      { key: "email", label: "Correo electrónico", required: true, type: "email" },
      { key: "tipoLicencia", label: "Tipo de licencia", required: true },
    ],
  },
  vehicles: {
    title: "Vehículos",
    singular: "vehículo",
    identity: "patente",
    fields: [
      { key: "patente", label: "Patente", required: true },
      { key: "tipo", label: "Tipo de vehículo", required: true },
      { key: "marca", label: "Marca", required: true },
      { key: "modelo", label: "Modelo", required: true },
      { key: "capacidad", label: "Capacidad de carga", required: true },
    ],
  },
};
const emptyForm = (fields) => Object.fromEntries(fields.map(({ key }) => [key, ""]));

function FleetManager({ kind }) {
  const config = CONFIG[kind];
  const [records, setRecords] = useState([]);
  const [form, setForm] = useState(() => emptyForm(config.fields));
  const [editingId, setEditingId] = useState(null);
  const [filter, setFilter] = useState("active");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadRecords = useCallback(async (signal) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/${kind}`, { signal });
      if (!response.ok) throw new Error(`No se pudieron cargar ${config.title.toLowerCase()}`);
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error("El servidor devolvió datos inesperados");
      if (!signal?.aborted) setRecords(data);
    } catch (requestError) {
      if (requestError.name !== "AbortError" && !signal?.aborted) {
        setRecords([]);
        setError(requestError.message);
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [kind, config.title]);

  useEffect(() => {
    const controller = new AbortController();
    loadRecords(controller.signal);
    return () => controller.abort();
  }, [loadRecords]);

  const visibleRecords = useMemo(() => records.filter((record) => (
    filter === "all" || (record.activo !== false) === (filter === "active")
  )), [records, filter]);

  function clearForm() {
    setEditingId(null);
    setForm(emptyForm(config.fields));
  }
  function editRecord(record) {
    setEditingId(record._id);
    setForm(Object.fromEntries(config.fields.map(({ key }) => [key, String(record[key] ?? "")])));
    setMessage("");
    setError("");
  }
  async function saveRecord(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    const payload = Object.fromEntries(config.fields.map(({ key }) => [key, form[key].trim()]));
    if (Object.values(payload).some((value) => !value)) {
      setError("Completa todos los campos antes de guardar.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(
        `${API_BASE}/${kind}${editingId ? `/${editingId}` : ""}`,
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "No se pudo guardar el registro");
      setRecords((current) => editingId
        ? current.map((record) => record._id === data._id ? data : record)
        : [data, ...current]);
      clearForm();
      setMessage(`Registro de ${config.singular} guardado correctamente.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(record) {
    const nextState = record.activo === false;
    if (!nextState && !window.confirm(
      `¿Desactivar ${record[config.identity]}? Se conservará su historial.`
    )) return;
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const response = await fetch(`${API_BASE}/${kind}/${record._id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activo: nextState }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "No se pudo actualizar el estado");
      setRecords((current) => current.map((item) => item._id === data._id ? data : item));
      setMessage(`${config.singular === "chofer" ? "Chofer" : "Vehículo"} ${nextState ? "activado" : "desactivado"} correctamente.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fleet-module">
      <section className="panel simple-section">
        <div className="section-header">
          <div>
            <span className="section-kicker">GESTIÓN DE FLOTA</span>
            <h3>{config.title}</h3>
            <p>Altas, cambios y activación sin eliminar el historial operacional.</p>
          </div>
          <button type="button" className="refresh-btn" onClick={() => loadRecords()} disabled={loading || saving}>
            {loading ? "Cargando..." : "Actualizar"}
          </button>
        </div>
        {error && <p className="fleet-feedback fleet-feedback-error" role="alert">{error}</p>}
        {message && <p className="fleet-feedback" role="status">{message}</p>}
        <form onSubmit={saveRecord} className="fleet-form">
          <h4>{editingId ? `Editar ${config.singular}` : `Registrar ${config.singular}`}</h4>
          <div className="fleet-form-grid">
            {config.fields.map((field) => (
              <label key={field.key}>
                <span>{field.label}</span>
                <input
                  type={field.type || "text"}
                  required={field.required}
                  name={field.key}
                  value={form[field.key]}
                  onChange={(event) => setForm((current) => ({ ...current, [field.key]: event.target.value }))}
                  maxLength={120}
                />
              </label>
            ))}
          </div>
          <div className="fleet-form-actions">
            <button type="submit" className="incident-submit" disabled={saving}>
              {saving ? "Guardando..." : editingId ? "Guardar cambios" : "Registrar"}
            </button>
            {editingId && (
              <button type="button" className="refresh-btn" onClick={clearForm} disabled={saving}>
                Cancelar edición
              </button>
            )}
          </div>
        </form>
      </section>
      <section className="panel simple-section">
        <div className="section-header">
          <div>
            <span className="section-kicker">REGISTROS CONSERVADOS</span>
            <h3>Listado de {config.title.toLowerCase()}</h3>
            <p>{records.filter((r) => r.activo !== false).length} activos · {records.filter((r) => r.activo === false).length} inactivos</p>
          </div>
          <label className="fleet-filter">Mostrar
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
              <option value="all">Todos</option>
            </select>
          </label>
        </div>
        {loading ? <p className="empty-text">Cargando registros...</p>
          : visibleRecords.length === 0 ? <p className="empty-text">Sin registros en este filtro.</p>
          : (
            <div className="fleet-records">
              {visibleRecords.map((record) => (
                <article className="fleet-record" key={record._id}>
                  <div className="fleet-record-heading">
                    <strong>{record[config.identity]}</strong>
                    <span className={`tag ${record.activo === false ? "incident" : "done"}`}>
                      {record.activo === false ? "Inactivo" : "Activo"}
                    </span>
                  </div>
                  <div className="fleet-record-details">
                    {config.fields.filter(({ key }) => key !== config.identity).map(({ key, label }) => (
                      <p key={key}><span>{label}:</span> {record[key] || "—"}</p>
                    ))}
                  </div>
                  <div className="fleet-form-actions">
                    <button type="button" className="refresh-btn" disabled={saving} onClick={() => editRecord(record)}>
                      Editar
                    </button>
                    <button type="button" className="refresh-btn" disabled={saving} onClick={() => toggleStatus(record)}>
                      {record.activo === false ? "Reactivar" : "Desactivar"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
      </section>
    </div>
  );
}

export default FleetManager;
