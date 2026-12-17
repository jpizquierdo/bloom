import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import {
  MAX_BREW_TIME_SECONDS,
  MAX_BREWING_MASS_GRAMS,
  MAX_BREWING_NOTES_LENGTH,
  MAX_GRIND_SETTING_LENGTH,
  MAX_RECIPE_NAME_LENGTH,
  MAX_TDS_PERCENT,
  MAX_WATER_TEMP_CELSIUS,
} from "./brewing-validation.ts"
import {
  BAG_CODE_PATTERN,
  BLENDS,
  BREW_CATEGORIES,
  EQUIPMENT_TYPES,
  FREEZING_STORAGE_TYPES,
  PROCESSES,
  ROAST_LEVELS,
  ROAST_TYPES,
  TASTING_SCORES,
} from "./domain.ts"

// The frontend keeps its own copies of the API's enums and limits (select options, form
// validation). These tests read the committed openapi.json, which CI regenerates from the
// backend, so a change on either side that the other misses fails here instead of in a
// user's form (an option the API refuses, or a limit the form lets through to a 422).

type Property = {
  type?: string
  enum?: string[]
  maximum?: number
  minimum?: number
  maxLength?: number
  anyOf?: Property[]
}

const repo = new URL("../../../", import.meta.url)
const schemas: Record<string, { properties: Record<string, Property> }> = JSON.parse(
  readFileSync(new URL("openapi.json", repo), "utf8"),
).components.schemas

/** The property's non-null variant: `X | None` fields are an `anyOf` with `null`. */
function property(schema: string, name: string): Property {
  const prop = schemas[schema]?.properties[name]
  assert.ok(prop, `${schema}.${name} is missing from openapi.json`)
  const variants = (prop.anyOf ?? [prop]).filter((variant) => variant.type !== "null")
  // Decimal fields also accept a numeric string; the number variant holds the bounds.
  return variants.find((variant) => variant.type === "number" || variant.type === "integer") ?? variants[0]
}

test("select options match the API enums", () => {
  const cases: [readonly string[], string, string][] = [
    [PROCESSES, "BeanCreate", "process"],
    [ROAST_LEVELS, "BeanCreate", "roast_level"],
    [ROAST_TYPES, "BeanCreate", "roast_type"],
    [BLENDS, "BeanCreate", "blend"],
    [FREEZING_STORAGE_TYPES, "BeanLotCreate", "freezing_storage_type"],
    [BREW_CATEGORIES, "BrewMethodCreate", "category"],
    [EQUIPMENT_TYPES, "EquipmentCreate", "type"],
  ]
  for (const [options, schema, name] of cases) {
    // Same values in the same order: the order is how the options are listed in the UI.
    assert.deepEqual([...options], property(schema, name).enum, `${schema}.${name}`)
  }
})

test("tasting scores are the API's 1–5 fields", () => {
  const scores = Object.keys(schemas.TastingCreate.properties).filter(
    (name) => property("TastingCreate", name).type === "integer",
  )
  assert.deepEqual([...TASTING_SCORES].sort(), scores.sort())
  for (const score of TASTING_SCORES) {
    // StarRating draws five stars; 0 in the form means unrated and is sent as null.
    assert.equal(property("TastingCreate", score).minimum, 1, score)
    assert.equal(property("TastingCreate", score).maximum, 5, score)
  }
})

test("form limits match the API limits", () => {
  assert.equal(property("BrewCreate", "dose_grams").maximum, MAX_BREWING_MASS_GRAMS)
  assert.equal(property("BrewCreate", "yield_grams").maximum, MAX_BREWING_MASS_GRAMS)
  assert.equal(property("BrewCreate", "water_grams").maximum, MAX_BREWING_MASS_GRAMS)
  assert.equal(property("BrewCreate", "water_temp_celsius").maximum, MAX_WATER_TEMP_CELSIUS)
  assert.equal(property("BrewCreate", "tds_percent").maximum, MAX_TDS_PERCENT)
  assert.equal(property("BrewCreate", "brew_time_seconds").maximum, MAX_BREW_TIME_SECONDS)
  assert.equal(property("BrewCreate", "bloom_seconds").maximum, MAX_BREW_TIME_SECONDS)
  assert.equal(property("BrewCreate", "grind_setting").maxLength, MAX_GRIND_SETTING_LENGTH)
  assert.equal(property("BrewCreate", "notes").maxLength, MAX_BREWING_NOTES_LENGTH)
  assert.equal(property("RecipeCreate", "name").maxLength, MAX_RECIPE_NAME_LENGTH)
})

test("bag code pattern accepts exactly the codes the backend generates", () => {
  // bloom/domain/freezing.py is the generator; openapi.json does not carry its alphabet.
  const source = readFileSync(new URL("bloom/domain/freezing.py", repo), "utf8")
  const alphabet = source.match(/FROZEN_CODE_ALPHABET = "([^"]+)"/)?.[1]
  const length = Number(source.match(/FROZEN_CODE_LENGTH = (\d+)/)?.[1])
  assert.ok(alphabet && length, "FROZEN_CODE_ALPHABET / FROZEN_CODE_LENGTH not found")

  for (const char of alphabet) {
    assert.match(char.repeat(length), BAG_CODE_PATTERN, `generated character ${char}`)
  }
  for (const char of "abcdefghijklmnopqrstuvwxyz0123456789") {
    if (!alphabet.includes(char)) assert.doesNotMatch(char.repeat(length), BAG_CODE_PATTERN, char)
  }
  assert.doesNotMatch(alphabet[0].repeat(length - 1), BAG_CODE_PATTERN, "too short")
  assert.doesNotMatch(alphabet[0].repeat(length + 1), BAG_CODE_PATTERN, "too long")
})
