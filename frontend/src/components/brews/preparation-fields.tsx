import {
  brewMethodsListBrewMethodsOptions,
  grindersListGrindersOptions,
} from "@/client/@tanstack/react-query.gen"
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { optionLabel, pickable } from "@/lib/archive"
import {
  MAX_BREW_TIME_SECONDS,
  MAX_BREWING_MASS_GRAMS,
  MAX_GRIND_SETTING_LENGTH,
  MAX_WATER_TEMP_CELSIUS,
  type PreparationFormValues,
} from "@/lib/brewing-validation"
import { useQuery } from "@tanstack/react-query"
import { useEffect } from "react"
import { useFormContext, useWatch } from "react-hook-form"

type FormValues = PreparationFormValues & { tds_percent: string }

interface NumberFieldProps {
  name: Exclude<keyof FormValues, "method_id" | "grinder_id" | "grind_setting">
  label: string
  max: number
  placeholder: string
  /** Omit for whole numbers. */
  step?: string
  description?: string
}

export function NumberField({ name, label, description, step, ...input }: NumberFieldProps) {
  const form = useFormContext<FormValues>()
  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input
              type="number"
              inputMode={step ? "decimal" : "numeric"}
              min={0}
              step={step}
              {...input}
              {...field}
            />
          </FormControl>
          {description ? <FormDescription>{description}</FormDescription> : null}
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

export function DoseField() {
  return (
    <NumberField
      name="dose_grams"
      label="Dose (g)"
      max={MAX_BREWING_MASS_GRAMS}
      step="0.1"
      placeholder="18.0"
    />
  )
}

export function YieldField({ description }: { description?: string }) {
  return (
    <NumberField
      name="yield_grams"
      label="Yield (g)"
      max={MAX_BREWING_MASS_GRAMS}
      step="0.1"
      placeholder="36.0"
      description={description}
    />
  )
}

export function WaterField({ description }: { description?: string }) {
  return (
    <NumberField
      name="water_grams"
      label="Water (g)"
      max={MAX_BREWING_MASS_GRAMS}
      step="0.1"
      placeholder="300"
      description={description}
    />
  )
}

export function WaterTempField() {
  return (
    <NumberField
      name="water_temp_celsius"
      label="Water temp (°C)"
      max={MAX_WATER_TEMP_CELSIUS}
      step="0.1"
      placeholder="93.0"
    />
  )
}

export function BrewTimeField() {
  return (
    <NumberField
      name="brew_time_seconds"
      label="Brew time (s)"
      max={MAX_BREW_TIME_SECONDS}
      placeholder="28"
    />
  )
}

export function BloomField() {
  return (
    <NumberField
      name="bloom_seconds"
      label="Bloom / pre-infusion (s)"
      max={MAX_BREW_TIME_SECONDS}
      placeholder="45"
      description="Part of the brew time."
    />
  )
}

export function GrindSettingField() {
  const form = useFormContext<FormValues>()
  return (
    <FormField
      control={form.control}
      name="grind_setting"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Grind setting</FormLabel>
          <FormControl>
            <Input maxLength={MAX_GRIND_SETTING_LENGTH} placeholder="2.5" {...field} />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

interface MethodFieldProps {
  disabled?: boolean
  description?: string
  /** The method of the record being edited stays pickable even when archived. */
  keepId?: number
}

export function MethodField({ disabled = false, description, keepId }: MethodFieldProps) {
  const form = useFormContext<FormValues>()
  const { data: methods } = useQuery(brewMethodsListBrewMethodsOptions())
  useDropArchived("method_id", methods, keepId, !disabled)

  return (
    <FormField
      control={form.control}
      name="method_id"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Method</FormLabel>
          <Select value={field.value} onValueChange={field.onChange} disabled={disabled}>
            <FormControl>
              <SelectTrigger className="w-full min-w-0">
                <SelectValue placeholder="Select a method" />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              {pickable(methods, keepId).map((method) => (
                <SelectItem key={method.id} value={String(method.id)}>
                  {optionLabel(method)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {description ? <FormDescription>{description}</FormDescription> : null}
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

/** `keepId`: the grinder of the record being edited stays pickable even when archived. */
export function GrinderField({ keepId }: { keepId?: number | null }) {
  const form = useFormContext<FormValues>()
  const { data: grinders } = useQuery(grindersListGrindersOptions())
  useDropArchived("grinder_id", grinders, keepId)

  return (
    <FormField
      control={form.control}
      name="grinder_id"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Grinder</FormLabel>
          <Select
            value={field.value === "" ? "none" : field.value}
            onValueChange={(value) => field.onChange(value === "none" ? "" : value)}
          >
            <FormControl>
              <SelectTrigger className="w-full min-w-0">
                <SelectValue placeholder="Select a grinder" />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              <SelectItem value="none">No grinder</SelectItem>
              {pickable(grinders, keepId).map((grinder) => (
                <SelectItem key={grinder.id} value={String(grinder.id)}>
                  {optionLabel(grinder)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

/**
 * A copied value ("brew again", a recipe) can point at an archived row: drop it rather than
 * submit what the API rejects. A disabled method can't be changed, so the API's 422 explains it.
 */
function useDropArchived(
  name: "method_id" | "grinder_id",
  rows: { id: number; is_active: boolean }[] | undefined,
  keepId: number | null | undefined,
  enabled = true,
) {
  const form = useFormContext<FormValues>()
  const value = useWatch({ control: form.control, name })
  useEffect(() => {
    if (!enabled || !rows || value === "") return
    if (!pickable(rows, keepId).some((row) => String(row.id) === value)) form.setValue(name, "")
  }, [enabled, rows, value, keepId, name, form])
}

interface PreparationFieldsProps {
  methodDisabled?: boolean
  methodDescription?: string
  /** The record being edited: its own method and grinder stay pickable even when archived. */
  keep?: { method_id: number; grinder_id?: number | null } | null
}

/** Every preparation field, for the dialogs that edit a brew or a recipe. */
export function PreparationFields({
  methodDisabled,
  methodDescription,
  keep,
}: PreparationFieldsProps) {
  return (
    <>
      <MethodField
        disabled={methodDisabled}
        description={methodDescription}
        keepId={keep?.method_id}
      />
      <DoseField />
      <YieldField description="Beverage in the cup." />
      <WaterField description="Pour-over, immersion and moka brews." />
      <GrinderField keepId={keep?.grinder_id} />
      <GrindSettingField />
      <WaterTempField />
      <BrewTimeField />
      <BloomField />
    </>
  )
}
