import assert from "node:assert/strict"
import { test } from "node:test"

import { formatDate } from "./format.ts"

// Run under a zone west of UTC (CI sets TZ=America/New_York) so the date-only case
// would fail if "YYYY-MM-DD" were parsed as UTC midnight.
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
