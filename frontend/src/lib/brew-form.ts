import type { BrewRead, RecipeRead } from "@/client/types.gen"
import {
  brewingNotesSchema,
  bloomWithinBrewTime,
  preparationFieldSchema,
  tdsSchema,
} from "@/lib/brewing-validation"
import { z } from "zod"

export const brewSchema = z.object({
  bean_id: z.string().min(1, "Pick a bean"),
  lot_id: z.string(),
  ...preparationFieldSchema,
  tds_percent: tdsSchema,
  brewed_at: z.string(),
  notes: brewingNotesSchema,
}).refine(...bloomWithinBrewTime)

export type BrewFormValues = z.infer<typeof brewSchema>

// Nullable columns: on edit, clearing one sends an explicit null (see patchBody). brewed_at is
// NOT NULL (server default now()), so it is omitted when blank, never nulled.
export const CLEARABLE = [
  "lot_id",
  "grinder_id",
  "yield_grams",
  "water_grams",
  "grind_setting",
  "water_temp_celsius",
  "brew_time_seconds",
  "bloom_seconds",
  "tds_percent",
  "notes",
] as const

export const EMPTY_BREW: BrewFormValues = {
  bean_id: "",
  lot_id: "",
  method_id: "",
  grinder_id: "",
  dose_grams: "",
  yield_grams: "",
  water_grams: "",
  grind_setting: "",
  water_temp_celsius: "",
  brew_time_seconds: "",
  bloom_seconds: "",
  tds_percent: "",
  brewed_at: "",
  notes: "",
}

/** The values a new brew copies from a recipe or an earlier brew, and an edit starts from. */
export function preparationValues(source: BrewRead | RecipeRead): BrewFormValues {
  return {
    ...EMPTY_BREW,
    bean_id: String(source.bean_id),
    method_id: String(source.method_id),
    grinder_id: source.grinder_id ? String(source.grinder_id) : "",
    dose_grams: source.dose_grams,
    yield_grams: source.yield_grams ?? "",
    water_grams: source.water_grams ?? "",
    grind_setting: source.grind_setting ?? "",
    water_temp_celsius: source.water_temp_celsius ?? "",
    brew_time_seconds: source.brew_time_seconds?.toString() ?? "",
    bloom_seconds: source.bloom_seconds?.toString() ?? "",
  }
}

/** The optional part of the request; an empty field is undefined or "". */
export function brewMeasures(values: BrewFormValues) {
  return {
    lot_id: values.lot_id === "" ? undefined : Number(values.lot_id),
    grinder_id: values.grinder_id === "" ? undefined : Number(values.grinder_id),
    yield_grams: values.yield_grams === "" ? undefined : Number(values.yield_grams),
    water_grams: values.water_grams === "" ? undefined : Number(values.water_grams),
    water_temp_celsius:
      values.water_temp_celsius === "" ? undefined : Number(values.water_temp_celsius),
    brew_time_seconds:
      values.brew_time_seconds === "" ? undefined : Number(values.brew_time_seconds),
    bloom_seconds: values.bloom_seconds === "" ? undefined : Number(values.bloom_seconds),
    tds_percent: values.tds_percent === "" ? undefined : Number(values.tds_percent),
    brewed_at: values.brewed_at === "" ? undefined : new Date(values.brewed_at).toISOString(),
    grind_setting: values.grind_setting,
    notes: values.notes,
  }
}
