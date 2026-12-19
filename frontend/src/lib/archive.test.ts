import assert from "node:assert/strict"
import { test } from "node:test"

import { optionLabel, pickable, visibleRows } from "./archive.ts"

const rows = [
  { id: 1, name: "Niche Zero", is_active: true },
  { id: 2, name: "Old Baratza", is_active: false },
  { id: 3, name: "Comandante", is_active: true },
]

test("visibleRows hides archived rows unless asked", () => {
  assert.deepEqual(visibleRows(rows, false)?.map((r) => r.id), [1, 3])
  // "Show archived" returns every row, archived ones included.
  assert.deepEqual(visibleRows(rows, true)?.map((r) => r.id), [1, 2, 3])
  // Still loading: nothing to filter.
  assert.equal(visibleRows(undefined, false), undefined)
})

test("pickable offers active rows plus the edited record's own archived value", () => {
  // A new brew: archived grinders are not offered.
  assert.deepEqual(pickable(rows).map((r) => r.id), [1, 3])
  assert.deepEqual(pickable(rows, null).map((r) => r.id), [1, 3])
  // Editing a brew made with the archived grinder: it stays pickable, in list order.
  assert.deepEqual(pickable(rows, 2).map((r) => r.id), [1, 2, 3])
  // Keeping an active id changes nothing.
  assert.deepEqual(pickable(rows, 1).map((r) => r.id), [1, 3])
  assert.deepEqual(pickable(undefined, 2), [])
})

test("optionLabel marks archived rows", () => {
  assert.equal(optionLabel(rows[0]), "Niche Zero")
  assert.equal(optionLabel(rows[1]), "Old Baratza (archived)")
})
