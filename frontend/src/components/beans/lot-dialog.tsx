import {
  lotsCreateLotMutation,
  lotsUpdateLotMutation,
} from "@/client/@tanstack/react-query.gen"
import type { BeanLotRead } from "@/client/types.gen"
import { ResourceDialog } from "@/components/data/resource-dialog"
import { Button } from "@/components/ui/button"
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
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { FREEZING_STORAGE_TYPES } from "@/lib/domain"
import { humanize, patchBody, stripEmpty, toDateInput } from "@/lib/format"
import { submitAndClose, useCrudFeedback } from "@/lib/mutations"
import { useMutation } from "@tanstack/react-query"
import { Snowflake, X } from "lucide-react"
import { useEffect, useRef, type ReactNode } from "react"
import { useForm } from "react-hook-form"

const MAX_FROZEN_NOTES_LENGTH = 1000

type FormValues = {
  roast_date: string
  purchase_date: string
  weight_grams: string
  price: string
  is_finished: boolean
  best_bean_date: string
  bag_open_date: string
  freeze_date: string
  unfreeze_date: string
  freezing_storage_type: FreezingStorage
  frozen_notes: string
}

const EMPTY: FormValues = {
  roast_date: "",
  purchase_date: "",
  weight_grams: "",
  price: "",
  is_finished: false,
  best_bean_date: "",
  bag_open_date: "",
  freeze_date: "",
  unfreeze_date: "",
  freezing_storage_type: "",
  frozen_notes: "",
}

// Nullable columns: on edit, clearing one sends an explicit null (see patchBody).
const CLEARABLE = [
  "roast_date",
  "purchase_date",
  "weight_grams",
  "price",
  "best_bean_date",
  "bag_open_date",
  "freeze_date",
  "unfreeze_date",
  "freezing_storage_type",
  "frozen_notes",
] as const

interface LotDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  beanId: number
  lot: BeanLotRead | null
  /** Called with the new lot after "Save and freeze…", to open the freeze form for it. */
  onFreezeNew?: (lot: BeanLotRead) => void
}

