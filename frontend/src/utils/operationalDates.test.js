import assert from "node:assert/strict";
import { test } from "node:test";
import { displayStoredDay, storedDayKey, todayInChile } from "./operationalDates.js";

test("respeta días calendario almacenados en Mongo UTC", () => {
  assert.equal(storedDayKey("2026-11-28T00:00:00.000Z"), "2026-11-28");
  assert.equal(displayStoredDay("2026-11-28T00:00:00.000Z"), "28/11/2026");
  assert.equal(displayStoredDay(""), "Sin fecha");
});

test("hoy es la fecha de Chile, aunque UTC ya cambió de día", () => {
  assert.equal(todayInChile("2026-11-01T02:30:00.000Z"), "2026-10-31");
  assert.equal(todayInChile("2026-11-01T04:00:00.000Z"), "2026-11-01");
});
