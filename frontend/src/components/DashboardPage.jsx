import { useCallback, useEffect, useMemo, useState } from "react";

const API_URL = "http://localhost:3001/api/dashboard/summary";
const chileDate = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());

function DashboardPage({ backendOnline, onNavigateToIncidents }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState("month");
  const [rangeFrom, setRangeFrom] = useState(() => chileDate().slice(0, 7) + "-01");
  const [rangeTo, setRangeTo] = useState(() => chileDate());
  const currentDay = chileDate();

  const selectedRange = useMemo(() => {
    if (period === "today") return { from: currentDay, to: currentDay };
    if (period === "month") return { from: currentDay.slice(0, 7) + "-01", to: currentDay };
    return { from: rangeFrom, to: rangeTo };
  }, [period, currentDay, rangeFrom, rangeTo]);

  const loadSummary = useCallback(async (signal) => {
    setLoading(true);
    setError("");
    setSummary(null);
    if (!selectedRange.from || !selectedRange.to || selectedRange.from > selectedRange.to) {
      setError("Selecciona un rango de fechas válido");
      setLoading(false);
      return;
    }
    try {
      const params = new URLSearchParams(selectedRange);
      const response = await fetch(`${API_URL}?${params}`, { signal });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.message || "No se pudo cargar el Dashboard CEO");
      }
      const data = await response.json();
      if (!signal?.aborted) setSummary(data);
    } catch (requestError) {
      if (requestError.name !== "AbortError" && !signal?.aborted) {
        setError(requestError.message);
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [selectedRange]);

  useEffect(() => {
    const controller = new AbortController();
    loadSummary(controller.signal);
    return () => controller.abort();
  }, [loadSummary]);

  const cards = useMemo(() => {
    if (!summary) return [];

    return [
      {
        title: "Móviles activos",
        value: summary.fleet?.activeVehicles ?? 0,
        detail: "Flota activa actual · no limitada por período",
      },
      {
        title: "Jornadas del período",
        value: summary.operation?.totalJornadas ?? 0,
        detail: "Registros de jornadas del rango elegido",
      },
      {
        title: "Cumplimiento",
        value: summary.operation?.paquetesAsignados > 0
          ? `${summary.operation?.cumplimiento ?? 0}%` : "Sin datos",
        detail: "Entregados sobre paquetes asignados",
      },
      {
        title: "Paquetes entregados",
        value: summary.operation?.paquetesEntregados ?? 0,
        detail: "Volumen en el período seleccionado",
      },
      {
        title: "Incidencias abiertas",
        value: summary.incidents?.open ?? 0,
        detail: "Casos que aún requieren gestión",
      },
      {
        title: "Impacto incidencias",
        value: `${summary.incidents?.impactMinutes ?? 0} min`,
        detail: "Tiempo operacional afectado",
      },
      {
        title: "Postulantes nuevos",
        value: summary.recruit?.new ?? 0,
        detail: "Estado actual de Recruit · acumulado",
      },
      {
        title: "Aprobados Recruit",
        value: summary.recruit?.approved ?? 0,
        detail: "Estado actual de Recruit · acumulado",
      },
    ];
  }, [summary]);

  if (loading && !summary) {
    return (
      <section className="panel simple-section">
        <span className="section-kicker">MR&B CONTROL TOWER</span>
        <h3>Cargando Dashboard CEO...</h3>
      </section>
    );
  }

  if (error && !summary) {
    return (
      <section className="panel simple-section" role="alert">
        <span className="section-kicker">MR&B CONTROL TOWER</span>
        <h3>No se pudieron cargar los indicadores</h3>
        <p>{error}. No se muestran cifras para evitar decisiones con datos incorrectos.</p>
        <button type="button" className="refresh-btn" onClick={() => loadSummary()} disabled={loading}>Reintentar</button>
        <button type="button" className="refresh-btn" onClick={() => setPeriod("month")}>Volver al mes actual</button>
      </section>
    );
  }

  return (
    <>
      <section className="panel ceo-period-panel" aria-label="Filtros de período operacional">
        <div>
          <span className="section-kicker">PERÍODO OPERACIONAL</span>
          <p>Jornadas, cumplimiento e incidencias del rango elegido.</p>
        </div>
        <label>Período
          <select value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="today">Hoy</option>
            <option value="month">Mes actual</option>
            <option value="range">Rango personalizado</option>
          </select>
        </label>
        {period === "range" && (
          <>
            <label>Desde <input type="date" value={rangeFrom} onChange={(event) => setRangeFrom(event.target.value)} /></label>
            <label>Hasta <input type="date" value={rangeTo} onChange={(event) => setRangeTo(event.target.value)} /></label>
          </>
        )}
        <small>Rango: {summary?.period?.from} al {summary?.period?.to} · actualización: {summary?.system?.generatedAt ? new Date(summary.system.generatedAt).toLocaleString("es-CL", { timeZone: "America/Santiago" }) : "—"}</small>
      </section>
      <section className="hero-strip panel">
        <div className="hero-strip-left">
          <span className="section-kicker">MR&B CONTROL TOWER</span>
          <h1>Control operacional y crecimiento en una sola vista</h1>
          <p>
            Operación diaria, incidencias, flota y captación de transportistas
            conectados para dirigir MR&B con datos.
          </p>
        </div>

        <div className="hero-strip-right">
          <div className="hero-mini-card">
            <span>Sistema</span>
            <strong>{backendOnline ? "Operativo" : "Con problemas"}</strong>
          </div>
          <div className="hero-mini-card">
            <span>Backend</span>
            <strong>{backendOnline ? "Online" : "Offline"}</strong>
          </div>
          <div className="hero-mini-card">
            <span>Choferes activos</span>
            <strong>{summary?.fleet?.activeDrivers ?? 0}</strong>
          </div>
          <div className="hero-mini-card">
            <span>Incidencias críticas</span>
            <strong>{summary?.incidents?.critical ?? 0}</strong>
          </div>
        </div>
      </section>

      {error && <p className="recruit-error">{error}</p>}

      <section className="stats-grid">
        {cards.map((card) => (
          <div className="stat-card panel" key={card.title}>
            <div className="stat-head">
              <span>{card.title}</span>
            </div>
            <strong>{card.value}</strong>
            <small>{card.detail}</small>
          </div>
        ))}
      </section>


      <section className="panel section-card starken-dashboard-card">
        <div className="block-header">
          <div>
            <span className="section-kicker">STARKEN · HUB LAS CONDES</span>
            <h3>Producción mensual de tus móviles · {summary?.starkenLasCondes?.month || "—"}</h3>
          </div>
        </div>

        <div className="starken-dashboard-kpis">
          <div>
            <span>Entregadas</span>
            <strong>{summary?.starkenLasCondes?.delivered ?? 0}</strong>
          </div>
          <div>
            <span>Devoluciones</span>
            <strong>{summary?.starkenLasCondes?.returns ?? 0}</strong>
          </div>
          <div>
            <span>Efectividad</span>
            <strong>{summary?.starkenLasCondes?.effectiveness ?? 0}%</strong>
          </div>
          <div>
            <span>Retiros</span>
            <strong>{summary?.starkenLasCondes?.pickups ?? 0}</strong>
          </div>
          <div>
            <span>Encargos retiro</span>
            <strong>{summary?.starkenLasCondes?.pickupItems ?? 0}</strong>
          </div>
          <div>
            <span>Extraviados</span>
            <strong>{summary?.starkenLasCondes?.lost ?? 0}</strong>
          </div>
        </div>

        {(summary?.starkenLasCondes?.byMobile || []).length ? (
          <div className="starken-dashboard-mobiles">
            {summary.starkenLasCondes.byMobile.map((item) => (
              <div className="dashboard-operation-row" key={item.movil}>
                <div>
                  <strong>{item.movil}</strong>
                  <p>
                    {item.entregadas} entregadas · {item.devoluciones} devoluciones ·{" "}
                    {item.retiros} retiros
                  </p>
                </div>
                <div className="dashboard-operation-values">
                  <span>{item.efectividad}%</span>
                  <small>{item.encargosRetiro} encargos retirados</small>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="empty-text">
            Aún no hay vouchers registrados para Starken Las Condes este mes.
          </p>
        )}
      </section>

      <section className="dashboard-business-grid">
        <div className="panel section-card">
          <div className="block-header">
            <div>
              <span className="section-kicker">OPERACIONES</span>
              <h3>Rendimiento por cliente</h3>
            </div>
            <button className="refresh-btn" onClick={() => loadSummary()} disabled={loading}>
              {loading ? "Actualizando..." : "Actualizar"}
            </button>
          </div>

          {summary?.operation?.operations?.length ? (
            <div className="list-stack">
              {summary.operation.operations.map((item) => (
                <div className="dashboard-operation-row" key={item.operacion}>
                  <div>
                    <strong>{item.operacion}</strong>
                    <p>
                      {item.jornadas} jornadas · {item.paquetesEntregados} entregados
                    </p>
                  </div>
                  <div className="dashboard-operation-values">
                    <span>{item.paquetesAsignados > 0 ? `${item.cumplimiento}%` : "Sin datos"}</span>
                    <small>{item.conProblema} con problema</small>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="empty-text">Aún no hay datos de operación diaria.</p>
          )}
        </div>

        <div className="panel section-card">
          <div className="block-header">
            <div>
              <span className="section-kicker">CUELLO DE BOTELLA</span>
              <h3>Recruit — estado actual (acumulado)</h3>
            </div>
          </div>

          <div className="dashboard-funnel">
            <div><span>Total</span><strong>{summary?.recruit?.total ?? 0}</strong></div>
            <div><span>Nuevos</span><strong>{summary?.recruit?.new ?? 0}</strong></div>
            <div><span>Contactados</span><strong>{summary?.recruit?.contacted ?? 0}</strong></div>
            <div><span>Interesados</span><strong>{summary?.recruit?.interested ?? 0}</strong></div>
            <div><span>Documentos</span><strong>{summary?.recruit?.documentationPending ?? 0}</strong></div>
            <div><span>Aprobados</span><strong>{summary?.recruit?.approved ?? 0}</strong></div>
            <div><span>Convertidos</span><strong>{summary?.recruit?.converted ?? 0}</strong></div>
          </div>

          <div className="dashboard-recruit-operations">
            {(summary?.recruit?.byOperation || []).slice(0, 5).map((item) => (
              <div className="metric-row" key={item.operacion}>
                <div>
                  <h4>{item.operacion}</h4>
                  <p>Postulantes asociados</p>
                </div>
                <span className="row-value">{item.total}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="dashboard-business-grid">
        <div className="panel section-card">
          <div className="block-header">
            <div>
              <span className="section-kicker">CAUSA RAÍZ</span>
              <h3>Impacto operacional</h3>
            </div>
          </div>

          <div className="metric-list">
            <div className="metric-row">
              <div>
                <h4>Incidencias totales</h4>
                <p>Problemas estructurados en Control Tower.</p>
              </div>
              <span className="row-value">{summary?.incidents?.total ?? 0}</span>
            </div>
            <div className="metric-row">
              <div>
                <h4>Origen bodega</h4>
                <p>Incidencias cuyo origen se identificó en bodega.</p>
              </div>
              <span className="row-value">{summary?.incidents?.warehouse ?? 0}</span>
            </div>
            <div className="metric-row">
              <div>
                <h4>Paquetes afectados</h4>
                <p>Volumen impactado por incidencias registradas en el período.</p>
              </div>
              <span className="row-value">{summary?.incidents?.packagesAffected ?? 0}</span>
            </div>
          </div>
        </div>

        <div className="panel section-card">
          <div className="block-header">
            <div>
              <span className="section-kicker">INCIDENCIAS RECIENTES</span>
              <h3>Qué necesita atención · incidencias abiertas</h3>
              <button type="button" className="refresh-btn" onClick={onNavigateToIncidents}>Gestionar incidencias</button>
            </div>
          </div>

          <p className="ceo-priority-note">
            {summary?.incidents?.withoutRootCause ?? 0} abiertas sin causa raíz ·{" "}
            {summary?.incidents?.withoutOrigin ?? 0} sin origen determinado.
          </p>
          {summary?.incidents?.attention?.length ? (
            <div className="list-stack">
              {summary.incidents.attention.map((item) => (
                <div className="list-row" key={item._id}>
                  <div>
                    <strong>{item.operacion} · {item.tipo}</strong>
                    <p>{item.severidad} · {item.origen || "Origen no determinado"} · {item.estado}</p>
                  </div>
                  <span className="row-value">{item.impactoMinutos || 0} min</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="empty-text">Sin incidencias abiertas en este período.</p>
          )}
        </div>
      </section>
    </>
  );
}

export default DashboardPage;
