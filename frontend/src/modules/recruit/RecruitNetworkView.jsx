import { useEffect, useMemo, useState } from "react";
import { getRecruitNetworkApplicants } from "./recruitApi";
import {
  formatRecruitNetworkDate,
  getRecruitNetworkUnits,
  recruitNetworkAvailability,
  recruitNetworkFilters,
  recruitNetworkMinimumKg,
  recruitNetworkTotals,
  recruitNetworkZones,
} from "./recruitNetworkData";
import "./recruit-network.css";

const defaultFilters = { vehicle: "", zone: "", availability: "", bodyType: "", minimumKg: "" };
const integer = new Intl.NumberFormat("es-CL");
const labels = {
  camioneta: "Camioneta", furgon: "Furgón", camion: "Camión", auto: "Auto", otro: "Otro",
  camion_3_4: "Camión 3/4", camion_cerrado: "Camión cerrado", otros_camiones: "Otros camiones", tractocamion: "Tractocamión",
  cerrada: "Cerrada", abierta: "Abierta", refrigerada: "Refrigerada", plana: "Plana", otra: "Otra",
  persona: "Persona", independiente: "Independiente", empresa: "Empresa", flota: "Flota",
};
const label = (value) => (typeof value === "string" && value ? (Object.hasOwn(labels, value) ? labels[value] : value) : "Sin informar");
const optionList = (values) => [...new Set(values.filter((value) => typeof value === "string" && value.trim()))].sort((a, b) => a.localeCompare(b, "es-CL"));

