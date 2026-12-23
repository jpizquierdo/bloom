import {
  beansListBeansOptions,
  brewsUpdateBrewMutation,
} from "@/client/@tanstack/react-query.gen"
import type { BrewRead } from "@/client/types.gen"
import {
  BeanField,
  BrewedAtField,
  LotField,
  NotesField,
  TdsField,
} from "@/components/brews/brew-form"
import { PreparationFields } from "@/components/brews/preparation-fields"
import { ResourceDialog } from "@/components/data/resource-dialog"
import {
  type BrewFormValues,
  CLEARABLE,
  EMPTY_BREW,
  brewMeasures,
  brewSchema,
  preparationValues,
} from "@/lib/brew-form"
import { patchBody, toDateTimeLocal } from "@/lib/format"
import { submitAndClose, useCrudFeedback } from "@/lib/mutations"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useEffect } from "react"
import { useForm } from "react-hook-form"

interface BrewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  brew: BrewRead | null
}

/** Edits a brew. A new one is logged on its own page, `/brews/new`. */
export function BrewDialog({ open, onOpenChange, brew }: BrewDialogProps) {
  const feedback = useCrudFeedback()
  const { data: beans } = useQuery(beansListBeansOptions())
  const form = useForm<BrewFormValues>({
    resolver: zodResolver(brewSchema),
    defaultValues: EMPTY_BREW,
  })

  useEffect(() => {
    if (!open || !brew) return
    form.reset({
      ...preparationValues(brew),
      lot_id: brew.lot_id ? String(brew.lot_id) : "",
      tds_percent: brew.tds_percent ?? "",
      brewed_at: toDateTimeLocal(brew.brewed_at),
      notes: brew.notes ?? "",
    })
  }, [open, brew, form])

  const update = useMutation({
    ...brewsUpdateBrewMutation(),
    onSuccess: feedback.onSuccess("Brew updated"),
    onError: feedback.onError,
  })

  function onSubmit(values: BrewFormValues) {
    if (!brew) return
    const body = {
      ...patchBody(brewMeasures(values), CLEARABLE),
      dose_grams: Number(values.dose_grams),
    }
    return submitAndClose(update.mutateAsync({ path: { brew_id: brew.id }, body }), () =>
      onOpenChange(false),
    )
  }

  return (
    <ResourceDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit brew"
      description="Dose is the only required measure; fill in what you actually recorded."
      form={form}
      onSubmit={onSubmit}
      isPending={update.isPending}
      wide
    >
      <BeanField beans={beans} disabled description="The bean cannot be changed." />
      <LotField />
      <PreparationFields
        keep={brew}
        methodDisabled
        methodDescription="The method cannot be changed."
      />
      <TdsField />
      <BrewedAtField />
      <NotesField />
    </ResourceDialog>
  )
}
