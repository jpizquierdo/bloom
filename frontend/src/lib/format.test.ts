import assert from "node:assert/strict"
import { test } from "node:test"

import { formatDate, formatSeconds, patchBody, stripEmpty } from "./format.ts"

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