export default function RecruitNetworkView() {
  const [filters, setFilters] = useState(defaultFilters);
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState({ status: "loading", rows: [], at: 0 });

  useEffect(() => {
    const controller = new AbortController();
    getRecruitNetworkApplicants({ signal: controller.signal })
      .then((rows) => {
        if (!controller.signal.aborted) setQuery({ status: "success", rows, at: Date.now() });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setQuery({ status: "error", rows: [], message: error.message, at: 0 });
      });
    return () => controller.abort();
  }, [refresh]);

  const vehicles = useMemo(() => optionList(query.rows.map((row) => row.tipoVehiculo)), [query.rows]);
  const bodyTypes = useMemo(() => optionList(query.rows.map((row) => row.carroceria)), [query.rows]);
  const zones = useMemo(() => optionList(query.rows.flatMap(recruitNetworkZones)), [query.rows]);
  const totals = useMemo(() => recruitNetworkTotals(query.rows, query.at), [query.rows, query.at]);
  const shown = useMemo(() => recruitNetworkFilters(query.rows, filters, query.at), [query.rows, filters, query.at]);
  const ready = query.status === "success";
  const invalidMinimumKg = Number.isNaN(recruitNetworkMinimumKg(filters.minimumKg));
  const values = [
    ["Fichas de transportistas", ready ? integer.format(totals.transportistas) : "—", "Registros de la red; no equivalen a personas únicas."],
    ["Vehículos declarados disponibles", ready ? integer.format(totals.unidadesDeclaradasDisponibles) : "—", "Unidades informadas como disponibles al momento de la consulta; por confirmar, sin verificar duplicados."],
    ["Unidades habilitadas", "—", "Sin dato verificado por unidad. No se infiere de declaraciones."],
  ];
  function updateFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
  }
  function refreshNetwork() {
    setQuery({ status: "loading", rows: [], at: 0 });
    setRefresh((current) => current + 1);
  }

  return (
    <section className="panel table-section recruit-section recruit-network" aria-labelledby="recruit-network-title">
      <div className="section-header">
        <div>
          <span className="section-kicker">MR&amp;B RECRUIT · VIALO</span>
          <h3 id="recruit-network-title">Red de transportistas</h3>
          <p className="recruit-description">Registro interno de titulares y flota declarada. No confirma cupos, habilitación ni asignación.</p>
        </div>
        <button type="button" className="refresh-btn" onClick={refreshNetwork} disabled={query.status === "loading"}>
          {query.status === "loading" ? "Actualizando…" : "Actualizar red"}
        </button>
      </div>

      <div className="recruit-network-kpis">
        {values.map(([title, value, helper]) => (
          <article className="recruit-kpi-card" key={title}>
            <span>{title}</span>
            <strong>{value}</strong>
            <small>{helper}</small>
          </article>
        ))}
      </div>
      <p className="recruit-network-source">
        Fuente: listado interno de Recruit para la red. Los indicadores incluyen todos los registros devueltos, no solo las filas filtradas.
        {ready ? ` Consulta: ${formatRecruitNetworkDate(query.at)} (Chile).` : ""}
      </p>

      {query.status === "loading" && <p role="status">Cargando registros de la red…</p>}
      {query.status === "error" && <p className="recruit-error" role="alert">No se pudo cargar la red. {query.message}</p>}
      {ready && (
        <>
          <div className="recruit-toolbar">
            <div className="recruit-filter-group">
              <label className="recruit-status-filter">
                <span>Disponibilidad declarada</span>
                <select value={filters.availability} onChange={(e) => updateFilter("availability", e.target.value)}>
                  <option value="">Todas</option>
                  <option value="disponible">Declarada disponible</option>
                  <option value="futura">Desde una fecha futura</option>
                  <option value="no_disponible">No disponible</option>
                  <option value="por_confirmar">Sin estado</option>
                </select>
              </label>
              <label className="recruit-operation-filter">
                <span>Tipo de vehículo</span>
                <select value={filters.vehicle} onChange={(e) => updateFilter("vehicle", e.target.value)}>
                  <option value="">Todos</option>
                  {vehicles.map((vehicle) => <option key={vehicle} value={vehicle}>{label(vehicle)}</option>)}
                </select>
              </label>
              <label className="recruit-operation-filter">
                <span>Comuna o zona de cobertura</span>
                <select value={filters.zone} onChange={(e) => updateFilter("zone", e.target.value)}>
                  <option value="">Todas</option>
                  {zones.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
                </select>
              </label>
              <label className="recruit-operation-filter">
                <span>Carrocería</span>
                <select value={filters.bodyType} onChange={(e) => updateFilter("bodyType", e.target.value)}>
                  <option value="">Todas</option>
                  {bodyTypes.map((bodyType) => <option key={bodyType} value={bodyType}>{label(bodyType)}</option>)}
                </select>
              </label>
              <label className="recruit-network-weight">
                <span>Capacidad mínima por unidad (kg)</span>
                <input type="number" min="1" step="1" inputMode="numeric" placeholder="Ej. 1700" value={filters.minimumKg}
                  aria-invalid={invalidMinimumKg}
                  aria-describedby={invalidMinimumKg ? "recruit-network-weight-error" : undefined}
                  onChange={(e) => updateFilter("minimumKg", e.target.value)} />
              </label>
              {Object.values(filters).some(Boolean) && (
                <button type="button" className="recruit-action-btn view" onClick={() => setFilters(defaultFilters)}>Limpiar filtros</button>
              )}
            </div>
            <span className="recruit-filter-count" role="status">{shown.length} de {query.rows.length} registros</span>
            {invalidMinimumKg && <p id="recruit-network-weight-error" className="recruit-error" role="alert">Ingresa una capacidad mínima entera mayor que cero (en kg).</p>}
          </div>

          <div className="table-wrap recruit-table-wrap recruit-network-table" role="region" aria-label="Registros de la red de transportistas" tabIndex={0}>
            <table className="recruit-table">
              <thead>
                <tr>
                  <th scope="col">Titular</th>
                  <th scope="col">Vehículo declarado</th>
                  <th scope="col">Ubicación y cobertura</th>
                  <th scope="col">Disponibilidad informada</th>
                  <th scope="col">Documentación</th>
                  <th scope="col">Consentimiento de oportunidades</th>
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 && (
                  <tr><td className="empty-row" colSpan={6}>{query.rows.length ? "No hay registros que coincidan con los filtros." : "No hay registros de la red."}</td></tr>
                )}
                {shown.map((row) => {
                  const availability = recruitNetworkAvailability(row, query.at);
                  const units = getRecruitNetworkUnits(row);
                  const coverage = Array.isArray(row.zonasCobertura) ? row.zonasCobertura.filter(Boolean).join(", ") : "";
                  return (
                    <tr key={row._id}>
                      <td><strong>{row.nombreEmpresa || [row.nombre, row.apellido].filter(Boolean).join(" ") || "Titular sin nombre"}</strong><small>{label(row.tipoTitular)}</small>{row.createdAt && <small>Registro: {formatRecruitNetworkDate(row.createdAt)}</small>}</td>
                      <td><strong>{label(row.tipoVehiculo)}</strong><small>{units === null ? "Unidades sin informar" : `${integer.format(units)} ${units === 1 ? "unidad declarada" : "unidades declaradas"}`}</small><small>{Number.isFinite(row.capacidadKg) && row.capacidadKg > 0 ? `${integer.format(row.capacidadKg)} kg` : "Capacidad sin informar"}{row.carroceria ? ` · ${label(row.carroceria)}` : ""}</small></td>
                      <td><strong>{row.comuna || "Sin comuna"}</strong><small>{coverage || "Sin zonas declaradas"}</small></td>
                      <td><span className={`recruit-followup-badge ${availability.style}`}>{availability.label}</span>{row.disponibleDesde && <small>Desde: {formatRecruitNetworkDate(row.disponibleDesde)}</small>}<small>Declarada: {formatRecruitNetworkDate(row.disponibilidadDeclaradaEn)}</small></td>
                      <td>{row.estadoDocumentacionRed === "verificada" ? "Verificación documental registrada" : "No verificada"}<small>No acredita unidades habilitadas.</small></td>
                      <td>{row.consentimientoOportunidades === true && !row.consentimientoOportunidadesRevocadoEn ? "Otorgado" : "Sin consentimiento vigente"}<small>{row.consentimientoOportunidadesRevocadoEn ? `Revocado: ${formatRecruitNetworkDate(row.consentimientoOportunidadesRevocadoEn)}` : row.consentimientoOportunidadesOtorgadoEn ? `Otorgado: ${formatRecruitNetworkDate(row.consentimientoOportunidadesOtorgadoEn)}` : "Sin fecha registrada"}</small></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
