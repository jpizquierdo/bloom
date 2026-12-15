import {
  apiKeysCreateApiKeyMutation,
  apiKeysListApiKeysOptions,
  apiKeysRevokeApiKeyMutation,
} from "@/client/@tanstack/react-query.gen"
import type { ApiKeyRead } from "@/client/types.gen"
import { DataTable } from "@/components/data/data-table"
import { DeleteAlert } from "@/components/data/delete-alert"
import { PageHeader } from "@/components/data/page-header"
import { ResourceDialog } from "@/components/data/resource-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
import { useAuthConfig } from "@/lib/auth"
import { formatDate, formatDateTime } from "@/lib/format"
import { submitAndClose, useCrudFeedback } from "@/lib/mutations"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type { ColumnDef } from "@tanstack/react-table"
import { Copy, Plus } from "lucide-react"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import { z } from "zod"

export const Route = createFileRoute("/_app/api-keys")({ component: ApiKeysPage })

const ACCESS = {
  read: { label: "Read only", scopes: ["read"] },
  write: { label: "Read and write", scopes: ["read", "write"] },
} as const

const EXPIRY_DAYS = { "30": "30 days", "90": "90 days", "365": "1 year", never: "Never" } as const

const schema = z.object({
  name: z.string().trim().min(1, "Give it a name").max(100),
  access: z.enum(["read", "write"]),
  expiry: z.enum(["30", "90", "365", "never"]),
})

type Values = z.infer<typeof schema>

const DEFAULTS: Values = { name: "", access: "read", expiry: "90" }

function expiresAt(expiry: Values["expiry"]): string | undefined {
  if (expiry === "never") return undefined
  return new Date(Date.now() + Number(expiry) * 86_400_000).toISOString()
}

function accessLabel(key: ApiKeyRead) {
  return key.scopes.includes("write") ? ACCESS.write.label : ACCESS.read.label
}

function status(key: ApiKeyRead) {
  if (key.revoked_at) return <Badge variant="destructive">Revoked</Badge>
  if (key.expires_at && new Date(key.expires_at) <= new Date())
    return <Badge variant="secondary">Expired</Badge>
  return <Badge variant="outline">Active</Badge>
}

