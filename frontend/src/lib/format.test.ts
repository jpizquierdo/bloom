import assert from "node:assert/strict"
import { test } from "node:test"

import {
  formatDate,
  formatNumber,
  formatSeconds,
  patchBody,
  stripEmpty,
  toDateTimeLocal,
} from "./format.ts"

// West of UTC, so the date-only case fails if "YYYY-MM-DD" is parsed as UTC midnight,
// wherever the tests run. Node applies a TZ change at runtime.
process.env.TZ = "America/New_York"

test("formatDate keeps a date-only value on its own day", () => {
  assert.equal(formatDate("2026-03-01"), new Date(2026, 2, 1).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }))
})

test("formatDate formats a full timestamp in local time", () => {
  const value = "2026-03-01T12:00:00Z"
  assert.equal(
    formatDate(value),
    new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }),
  )
})

test("formatDate shows a dash for empty or invalid input", () => {
  assert.equal(formatDate(null), "—")
  assert.equal(formatDate(""), "—")
  assert.equal(formatDate("not a date"), "—")
})

// patchBody builds every PATCH body: an empty *clearable* field (nullable column) must become
// an explicit null so the API clears it; any other empty field must be left out, because the
// API answers 422 to a null on a NOT NULL column (bloom/schemas/common.py:reject_null).
test("patchBody sends null to clear an empty clearable field", () => {
  assert.deepEqual(patchBody({ name: "Nomad", city: "" }, ["city"]), { name: "Nomad", city: null })
  assert.deepEqual(patchBody({ city: undefined }, ["city"]), { city: null })
  assert.deepEqual(patchBody({ city: null }, ["city"]), { city: null })
})

test("patchBody omits an empty field that is not clearable", () => {
  assert.deepEqual(patchBody({ name: "", city: "Barcelona" }, ["city"]), { city: "Barcelona" })
})

test("patchBody keeps falsy values that are not empty", () => {
  // 0, false and [] are real values: an unticked "finished" box or "no descriptors".
  assert.deepEqual(patchBody({ price: 0, is_finished: false, descriptors: [] }, []), {
    price: 0,
    is_finished: false,
    descriptors: [],
  })
})

test("stripEmpty drops empty values and keeps real ones", () => {
  assert.deepEqual(stripEmpty({ name: "V60", notes: "", ratio: undefined, owner: null, dose: 0 }), {
    name: "V60",
    dose: 0,
  })
})

test("formatSeconds reads like a timer", () => {
  assert.equal(formatSeconds(0), "0:00")
  assert.equal(formatSeconds(65), "1:05")
  assert.equal(formatSeconds(null), "—")
})

// Editing a brew fills a datetime-local input with toDateTimeLocal(brewed_at) and saves
// new Date(input).toISOString(). Opening and saving without touching it must not move the brew.
test("toDateTimeLocal round-trips a brew time through the edit form", () => {
  for (const brewedAt of ["2026-03-01T07:30:00.000Z", "2026-07-15T23:45:00.000Z"]) {
    const input = toDateTimeLocal(brewedAt)
    assert.match(input, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    assert.equal(new Date(input).toISOString(), brewedAt)
  }
  // Shown in local time: 07:30 UTC is 02:30 in New York (EST).
  assert.equal(toDateTimeLocal("2026-03-01T07:30:00Z"), "2026-03-01T02:30")
  assert.equal(toDateTimeLocal(null), "")
})

test("formatNumber trims the zeros of numeric strings from the API", () => {
  assert.equal(formatNumber("18.50"), "18.5")
  assert.equal(formatNumber("120.00", 2), "120")
  assert.equal(formatNumber("1.35", 2), "1.35")
  assert.equal(formatNumber(null), "—")
  assert.equal(formatNumber("n/a"), "—")
})
