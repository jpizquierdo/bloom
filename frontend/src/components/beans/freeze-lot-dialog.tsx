import { lotsFreezeLotMutation } from "@/client/@tanstack/react-query.gen"
import type { BeanLotRead } from "@/client/types.gen"
import { FreezingStorageSelect, type FreezingStorage } from "@/components/beans/lot-dialog"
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
import { Textarea } from "@/components/ui/textarea"
import { isFrozen } from "@/lib/domain"
import { stripEmpty, toDateTimeLocal } from "@/lib/format"
import { submitAndClose, useCrudFeedback } from "@/lib/mutations"
import { useMutation } from "@tanstack/react-query"
import { Plus, X } from "lucide-react"
import { useEffect } from "react"
import { useFieldArray, useForm } from "react-hook-form"

const MAX_FROZEN_NOTES_LENGTH = 1000
const MAX_FREEZE_PORTIONS = 50

type FormValues = {
  freeze_date: string
  freezing_storage_type: FreezingStorage
  frozen_notes: string
  portions: { grams: string }[]
}

interface FreezeLotDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lot: BeanLotRead | null
}

export function FreezeLotDialog({ open, onOpenChange, lot }: FreezeLotDialogProps) {
  const feedback = useCrudFeedback()
  const form = useForm<FormValues>()
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "portions" })

  useEffect(() => {
    if (!open || !lot) return
    form.reset({
      freeze_date: toDateTimeLocal(new Date().toISOString()).slice(0, 10),
      freezing_storage_type: "",
      frozen_notes: "",
      portions: [{ grams: String(lot.weight_grams ?? "") }],
    })
  }, [open, lot, form])

  const freeze = useMutation({
    ...lotsFreezeLotMutation(),
    onSuccess: (lots) => {
      const codes = lots.filter(isFrozen).map((frozen) => frozen.frozen_id)
      feedback.onSuccess(`Frozen. Write these codes on the bags: ${codes.join(", ")}`)()
    },
    onError: feedback.onError,
  })

  const weight = lot?.weight_grams ?? 0
  const frozenGrams = (form.watch("portions") ?? []).reduce(
    (total, portion) => total + (Number(portion.grams) || 0),
    0,
  )
  const rest = weight - frozenGrams

  function onSubmit(values: FormValues) {
    if (!lot || rest < 0) return
    const request = freeze.mutateAsync({
      path: { lot_id: lot.id },
      body: {
        ...stripEmpty({
          freezing_storage_type:
            values.freezing_storage_type === "" ? undefined : values.freezing_storage_type,
          frozen_notes: values.frozen_notes,
        }),
        freeze_date: values.freeze_date,
        portions: values.portions.map((portion) => Number(portion.grams)),
      },
    })
    return submitAndClose(request, () => onOpenChange(false))
  }

  return (
    <ResourceDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Freeze in portions"
      description={`Split this ${weight} g bag into frozen portions. Each portion becomes its own lot, with a code to write on it.`}
      form={form}
      onSubmit={onSubmit}
      isPending={freeze.isPending}
      submitLabel="Freeze"
    >
      <FormField
        control={form.control}
        name="freeze_date"
        rules={{ required: "Required" }}
        render={({ field }) => (
          <FormItem>
            <FormLabel>Frozen on</FormLabel>
            <FormControl>
              <Input type="date" {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <div className="grid gap-2">
        <span className="text-sm font-medium">Portions (g)</span>
        {fields.map((portion, index) => (
          <FormField
            key={portion.id}
            control={form.control}
            name={`portions.${index}.grams`}
            rules={{
              required: "Required",
              validate: (value) => Number(value) > 0 || "Must be more than 0",
            }}
            render={({ field }) => (
              <FormItem>
                <div className="flex gap-2">
                  <FormControl>
                    <Input
                      type="number"
                      min={1}
                      aria-label={`Portion ${index + 1} (g)`}
                      {...field}
                    />
                  </FormControl>
                  {fields.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove portion ${index + 1}`}
                      onClick={() => remove(index)}
                    >
                      <X />
                    </Button>
                  ) : null}
                </div>
                <FormMessage />
              </FormItem>
            )}
          />
        ))}
        {fields.length < MAX_FREEZE_PORTIONS ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="justify-self-start"
            onClick={() => append({ grams: "" })}
          >
            <Plus />
            Add portion
          </Button>
        ) : null}
        <p
          className={rest < 0 ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
          aria-live="polite"
        >
          {rest < 0
            ? `The portions add up to ${frozenGrams} g, more than the bag's ${weight} g.`
            : rest === 0
              ? "Everything is frozen: this lot becomes the first portion."
              : `${rest} g stays in this lot, unfrozen.`}
        </p>
      </div>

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
            <FormDescription>Copied to every portion.</FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
    </ResourceDialog>
  )
}