export function LotDialog({ open, onOpenChange, beanId, lot, onFreezeNew }: LotDialogProps) {
  const feedback = useCrudFeedback()
  const form = useForm<FormValues>({ defaultValues: EMPTY })
  // Set by "Save and freeze…" just before it submits the same form as Save.
  const freezeAfterSave = useRef(false)
  const hasWeight = form.watch("weight_grams") !== ""

  useEffect(() => {
    if (!open) return
    form.reset(
      lot
        ? {
            roast_date: toDateInput(lot.roast_date),
            purchase_date: toDateInput(lot.purchase_date),
            weight_grams: lot.weight_grams?.toString() ?? "",
            price: lot.price ?? "",
            is_finished: lot.is_finished,
            best_bean_date: toDateInput(lot.best_bean_date),
            bag_open_date: toDateInput(lot.bag_open_date),
            freeze_date: toDateInput(lot.freeze_date),
            unfreeze_date: toDateInput(lot.unfreeze_date),
            freezing_storage_type: lot.freezing_storage_type ?? "",
            frozen_notes: lot.frozen_notes ?? "",
          }
        : EMPTY,
    )
  }, [open, lot, form])

  const create = useMutation({
    ...lotsCreateLotMutation(),
    onSuccess: feedback.onSuccess("Lot added"),
    onError: feedback.onError,
  })
  const update = useMutation({
    ...lotsUpdateLotMutation(),
    onSuccess: feedback.onSuccess("Lot updated"),
    onError: feedback.onError,
  })

  function onSubmit(values: FormValues) {
    const freeze = freezeAfterSave.current
    freezeAfterSave.current = false
    const normalized = {
      roast_date: values.roast_date === "" ? undefined : values.roast_date,
      purchase_date: values.purchase_date === "" ? undefined : values.purchase_date,
      weight_grams: values.weight_grams === "" ? undefined : Number(values.weight_grams),
      price: values.price === "" ? undefined : Number(values.price),
      is_finished: values.is_finished,
      best_bean_date: values.best_bean_date === "" ? undefined : values.best_bean_date,
      bag_open_date: values.bag_open_date === "" ? undefined : values.bag_open_date,
      freeze_date: values.freeze_date === "" ? undefined : values.freeze_date,
      unfreeze_date: values.unfreeze_date === "" ? undefined : values.unfreeze_date,
      freezing_storage_type:
        values.freezing_storage_type === "" ? undefined : values.freezing_storage_type,
      frozen_notes: values.frozen_notes,
    }
    const request = lot
      ? update.mutateAsync({ path: { lot_id: lot.id }, body: patchBody(normalized, CLEARABLE) })
      : create
          .mutateAsync({ path: { bean_id: beanId }, body: stripEmpty(normalized) })
          .then((created) => {
            if (freeze) onFreezeNew?.(created)
          })
    return submitAndClose(request, () => onOpenChange(false))
  }

  const dateField = (name: Exclude<keyof FormValues, "is_finished">, label: string) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input type="date" {...field} />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  )

  return (
    <ResourceDialog
      open={open}
      onOpenChange={onOpenChange}
      title={lot ? "Edit lot" : "Add a lot"}
      description="A lot is one bag you bought — its roast/purchase dates, weight and price."
      form={form}
      onSubmit={onSubmit}
      isPending={create.isPending || update.isPending}
      footerExtra={
        !lot && onFreezeNew ? (
          <Button
            type="button"
            variant="outline"
            disabled={!hasWeight || create.isPending}
            onClick={() => {
              freezeAfterSave.current = true
              void form.handleSubmit(onSubmit)()
            }}
          >
            <Snowflake />
            Save and freeze…
          </Button>
        ) : null
      }
    >
      {dateField("roast_date", "Roast date")}
      {dateField("purchase_date", "Purchase date")}
      <FormField
        control={form.control}
        name="weight_grams"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Weight (g)</FormLabel>
            <FormControl>
              <Input type="number" min={0} placeholder="250" {...field} />
            </FormControl>
            {!lot && onFreezeNew && !hasWeight ? (
              <FormDescription>Needed to save and freeze it in portions.</FormDescription>
            ) : null}
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="price"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Price</FormLabel>
            <FormControl>
              <Input type="number" min={0} step="0.01" placeholder="18.50" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="is_finished"
        render={({ field }) => (
          <FormItem className="flex items-center justify-between rounded-lg border p-3">
            <div className="grid gap-0.5">
              <FormLabel>Finished</FormLabel>
              <FormDescription>The bag is empty.</FormDescription>
            </div>
            <FormControl>
              <Switch checked={field.value} onCheckedChange={field.onChange} />
            </FormControl>
          </FormItem>
        )}
      />

      <Section title="Additional data" defaultOpen={Boolean(lot?.best_bean_date || lot?.bag_open_date)}>
        {dateField("best_bean_date", "Best before")}
        {dateField("bag_open_date", "Bag opened")}
      </Section>

      <Section
        title="Frozen information"
        defaultOpen={Boolean(
          lot?.freeze_date || lot?.unfreeze_date || lot?.freezing_storage_type || lot?.frozen_notes,
        )}
      >
        {lot?.frozen_id ? (
          <p className="text-sm">
            Bag code: <span className="font-mono font-medium">{lot.frozen_id}</span>
          </p>
        ) : null}
        {dateField("freeze_date", "Frozen on")}
        {dateField("unfreeze_date", "Unfrozen on")}
        <FormField
          control={form.control}
          name="freezing_storage_type"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Storage</FormLabel>
              <FreezingStorageSelect value={field.value} onChange={field.onChange} />
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="frozen_notes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Notes</FormLabel>
              <FormControl>
                <Textarea rows={2} maxLength={MAX_FROZEN_NOTES_LENGTH} {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </Section>
    </ResourceDialog>
  )
}

function Section({
  title,
  defaultOpen,
  children,
}: {
  title: string
  defaultOpen: boolean
  children: ReactNode
}) {
  return (
    <details open={defaultOpen} className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-medium select-none">{title}</summary>
      <div className="mt-3 grid gap-4">{children}</div>
    </details>
  )
}

export type FreezingStorage = (typeof FREEZING_STORAGE_TYPES)[number] | ""

/** Storage container picker for a form field; "" is unset, and the X button returns to it. */
export function FreezingStorageSelect({
  value,
  onChange,
}: {
  value: FreezingStorage
  onChange: (value: FreezingStorage) => void
}) {
  return (
    <div className="flex gap-2">
      <Select value={value} onValueChange={onChange}>
        <FormControl>
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Select a container" />
          </SelectTrigger>
        </FormControl>
        <SelectContent>
          {FREEZING_STORAGE_TYPES.map((type) => (
            <SelectItem key={type} value={type}>
              {humanize(type)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Clear storage"
          onClick={() => onChange("")}
        >
          <X />
        </Button>
      ) : null}
    </div>
  )
}
