import { lotsListLotsOptions } from "@/client/@tanstack/react-query.gen"
import type { BeanLotRead, BeanRead } from "@/client/types.gen"
import { NumberField } from "@/components/brews/preparation-fields"
import { Combobox } from "@/components/data/combobox"
import { Checkbox } from "@/components/ui/checkbox"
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
import { Textarea } from "@/components/ui/textarea"
import type { BrewFormValues } from "@/lib/brew-form"
import { MAX_BREWING_NOTES_LENGTH, MAX_TDS_PERCENT } from "@/lib/brewing-validation"
import { beanLabel, isFrozen } from "@/lib/domain"
import { useQuery } from "@tanstack/react-query"
import { type ReactNode, useState } from "react"
import { useFormContext, useWatch } from "react-hook-form"

interface BeanFieldProps {
  beans: BeanRead[] | undefined
  disabled?: boolean
  description?: string
  children?: ReactNode
}

export function BeanField({ beans, disabled, description, children }: BeanFieldProps) {
  const form = useFormContext<BrewFormValues>()
  return (
    <FormField
      control={form.control}
      name="bean_id"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Bean</FormLabel>
          <FormControl>
            <Combobox
              value={field.value}
              onChange={field.onChange}
              options={(beans ?? []).map((bean) => ({
                value: String(bean.id),
                label: beanLabel(bean),
              }))}
              placeholder="Select a bean"
              searchPlaceholder="Search beans…"
              disabled={disabled}
            />
          </FormControl>
          {children}
          {description ? <FormDescription>{description}</FormDescription> : null}
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

/** The selected bean's lots (a brew's lot must belong to its bean); nothing when it has none. */
export function LotField() {
  const form = useFormContext<BrewFormValues>()
  const beanId = useWatch({ control: form.control, name: "bean_id" })
  const { data: lots } = useQuery({
    ...lotsListLotsOptions({ path: { bean_id: Number(beanId) } }),
    enabled: beanId !== "",
  })
  const [showFinished, setShowFinished] = useState(false)

  if (beanId === "" || !lots?.length) return null
  return (
    <FormField
      control={form.control}
      name="lot_id"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Lot</FormLabel>
          <Select
            value={field.value === "" ? "none" : field.value}
            onValueChange={(value) => field.onChange(value === "none" ? "" : value)}
          >
            <FormControl>
              {/* min-w-0 + truncate: a long lot label is cut, instead of widening the form. */}
              <SelectTrigger className="w-full min-w-0">
                <SelectValue className="truncate" />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              <SelectItem value="none">No specific lot</SelectItem>
              {lots
                .filter(
                  (lot) =>
                    showFinished || !lot.is_finished || String(lot.id) === field.value,
                )
                .map((lot) => (
                  <SelectItem key={lot.id} value={String(lot.id)}>
                    {lotLabel(lot)}
                    {lot.is_finished ? " · finished" : isFrozen(lot) ? " · frozen" : ""}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          {lots.some((lot) => lot.is_finished) ? (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Checkbox
                checked={showFinished}
                onCheckedChange={(checked) => setShowFinished(checked === true)}
              />
              Show finished
            </label>
          ) : null}
          <FormDescription>Which bag this brew came from (optional).</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

export function TdsField() {
  return (
    <NumberField
      name="tds_percent"
      label="TDS (%)"
      max={MAX_TDS_PERCENT}
      step="0.01"
      placeholder="1.35"
      description="From the refractometer."
    />
  )
}

export function BrewedAtField() {
  const form = useFormContext<BrewFormValues>()
  return (
    <FormField
      control={form.control}
      name="brewed_at"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Brewed at</FormLabel>
          <FormControl>
            <Input type="datetime-local" {...field} />
          </FormControl>
          <FormDescription>Defaults to now.</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

export function NotesField() {
  const form = useFormContext<BrewFormValues>()
  return (
    <FormField
      control={form.control}
      name="notes"
      render={({ field }) => (
        <FormItem className="sm:col-span-2">
          <FormLabel>Notes</FormLabel>
          <FormControl>
            <Textarea
              rows={3}
              maxLength={MAX_BREWING_NOTES_LENGTH}
              placeholder="Bloomed 45 s, gentle pours."
              {...field}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  )
}

function lotLabel(lot: BeanLotRead): string {
  const parts = [
    lot.purchase_date ? `Bought ${lot.purchase_date}` : null,
    lot.roast_date ? `roasted ${lot.roast_date}` : null,
    lot.weight_grams ? `${lot.weight_grams} g` : null,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(" · ") : `Lot #${lot.id}`
}
