import assert from "node:assert/strict"
import { test } from "node:test"
import { z } from "zod"

import {
  MAX_BREWING_MASS_GRAMS,
  bloomWithinBrewTime,
  preparationFieldSchema,
  recipeNameSchema,
  tdsSchema,
} from "./brewing-validation.ts"

// The brew and recipe forms build their schema like this; form inputs are strings, "" = unset.
const schema = z.object(preparationFieldSchema).refine(...bloomWithinBrewTime)
const filled = {
  method_id: "1",
  grinder_id: "",
  dose_grams: "15",
  yield_grams: "",
  water_grams: "",
  grind_setting: "",
  water_temp_celsius: "",
  brew_time_seconds: "",
  bloom_seconds: "",
}
const errorsFor = (values: Partial<typeof filled>) => {
  const result = schema.safeParse({ ...filled, ...values })
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."))
}

test("a brew needs only a method and a dose", () => {
  assert.deepEqual(errorsFor({}), [])
  assert.deepEqual(errorsFor({ method_id: "" }), ["method_id"])
  assert.deepEqual(errorsFor({ dose_grams: "" }), ["dose_grams"])
})

test("masses must be above 0 and within the API maximum", () => {
  assert.deepEqual(errorsFor({ dose_grams: "0" }), ["dose_grams"])
  assert.deepEqual(errorsFor({ dose_grams: String(MAX_BREWING_MASS_GRAMS) }), [])
  assert.deepEqual(errorsFor({ water_grams: "10000" }), ["water_grams"])
  assert.deepEqual(errorsFor({ yield_grams: "abc" }), ["yield_grams"])
})

test("water at 0 °C is allowed, below is not", () => {
  assert.deepEqual(errorsFor({ water_temp_celsius: "0" }), [])
  assert.deepEqual(errorsFor({ water_temp_celsius: "-1" }), ["water_temp_celsius"])
})

test("times are whole seconds", () => {
  assert.deepEqual(errorsFor({ brew_time_seconds: "150" }), [])
  assert.deepEqual(errorsFor({ brew_time_seconds: "150.5" }), ["brew_time_seconds"])
  assert.deepEqual(errorsFor({ bloom_seconds: "0" }), ["bloom_seconds"])
})

test("the bloom cannot outlast the brew, and is free when either is unset", () => {
  assert.deepEqual(errorsFor({ brew_time_seconds: "150", bloom_seconds: "30" }), [])
  assert.deepEqual(errorsFor({ brew_time_seconds: "150", bloom_seconds: "150" }), [])
  assert.deepEqual(errorsFor({ brew_time_seconds: "30", bloom_seconds: "45" }), ["bloom_seconds"])
  assert.deepEqual(errorsFor({ bloom_seconds: "45" }), [])
})

test("TDS is optional and within 0–99.99", () => {
  assert.equal(tdsSchema.safeParse("").success, true)
  assert.equal(tdsSchema.safeParse("1.35").success, true)
  assert.equal(tdsSchema.safeParse("100").success, false)
})

test("a recipe name is trimmed and cannot be blank", () => {
  assert.equal(recipeNameSchema.parse("  Morning V60 "), "Morning V60")
  assert.equal(recipeNameSchema.safeParse("   ").success, false)
})
