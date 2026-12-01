# MR&B Control Tower — Cierre controlado del MVP interno

Estado: **rama candidata; no desplegar ni fusionar sin QA local**.  
Rama: `release/control-tower-mvp-candidate` / PR #28.

## Cambios funcionales incluidos
1. Dashboard CEO: períodos Hoy, Mes actual y Rango personalizado (días de Chile), timestamp de actualización y claridad del ámbito de cada KPI.
2. Incidencias: cola de casos abiertos priorizados por severidad, críticas abiertas, métricas de problemas sin causa raíz y acceso al módulo.
3. Flota: formularios de alta/edición de choferes y vehículos, activar/desactivar conservando registros históricos.
4. Entregas: crear, editar, filtrar y eliminar con confirmación; esta eliminación es definitiva en el MVP privado.
5. Operaciones: captura y filtros para clientes existentes y nuevos; incorpora Brightcell y Viña Concha y Toro.
6. Fallos de API: mensajes de error, reintento y sin KPIs cero presentados como operación normal.
7. Fechas mensuales Starken: límites calendario UTC coherentes con los registros.

## Entorno de QA (Windows / PowerShell)
**No** probar en la base de datos productiva. **No** subir el archivo `.env` ni compartir contraseñas.

1. En tu copia local del repositorio, confirma que no tienes cambios sin guardar: `git status`. Guarda cualquier trabajo local primero.
2. Descarga las ramas remotas: `git fetch origin`.
3. Crea una rama local independiente para QA:  
   `git switch --track origin/release/control-tower-mvp-candidate`  
   Si Git indica que ya existe localmente, usa `git switch release/control-tower-mvp-candidate`.
4. Instala dependencias desde la raíz: `npm ci --prefix backend` y `npm ci --prefix frontend`.
5. Abre PowerShell en la raíz del proyecto. Antes de levantar backend, establece **solo para esta terminal** la base temporal:
   ```powershell
   $env:MONGODB_URI="mongodb://127.0.0.1:27017/mrb_control_tower_qa"
   $env:NODE_ENV="development"
   Remove-Item Env:INTERNAL_API_TOKEN -ErrorAction SilentlyContinue
   npm run dev --prefix backend
   ```
   **Advertencia**: estas variables gobiernan el proceso Node levantado desde esa terminal. No reutilices datos reales ni combines este test con el backend operativo.
6. En otra PowerShell de la misma carpeta: `npm run dev --prefix frontend`. Abre `http://localhost:5173`.
7. Detén ambos procesos con Ctrl+C al terminar.

## Prueba de aceptación operativa con registros ficticios
- [ ] Dashboard: Hoy vs Mes cambian las jornadas correctamente; Rango incluye fecha inicial y final. Muestra «Sin datos» si no hay paquetes asignados.
- [ ] Dashboard: distingue datos de **flota y Recruit actuales** de métricas operativas por período; Starken indica mes actual.
- [ ] Incidencias: registra una crítica abierta y una crítica resuelta en el mismo período. Solo la abierta aparece entre las críticas prioritarias del CEO.
- [ ] Incidencias: registra una incidencia sin causa raíz y comprueba el contador; botón «Gestionar incidencias» abre el módulo.
- [ ] Entregas: registrar cliente/comuna/dirección, editar estado, buscar, filtrar, recargar y eliminar **solo un registro ficticio** tras confirmar.
- [ ] Choferes: registrar, editar, desactivar y reactivar; comprobar que el registro nunca desaparece de «Todos».
- [ ] Vehículos: registrar, editar, desactivar y reactivar; duplicado de patente es rechazado.
- [ ] Operación diaria: registrar una jornada ficticia de Brightcell y otra de Viña Concha y Toro. Filtrar por operación.
- [ ] Incidencias/Recruit: comprobar que aparecen operaciones de registros reales o ficticios sin tocar producción.
- [ ] Backend caído: Dashboard muestra un error/reintento, no cifras inventadas; al restaurar conexión recupera.
- [ ] Abrir el frontend en ventana estrecha/móvil y verificar formularios, tarjetas, navegación sin cortes.
- [ ] Recargar la página y verificar persistencia solo en base QA.

## Qué NO significa «terminado» todavía
- No es SaaS listo para clientes: faltan autenticación por usuario, roles, aislamiento de datos por empresa, auditoría, backups probados y publicación segura HTTPS.
- El botón Eliminar entrega borra permanentemente: antes de uso multiusuario se requieren controles de permisos, auditoría y preferiblemente archivado reversible.
- No hay datos reales conectados a n8n ni notificaciones de WhatsApp automatizadas.
- Recruit V3 mantiene PRs independientes (#14, #16, #18): no se integra automáticamente en esta rama candidata.
- La vista antigua de dashboard dentro de `App.jsx` permanece como código no utilizado; retirarla requiere PR separado y pruebas.

## Definition of done del MVP interno
CI verde + checklist de QA local completado + revisión del diff + fusión a rama de trabajo `codex/analyze-repository-structure-and-flow` + `git pull` local y segunda validación con base QA. `main` y producción quedan fuera del alcance de la aceptación inicial.