function ApiKeysPage() {
  const feedback = useCrudFeedback()
  const { data: authConfig } = useAuthConfig()
  const enabled = authConfig?.api_keys_enabled ?? false
  const { data, isLoading } = useQuery({ ...apiKeysListApiKeysOptions(), enabled })

  const [createOpen, setCreateOpen] = useState(false)
  const [secret, setSecret] = useState<string | null>(null)
  const [revoking, setRevoking] = useState<ApiKeyRead | null>(null)

  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: DEFAULTS })

  const create = useMutation({
    ...apiKeysCreateApiKeyMutation(),
    onSuccess: (created) => {
      feedback.onSuccess("API key created")()
      setSecret(created.key)
    },
    onError: feedback.onError,
  })
  const closeSecret = () => {
    setSecret(null)
    create.reset()
  }

  const revoke = useMutation({
    ...apiKeysRevokeApiKeyMutation(),
    onSuccess: feedback.onSuccess("API key revoked"),
    onError: feedback.onError,
  })

  if (authConfig && !enabled) {
    return (
      <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
        API keys are not enabled on this server. An admin can turn them on by setting{" "}
        <code>API_KEY_PEPPER</code>.
      </div>
    )
  }

  const columns: ColumnDef<ApiKeyRead, unknown>[] = [
    {
      accessorKey: "name",
      header: "Name",
      cell: ({ row }) => (
        <span className="block max-w-56 truncate" title={row.original.name}>
          {row.original.name}
        </span>
      ),
    },
    {
      accessorKey: "prefix",
      header: "Key",
      cell: ({ row }) => <code className="text-xs">{row.original.prefix}…</code>,
    },
    {
      accessorKey: "scopes",
      header: "Access",
      cell: ({ row }) => accessLabel(row.original),
    },
    { id: "status", header: "Status", cell: ({ row }) => status(row.original) },
    {
      accessorKey: "expires_at",
      header: "Expires",
      cell: ({ row }) => (row.original.expires_at ? formatDate(row.original.expires_at) : "Never"),
    },
    {
      accessorKey: "last_used_at",
      header: "Last used",
      cell: ({ row }) =>
        row.original.last_used_at ? formatDateTime(row.original.last_used_at) : "Never",
    },
    {
      id: "actions",
      header: "",
      enableSorting: false,
      cell: ({ row }) =>
        row.original.revoked_at ? null : (
          <div className="text-right">
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Revoke ${row.original.name}`}
              onClick={() => setRevoking(row.original)}
            >
              Revoke
            </Button>
          </div>
        ),
    },
  ]

  return (
    <>
      <PageHeader
        title="API keys"
        description="Let integrations act as you without your password. A key never has admin rights."
        actions={
          <Button
            onClick={() => {
              form.reset(DEFAULTS)
              setCreateOpen(true)
            }}
          >
            <Plus className="size-4" />
            New API key
          </Button>
        }
      />

      <DataTable
        columns={columns}
        data={data}
        isLoading={isLoading || !authConfig}
        searchPlaceholder="Search keys…"
        emptyMessage="No API keys yet."
        mobileCard={(key) => (
          <div className="grid grid-cols-1 gap-1 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate font-medium">{key.name}</span>
              {status(key)}
            </div>
            <div className="text-muted-foreground">
              <code className="text-xs">{key.prefix}…</code> · {accessLabel(key)}
            </div>
            <div className="text-xs text-muted-foreground">
              {key.expires_at ? `Expires ${formatDate(key.expires_at)}` : "Never expires"} ·{" "}
              {key.last_used_at ? `Last used ${formatDateTime(key.last_used_at)}` : "Never used"}
            </div>
            {key.revoked_at ? null : (
              <Button
                variant="outline"
                size="sm"
                className="mt-2 justify-self-end"
                aria-label={`Revoke ${key.name}`}
                onClick={() => setRevoking(key)}
              >
                Revoke
              </Button>
            )}
          </div>
        )}
      />

      <ResourceDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="New API key"
        description="It acts as you: what it creates is yours."
        form={form}
        onSubmit={(values) =>
          submitAndClose(
            create.mutateAsync({
              body: {
                name: values.name,
                scopes: [...ACCESS[values.access].scopes],
                expires_at: expiresAt(values.expiry),
              },
            }),
            () => setCreateOpen(false),
          )
        }
        isPending={create.isPending}
        submitLabel="Create key"
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name</FormLabel>
              <FormControl>
                <Input placeholder="Home Assistant" autoComplete="off" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="access"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Access</FormLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {Object.entries(ACCESS).map(([value, { label }]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormDescription>
                Read only suits dashboards. Writes only touch your own records.
              </FormDescription>
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="expiry"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Expires after</FormLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {Object.entries(EXPIRY_DAYS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormItem>
          )}
        />
      </ResourceDialog>

      <Dialog open={secret !== null} onOpenChange={(open) => !open && closeSecret()}>
        {/* The secret is shown once: only an explicit close may dismiss it. */}
        <DialogContent
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>Copy your API key</DialogTitle>
            <DialogDescription>
              This is the only time it is shown. Send it as{" "}
              <code>Authorization: Bearer &lt;key&gt;</code>.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input
              readOnly
              aria-label="API key"
              value={secret ?? ""}
              className="font-mono text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button
              variant="outline"
              size="icon"
              aria-label="Copy key"
              onClick={() =>
                // navigator.clipboard is undefined over plain HTTP on a LAN address; keep it in the chain.
                Promise.resolve()
                  .then(() => navigator.clipboard.writeText(secret ?? ""))
                  .then(() => toast.success("Copied"))
                  .catch(() => toast.error("Copy failed: select the key and copy it by hand"))
              }
            >
              <Copy className="size-4" />
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={closeSecret}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteAlert
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title="Revoke this API key?"
        description={`"${revoking?.name}" stops working at once. It stays in the list as revoked.`}
        isPending={revoke.isPending}
        onConfirm={() => {
          if (revoking) revoke.mutate({ path: { key_id: revoking.id } })
          setRevoking(null)
        }}
      />
    </>
  )
}
