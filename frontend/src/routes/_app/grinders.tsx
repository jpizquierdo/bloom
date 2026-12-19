import {
  grindersCreateGrinderMutation,
  grindersDeleteGrinderMutation,
  grindersListGrindersOptions,
  grindersUpdateGrinderMutation,
} from "@/client/@tanstack/react-query.gen"
import type { GrinderRead } from "@/client/types.gen"
import { ArchivedBadge, ShowArchivedSwitch } from "@/components/data/archive"
import { DataTable, type TableColumn } from "@/components/data/data-table"
import { DeleteAlert } from "@/components/data/delete-alert"
import { PageHeader } from "@/components/data/page-header"
import { ResourceDialog } from "@/components/data/resource-dialog"
import { RowActions } from "@/components/data/row-actions"
import { Wrap } from "@/components/data/wrap"
import { Button } from "@/components/ui/button"
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { visibleRows } from "@/lib/archive"
import { isAdmin, useCurrentUser } from "@/lib/auth"
import { patchBody, stripEmpty } from "@/lib/format"
import { submitAndClose, useCrudFeedback } from "@/lib/mutations"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { Plus } from "lucide-react"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

export const Route = createFileRoute("/_app/grinders")({ component: GrindersPage })

const schema = z.object({
  name: z.string().min(1, "Name is required"),
  brand: z.string(),
  notes: z.string(),
})

type FormValues = z.infer<typeof schema>

const EMPTY: FormValues = { name: "", brand: "", notes: "" }

function GrindersPage() {
  const { user } = useCurrentUser()
  const feedback = useCrudFeedback()
  const { data, isLoading } = useQuery(grindersListGrindersOptions())

  const [editing, setEditing] = useState<GrinderRead | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleting, setDeleting] = useState<GrinderRead | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY })

  const create = useMutation({
    ...grindersCreateGrinderMutation(),
    onSuccess: feedback.onSuccess("Grinder created"),
    onError: feedback.onError,
  })
  const update = useMutation({
    ...grindersUpdateGrinderMutation(),
    onSuccess: feedback.onSuccess("Grinder updated"),
    onError: feedback.onError,
  })
  const remove = useMutation({
    ...grindersDeleteGrinderMutation(),
    onSuccess: feedback.onSuccess("Grinder deleted"),
    onError: feedback.onError,
  })
  const archive = useMutation({
    ...grindersUpdateGrinderMutation(),
    onSuccess: (grinder) =>
      feedback.onSuccess(grinder.is_active ? "Grinder unarchived" : "Grinder archived")(),
    onError: feedback.onError,
  })

  function openCreate() {
    setEditing(null)
    form.reset(EMPTY)
    setDialogOpen(true)
  }

  function openEdit(grinder: GrinderRead) {
    setEditing(grinder)
    form.reset({
      name: grinder.name,
      brand: grinder.brand ?? "",
      notes: grinder.notes ?? "",
    })
    setDialogOpen(true)
  }

  function onSubmit(values: FormValues) {
    const request = editing
      ? update.mutateAsync({
          path: { grinder_id: editing.id },
          // Clearing brand/notes sends null (blanks it); name stays required.
          body: patchBody(values, ["brand", "notes"]),
        })
      : create.mutateAsync({
          body: { name: values.name, ...stripEmpty({ brand: values.brand, notes: values.notes }) },
        })
    return submitAndClose(request, () => setDialogOpen(false))
  }

  function actions(item: GrinderRead) {
    return (
      <RowActions
        canEdit={isAdmin(user)}
        onEdit={() => openEdit(item)}
        onDelete={() => setDeleting(item)}
        isArchived={!item.is_active}
        onToggleArchived={() =>
          archive.mutate({ path: { grinder_id: item.id }, body: { is_active: !item.is_active } })
        }
      />
    )
  }

  const columns: TableColumn<GrinderRead>[] = [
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
      accessorKey: "brand",
      header: "Brand",
      cell: ({ row }) => <span className="whitespace-normal">{row.original.brand ?? "—"}</span>,
    },
    {
      accessorKey: "notes",
      header: "Notes",
      enableSorting: false,
      cell: ({ row }) => <Wrap className="min-w-32">{row.original.notes ?? "—"}</Wrap>,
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
        title="Grinders"
        description="The grinders brews and recipes reference. Name machines in the brew method."
        actions={
          isAdmin(user) ? (
            <Button onClick={openCreate}>
              <Plus className="size-4" />
              New grinder
            </Button>
          ) : null
        }
      />

      <DataTable
        columns={columns}
        data={visibleRows(data, showArchived)}
        isLoading={isLoading}
        searchPlaceholder="Search grinders…"
        toolbar={<ShowArchivedSwitch checked={showArchived} onCheckedChange={setShowArchived} />}
        emptyMessage={
          data?.length
            ? "Every grinder is archived. Turn on Show archived to see them."
            : "No grinders yet. An admin can add yours."
        }
        mobileCard={(item) => (
          <div className="grid grid-cols-1 gap-1 text-sm">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
              <ArchivedBadge row={item} />
              {actions(item)}
            </div>
            {item.brand ? <span className="min-w-0 truncate text-muted-foreground">{item.brand}</span> : null}
            {item.notes ? (
              <p className="line-clamp-2 text-xs text-muted-foreground wrap-anywhere">{item.notes}</p>
            ) : null}
          </div>
        )}
      />

      <ResourceDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? "Edit grinder" : "New grinder"}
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
                <Input placeholder="Niche Zero" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="brand"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Brand</FormLabel>
              <FormControl>
                <Input placeholder="Niche" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="notes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Notes</FormLabel>
              <FormControl>
                <Textarea rows={3} {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </ResourceDialog>

      <DeleteAlert
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        description={`Delete "${deleting?.name}"? Brews and recipes that used it keep their data, just unlinked from the grinder.`}
        onConfirm={() => {
          if (deleting) remove.mutate({ path: { grinder_id: deleting.id } })
          setDeleting(null)
        }}
      />
    </>
  )
}
