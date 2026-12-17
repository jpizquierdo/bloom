import assert from "node:assert/strict"
import { test } from "node:test"

import type { BeanLotRead, BeanRead } from "@/client/types.gen"

import { findDuplicateBean, isFrozen, websiteSchema } from "./domain.ts"

// Only the fields these helpers read; the rest of the API shape is irrelevant here.
const lot = (fields: Partial<BeanLotRead>) =>
  ({ is_finished: false, freeze_date: null, unfreeze_date: null, ...fields }) as BeanLotRead
const bean = (id: number, name: string, roaster: string) =>
  ({ id, name, roaster: { name: roaster } }) as BeanRead

// isFrozen mirrors `in_freezer` in bloom/repositories/beans.py. It decides the "Frozen" badge,
// whether a lot can be frozen again, and which lot a new brew defaults to.
test("isFrozen: a bag frozen and not yet taken out", () => {
  assert.equal(isFrozen(lot({ freeze_date: "2026-03-01" })), true)
})

test("isFrozen: not frozen, thawed or finished bags are not in the freezer", () => {
  assert.equal(isFrozen(lot({})), false, "never frozen")
  assert.equal(isFrozen(lot({ freeze_date: "2026-03-01", unfreeze_date: "2026-04-01" })), false, "thawed")
  assert.equal(isFrozen(lot({ freeze_date: "2026-03-01", is_finished: true })), false, "finished")
})

// findDuplicateBean warns before creating a bean the API would refuse with 409: same name at
// the same roaster, compared case- and space-insensitively like the database does.
const beans = [bean(1, "Guji Natural", "Nomad Coffee"), bean(2, "Guji Natural", "Right Side")]

test("findDuplicateBean ignores case and extra spaces in both names", () => {
  assert.equal(findDuplicateBean(beans, { name: "  guji   NATURAL ", roaster: "nomad  coffee" })?.id, 1)
})

test("findDuplicateBean only matches the same roaster", () => {
  assert.equal(findDuplicateBean(beans, { name: "Guji Natural", roaster: "Akaya" }), undefined)
  assert.equal(findDuplicateBean(beans, { name: "Guji Natural", roaster: "Right Side" })?.id, 2)
})

test("findDuplicateBean does not flag the bean being edited", () => {
  assert.equal(
    findDuplicateBean(beans, { name: "Guji Natural", roaster: "Nomad Coffee", excludeId: 1 }),
    undefined,
  )
})

test("findDuplicateBean stays quiet until both names are filled in", () => {
  assert.equal(findDuplicateBean(beans, { name: "Guji Natural", roaster: " " }), undefined)
  assert.equal(findDuplicateBean(beans, { name: "", roaster: "Nomad Coffee" }), undefined)
})

// websiteSchema matches the API rule (bloom/schemas/common.py): empty, or an http(s) address
// without spaces. The value is rendered as a link.
test("websiteSchema accepts empty and http(s) addresses", () => {
  for (const value of ["", "https://nomadcoffee.es", "http://nomadcoffee.es/guji?lot=2"]) {
    assert.equal(websiteSchema.safeParse(value).success, true, value)
  }
})

test("websiteSchema rejects relative, non-web and spaced addresses", () => {
  for (const value of ["nomadcoffee.es", "javascript:alert(1)", "data:text/html,x", "https://nomad.es/guji natural"]) {
    assert.equal(websiteSchema.safeParse(value).success, false, value)
  }
})
