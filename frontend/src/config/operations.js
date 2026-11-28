// Operaciones conocidas. Los registros pueden incluir clientes nuevos sin
// necesidad de actualizar código ni perder filtros existentes.
export const KNOWN_OPERATIONS = [
  "Chilexpress",
  "Starken",
  "Brightcell",
  "Viña Concha y Toro",
];

export function operationsWithHistory(records = []) {
  return [...new Set([
    ...KNOWN_OPERATIONS,
    ...records.map((record) => record.operacion).filter(Boolean),
  ])].sort((a, b) => a.localeCompare(b, "es-CL"));
}
