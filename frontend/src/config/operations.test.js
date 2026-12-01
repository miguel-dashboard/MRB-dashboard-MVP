import assert from "node:assert/strict";
import { test } from "node:test";
import { operationsWithHistory } from "./operations.js";

test("filtra clientes conocidos y detecta nuevos sin duplicar registros", () => {
  const values = operationsWithHistory([
    {operacion:"Brightcell"},
    {operacion:"Nuevo cliente"},
    {operacion:"Starken - Hub Las Condes"},
    {operacion:"Nuevo cliente"},
    {operacion:""},
  ]);
  for (const name of ["Chilexpress","Starken","Brightcell","Viña Concha y Toro","Nuevo cliente","Starken - Hub Las Condes"]) {
    assert.ok(values.includes(name), name);
  }
  assert.equal(values.filter(name=>name==="Nuevo cliente").length,1);
});
