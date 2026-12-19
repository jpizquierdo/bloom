import type { BeanLotRead, BeanRead } from "@/client/types.gen"
import { z } from "zod"

/** A bag still in the freezer. Same rule as `in_freezer` in bloom/repositories/beans.py. */
export function isFrozen(lot: BeanLotRead): boolean {
  return !lot.is_finished && Boolean(lot.freeze_date) && !lot.unfreeze_date
}

/** A bag code as Bloom generates it; same alphabet as bloom/domain/freezing.py. */
export const BAG_CODE_PATTERN = /^[abcdefghjkmnpqrstuvwxyz23456789]{6}$/i

/** Rendered as a link, so it must be absolute: "nomad.es" alone would resolve inside Bloom. */
export const websiteSchema = z.union([
  z.literal(""),
  z
    .url({ protocol: /^https?$/, error: "Enter a web address starting with http:// or https://" })
    // The browser's URL parser allows a space in the path; the API does not.
    .regex(/^\S+$/, "Remove the spaces from the web address"),
])

export const PROCESSES = [
  "washed",
  "natural",
  "honey",
  "anaerobic",
  "carbonic_maceration",
  "other",
] as const

export const ROAST_LEVELS = ["light", "medium_light", "medium", "medium_dark", "dark"] as const

export const ROAST_TYPES = ["filter", "espresso", "omni", "unknown"] as const

export const BLENDS = ["single_origin", "blend", "unknown"] as const

export const FREEZING_STORAGE_TYPES = [
  "unknown",
  "coffee_bag",
  "coffee_jar",
  "zip_lock",
  "vacuum_sealed",
  "tube",
] as const

export const BREW_CATEGORIES = ["espresso", "pourover", "immersion", "moka"] as const

export const EQUIPMENT_TYPES = ["grinder", "espresso_machine", "kettle", "other"] as const

export const TASTING_SCORES = [
  "aroma",
  "acidity",
  "sweetness",
  "body",
  "bitterness",
  "aftertaste",
  "overall",
] as const

export type TastingScore = (typeof TASTING_SCORES)[number]

export function beanLabel(bean: BeanRead): string {
  return `${bean.name} — ${bean.roaster.name}`
}

function foldName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase()
}

/**
 * A bean is a duplicate of another when the same roaster already has that name. This only
 * warns before submitting: the API runs the same check (case-folded in the database) and
 * is what actually refuses, with 409.
 */
export function findDuplicateBean(
  beans: BeanRead[],
  { name, roaster, excludeId }: { name: string; roaster: string; excludeId?: number },
): BeanRead | undefined {
  const wantedName = foldName(name)
  const wantedRoaster = foldName(roaster)
  if (!wantedName || !wantedRoaster) return undefined
  return beans.find(
    (bean) =>
      bean.id !== excludeId &&
      foldName(bean.name) === wantedName &&
      foldName(bean.roaster.name) === wantedRoaster,
  )
}

/**
 * The API returns a band per metric ("below" / "within" / "above") against the control-chart
 * targets in docs/ARCHITECTURE.md; we only choose how to paint it.
 */
export type Band = "below" | "within" | "above"

export const BAND_VARIANT: Record<Band, "default" | "secondary" | "destructive" | "outline"> = {
  within: "default",
  below: "secondary",
  above: "destructive",
}

export const BAND_LABEL: Record<Band, string> = {
  below: "Under",
  within: "On target",
  above: "Over",
}
