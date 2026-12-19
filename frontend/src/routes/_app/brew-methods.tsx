import {
  brewMethodsCreateBrewMethodMutation,
  brewMethodsDeleteBrewMethodMutation,
  brewMethodsListBrewMethodsOptions,
  brewMethodsUpdateBrewMethodMutation,
} from "@/client/@tanstack/react-query.gen"
import type { BrewMethodRead } from "@/client/types.gen"
import { ArchivedBadge, ShowArchivedSwitch } from "@/components/data/archive"
import { DataTable, type TableColumn } from "@/components/data/data-table"
import { DeleteAlert } from "@/components/data/delete-alert"
import { PageHeader } from "@/components/data/page-header"
import { ResourceDialog } from "@/components/data/resource-dialog"
import { RowActions } from "@/components/data/row-actions"
import { Wrap } from "@/components/data/wrap"
import { Badge } from "@/components/ui/badge"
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
import { visibleRows } from "@/lib/archive"
import { isAdmin, useCurrentUser } from "@/lib/auth"
import { BREW_CATEGORIES } from "@/lib/domain"
import { formatNumber, humanize, patchBody, stripEmpty } from "@/lib/format"
import { submitAndClose, useCrudFeedback } from "@/lib/mutations"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { Plus } from "lucide-react"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

export const Route = createFileRoute("/_app/brew-methods")({ component: BrewMethodsPage })

const schema = z.object({
  name: z.string().min(1, "Name is required"),
  category: z.enum(BREW_CATEGORIES, "Pick a category"),
  default_ratio: z.string(),
})

type FormValues = z.infer<typeof schema>

const EMPTY: FormValues = { name: "", category: "pourover", default_ratio: "" }

function BrewMethodsPage() {
  const { user } = useCurrentUser()
  const feedback = useCrudFeedback()
  const { data, isLoading } = useQuery(brewMethodsListBrewMethodsOptions())

  const [editing, setEditing] = useState<BrewMethodRead | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleting, setDeleting] = useState<BrewMethodRead | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY })

  const create = useMutation({
    ...brewMethodsCreateBrewMethodMutation(),
    onSuccess: feedback.onSuccess("Brew method created"),
    onError: feedback.onError,
  })
  const update = useMutation({
    ...brewMethodsUpdateBrewMethodMutation(),
    onSuccess: feedback.onSuccess("Brew method updated"),
    onError: feedback.onError,
  })
  const remove = useMutation({
    ...brewMethodsDeleteBrewMethodMutation(),
    onSuccess: feedback.onSuccess("Brew method deleted"),
    onError: feedback.onError,
  })
  const archive = useMutation({
    ...brewMethodsUpdateBrewMethodMutation(),
    onSuccess: (method) =>
      feedback.onSuccess(method.is_active ? "Brew method unarchived" : "Brew method archived")(),
    onError: feedback.onError,
  })

  function openCreate() {
    setEditing(null)
    form.reset(EMPTY)
    setDialogOpen(true)
  }

  function openEdit(method: BrewMethodRead) {
    setEditing(method)
    form.reset({
      name: method.name,
      category: method.category as FormValues["category"],
      default_ratio: method.default_ratio ?? "",
    })
    setDialogOpen(true)
  }

  function onSubmit(values: FormValues) {
    const normalized = {
      name: values.name,
      category: values.category,
      default_ratio: values.default_ratio === "" ? undefined : Number(values.default_ratio),
    }
    const request = editing
      ? update.mutateAsync({
          path: { method_id: editing.id },
          body: patchBody(normalized, ["default_ratio"]),
        })
      : create.mutateAsync({
          body: {
            name: values.name,
            category: values.category,
            ...stripEmpty({ default_ratio: normalized.default_ratio }),
          },
        })
    return submitAndClose(request, () => setDialogOpen(false))
  }

  function actions(method: BrewMethodRead) {
    return (
      <RowActions
        canEdit={isAdmin(user)}
        onEdit={() => openEdit(method)}
        onDelete={() => setDeleting(method)}
        isArchived={!method.is_active}
        onToggleArchived={() =>
          archive.mutate({ path: { method_id: method.id }, body: { is_active: !method.is_active } })
        }
      />
    )
  }

  const columns: TableColumn<BrewMethodRead>[] = [
    {
      accessorKey: "name",
      header: "Name",
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <Wrap className="min-w-32">{row.original.name}</Wrap>
          <ArchivedBadge row={row.original} />
        </div>
      ),
    },
    {
      accessorKey: "category",
      header: "Category",
      cell: ({ row }) => categoryBadge(row.original),
    },
    {
      accessorKey: "default_ratio",
      header: "Default ratio",
      cell: ({ row }) => ratio(row.original) ?? "—",
    },
    {
      id: "actions",
      header: "",
      enableSorting: false,
      cell: ({ row }) => <div className="text-right">{actions(row.original)}</div>,
    },
  ]

  return (
    <>
      <PageHeader
        title="Brew methods"
        description="The shared catalogue of methods. Admins keep it tidy."
        actions={
          isAdmin(user) ? (
            <Button onClick={openCreate}>
              <Plus className="size-4" />
              New method
            </Button>
          ) : null
        }
      />

      <DataTable
        columns={columns}
        data={visibleRows(data, showArchived)}
        isLoading={isLoading}
        searchPlaceholder="Search methods…"
        toolbar={<ShowArchivedSwitch checked={showArchived} onCheckedChange={setShowArchived} />}
        emptyMessage={
          data?.length
            ? "Every method is archived. Turn on Show archived to see them."
            : "No methods yet. An admin can add V60, Espresso, AeroPress…"
        }
        mobileCard={(method) => (
          <div className="grid grid-cols-1 gap-1 text-sm">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-medium">{method.name}</span>
              <ArchivedBadge row={method} />
              {actions(method)}
            </div>
            <div className="flex items-center gap-2 text-muted-foreground">
              {categoryBadge(method)}
              {ratio(method)}
            </div>
          </div>
        )}
      />

      <ResourceDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? "Edit brew method" : "New brew method"}
        form={form}
        onSubmit={onSubmit}
        isPending={create.isPending || update.isPending}
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name</FormLabel>
              <FormControl>
                <Input placeholder="V60" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="category"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Category</FormLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {BREW_CATEGORIES.map((category) => (
                    <SelectItem key={category} value={category}>
                      {humanize(category)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="default_ratio"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Default ratio</FormLabel>
              <FormControl>
                <Input type="number" step="0.01" min={0} placeholder="16.00" {...field} />
              </FormControl>
              <FormDescription>Water per gram of coffee, e.g. 16 for 1:16.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
      </ResourceDialog>

      <DeleteAlert
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        description={`Delete "${deleting?.name}"? This only works if no brew uses it.`}
        onConfirm={() => {
          if (deleting) remove.mutate({ path: { method_id: deleting.id } })
          setDeleting(null)
        }}
      />
    </>
  )
}

function categoryBadge(method: BrewMethodRead) {
  return <Badge variant="secondary">{humanize(method.category)}</Badge>
}

function ratio(method: BrewMethodRead): string | null {
  return method.default_ratio ? `1:${formatNumber(method.default_ratio, 1)}` : null
}
