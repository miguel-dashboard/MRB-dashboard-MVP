import { useEffect, useState } from "react";
import App from "./App";

export default function SessionGate() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    let version = 0;
    const refresh = async () => {
      const request = ++version;
      try {
        const response = await fetch("/api/session", { cache: "no-store" });
        const current = response.ok ? await response.json() : null;
        if (active && request === version) setSession(current);
      } catch {
        if (active && request === version) setSession(null);
      } finally {
        if (active && request === version) setLoading(false);
      }
    };
    const visibility = () => {
      if (document.hidden) {
        version++;
        setSession(null);
        setLoading(true);
      } else refresh();
    };
    const storage = event => {
      if (event.key === "mrb-logout") {
        version++;
        setSession(null);
      }
    };
    refresh();
    window.addEventListener("pageshow", refresh);
    window.addEventListener("storage", storage);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("storage", storage);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    const timeout = setTimeout(() => setSession(null), Math.max(0, session.expiresAt - Date.now()));
    return () => clearTimeout(timeout);
  }, [session]);

  async function login(event) {
    event.preventDefault();
    const credentials = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const response = await fetch("/api/session/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credentials),
      });
      if (response.ok) return window.location.replace("/panel");
      setMessage(response.status === 429 ? "Demasiados intentos. Inténtalo más tarde." : "No se pudo iniciar sesión.");
    } catch {
      setMessage("No se pudo iniciar sesión.");
    }
  }
  async function logout() {
    try {
      const response = await fetch("/api/session/logout", { method: "POST" });
      if (!response.ok && response.status !== 401) throw new Error();
      setSession(null);
      localStorage.setItem("mrb-logout", String(Date.now()));
      window.location.replace("/login");
    } catch {
      setMessage("No se pudo confirmar el cierre de sesión. Vuelve a intentarlo.");
    }
  }
  if (loading) return <main>Cargando sesión…</main>;
  if (session) return <><App role={session.role} onLogout={logout} />{message && <p role="alert">{message}</p>}</>;
  return <main><form onSubmit={login}>
    <h1>Ingresar a Control Tower</h1>
    <label>Usuario <input name="username" autoComplete="username" required /></label>
    <label>Contraseña <input name="password" type="password" autoComplete="current-password" required /></label>
    <button>Iniciar sesión</button>
    {message && <p role="alert">{message}</p>}
  </form></main>;
}
