import {
  beansDeleteBeanMutation,
  beansListBeansOptions,
  roastersListRoastersOptions,
} from "@/client/@tanstack/react-query.gen"
import type { BeanRead } from "@/client/types.gen"
import { BagCodeCard } from "@/components/beans/bag-code-card"
import { BeanDialog } from "@/components/beans/bean-dialog"
import { QuickBeanRating } from "@/components/beans/quick-rating"
import { DeleteAlert } from "@/components/data/delete-alert"
import { PageHeader } from "@/components/data/page-header"
import { RowActions } from "@/components/data/row-actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { canEdit, useCurrentUser } from "@/lib/auth"
import { BAG_CODE_PATTERN, ROAST_TYPES } from "@/lib/domain"
import { humanize } from "@/lib/format"
import { useCrudFeedback } from "@/lib/mutations"
import { useMutation, useQuery } from "@tanstack/react-query"
import { Link, createFileRoute } from "@tanstack/react-router"
import { Plus, X } from "lucide-react"
import { useState } from "react"

export const Route = createFileRoute("/_app/beans/")({ component: BeansPage })

function BeansPage() {
  const { user } = useCurrentUser()
  const feedback = useCrudFeedback()
  const [openOnly, setOpenOnly] = useState(true)
  const [showFrozen, setShowFrozen] = useState(false)
  const { data, isLoading } = useQuery(
    beansListBeansOptions({ query: { open_lot: openOnly, frozen_lot: showFrozen } }),
  )
  const { data: roasters } = useQuery(roastersListRoastersOptions())

  const [editing, setEditing] = useState<BeanRead | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleting, setDeleting] = useState<BeanRead | null>(null)
  const [roasterFilter, setRoasterFilter] = useState("all")
  const [roastTypeFilter, setRoastTypeFilter] = useState("all")
  const [originFilter, setOriginFilter] = useState("all")
  const [search, setSearch] = useState("")

  // Only the origins actually in use, so the dropdown never offers an empty result.
  const origins = [
    ...new Set((data ?? []).flatMap((bean) => (bean.origin_country ? [bean.origin_country] : []))),
  ].sort()

  const query = search.trim().toLowerCase()
  const isBagCode = BAG_CODE_PATTERN.test(query)
  const filtered = (data ?? [])
    .filter((bean) => roasterFilter === "all" || String(bean.roaster.id) === roasterFilter)
    .filter((bean) => roastTypeFilter === "all" || bean.roast_type === roastTypeFilter)
    .filter((bean) => originFilter === "all" || bean.origin_country === originFilter)
    .filter(
      (bean) =>
        query === "" ||
        bean.name.toLowerCase().includes(query) ||
        bean.roaster.name.toLowerCase().includes(query),
    )
    .sort((a, b) => a.name.localeCompare(b.name))

  const remove = useMutation({
    ...beansDeleteBeanMutation(),
    onSuccess: feedback.onSuccess("Bean deleted"),
    onError: feedback.onError,
  })

  const hasFilters =
    roasterFilter !== "all" || roastTypeFilter !== "all" || originFilter !== "all"

  function clearFilters() {
    setRoasterFilter("all")
    setRoastTypeFilter("all")
    setOriginFilter("all")
  }

  function openCreate() {
    setEditing(null)
    setDialogOpen(true)
  }

  function openEdit(bean: BeanRead) {
    setEditing(bean)
    setDialogOpen(true)
  }

  return (
    <>
      <PageHeader
        title="Beans"
        description="Every coffee in the shared log. Open one to manage its lots and brews."
        actions={
          <Button onClick={openCreate}>
            <Plus className="size-4" />
            New bean
          </Button>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Input
          placeholder="Search beans or a bag code…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full sm:w-64"
        />
        <Select value={roasterFilter} onValueChange={setRoasterFilter}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="All roasters" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All roasters</SelectItem>
            {(roasters ?? []).map((roaster) => (
              <SelectItem key={roaster.id} value={String(roaster.id)}>
                {roaster.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={roastTypeFilter} onValueChange={setRoastTypeFilter}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="All roast types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All roast types</SelectItem>
            {ROAST_TYPES.map((roastType) => (
              <SelectItem key={roastType} value={roastType}>
                {humanize(roastType)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={originFilter} onValueChange={setOriginFilter}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="All origins" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All origins</SelectItem>
            {origins.map((origin) => (
              <SelectItem key={origin} value={origin}>
                {origin}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="flex items-center gap-2">
          <Switch id="open-only" checked={openOnly} onCheckedChange={setOpenOnly} />
          <Label htmlFor="open-only">Open lots only</Label>
        </div>

        <div className="flex items-center gap-2">
          <Switch id="show-frozen" checked={showFrozen} onCheckedChange={setShowFrozen} />
          <Label htmlFor="show-frozen">Show frozen</Label>
        </div>

        {hasFilters ? (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            <X className="size-4" />
            Clear
          </Button>
        ) : null}
      </div>

      {isBagCode ? (
        <BagCodeCard code={query} showNotFound={!isLoading && filtered.length === 0} />
      ) : null}

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        // A bag code that matched no bean: the card above already answers.
        isBagCode ? null : (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {openOnly || showFrozen ? (
            <>
              No beans with {openOnly && showFrozen ? "an open or frozen" : openOnly ? "an open" : "a frozen"}{" "}
              lot of yours.{" "}
              <Button
                variant="link"
                className="h-auto p-0"
                onClick={() => {
                  setOpenOnly(false)
                  setShowFrozen(false)
                }}
              >
                Show all beans
              </Button>
            </>
          ) : (
            "No beans yet. Add the coffee you are drinking."
          )}
        </div>
        )
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((bean) => (
            <Card key={bean.id}>
              <CardHeader>
                <CardTitle className="text-base">
                  <Link
                    to="/beans/$beanId"
                    params={{ beanId: String(bean.id) }}
                    className="hover:underline"
                  >
                    {bean.name}
                  </Link>
                </CardTitle>
                <CardDescription>
                  {bean.roaster.name} · {bean.owner.username}
                </CardDescription>
                <CardAction>
                  <RowActions
                    canEdit={canEdit(bean, user)}
                    onEdit={() => openEdit(bean)}
                    onDelete={() => setDeleting(bean)}
                  />
                </CardAction>
              </CardHeader>
              <CardContent className="grid gap-2">
                <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                  <span>{bean.origin_country ?? "—"}</span>
                  {bean.roast_type !== "unknown" ? (
                    <Badge variant="secondary">{humanize(bean.roast_type)}</Badge>
                  ) : null}
                </div>
                <QuickBeanRating bean={bean} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <BeanDialog open={dialogOpen} onOpenChange={setDialogOpen} bean={editing} />

      <DeleteAlert
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        description={`Delete "${deleting?.name}"? All lots, recipes, brews and tastings go with it, including entries from other users.`}
        isPending={remove.isPending}
        onConfirm={() => {
          if (deleting) remove.mutate({ path: { bean_id: deleting.id } })
          setDeleting(null)
        }}
      />
    </>
  )
}
