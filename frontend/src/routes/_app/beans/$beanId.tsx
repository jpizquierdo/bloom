import {
  beansGetBeanOptions,
  brewMethodsListBrewMethodsOptions,
  brewsListBrewsInfiniteOptions,
  recipesDeleteRecipeMutation,
  recipesFavoriteRecipeMutation,
  recipesListRecipesOptions,
  recipesUnfavoriteRecipeMutation,
  lotsDeleteLotMutation,
  lotsListLotsOptions,
  lotsUpdateLotMutation,
} from "@/client/@tanstack/react-query.gen"
import type { BeanLotRead, BrewRead, RecipeRead } from "@/client/types.gen"
import { BeanDialog } from "@/components/beans/bean-dialog"
import { FreezeLotDialog } from "@/components/beans/freeze-lot-dialog"
import { LotDialog } from "@/components/beans/lot-dialog"
import { MergeBeanDialog } from "@/components/beans/merge-bean-dialog"
import { QuickBeanRating } from "@/components/beans/quick-rating"
import { RecipeDetailsDialog } from "@/components/beans/recipe-details-dialog"
import { RecipeDialog } from "@/components/beans/recipe-dialog"
import { BrewDialog } from "@/components/brews/brew-dialog"
import { DataTable, type TableColumn } from "@/components/data/data-table"
import { DeleteAlert } from "@/components/data/delete-alert"
import { LoadMore } from "@/components/data/load-more"
import { PageHeader } from "@/components/data/page-header"
import { RowActions } from "@/components/data/row-actions"
import { Wrap } from "@/components/data/wrap"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { optionLabel } from "@/lib/archive"
import { canEdit, useCurrentUser } from "@/lib/auth"
import { isFrozen } from "@/lib/domain"
import { formatDate, formatDateTime, formatNumber, formatSeconds, humanize } from "@/lib/format"
import { useCrudFeedback } from "@/lib/mutations"
import { PAGE_SIZE, loadedItems, nextOffset, totalOf } from "@/lib/paging"
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query"
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router"
import { ArrowLeft, CheckCheck, Coffee, Merge, Pencil, Plus, RotateCcw, Snowflake, Star } from "lucide-react"
import type { ReactNode } from "react"
import { useState } from "react"

export const Route = createFileRoute("/_app/beans/$beanId")({ component: BeanDetailPage })

function BeanDetailPage() {
  const { beanId } = Route.useParams()
  const id = Number(beanId)
  const navigate = useNavigate()
  const { user } = useCurrentUser()
  const feedback = useCrudFeedback()

  const { data: bean, isLoading, isError } = useQuery(beansGetBeanOptions({ path: { bean_id: id } }))
  const { data: lots } = useQuery(lotsListLotsOptions({ path: { bean_id: id } }))
  const { data: recipes } = useQuery(recipesListRecipesOptions({ path: { bean_id: id } }))
  const brewsQuery = useInfiniteQuery({
    ...brewsListBrewsInfiniteOptions({ query: { bean_id: id, limit: PAGE_SIZE } }),
    initialPageParam: 0,
    getNextPageParam: nextOffset,
  })
  const { data: methods } = useQuery(brewMethodsListBrewMethodsOptions())

  const [brewDialogOpen, setBrewDialogOpen] = useState(false)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false)
  const [lotDialogOpen, setLotDialogOpen] = useState(false)
  const [recipeDialogOpen, setRecipeDialogOpen] = useState(false)
  const [editingLot, setEditingLot] = useState<BeanLotRead | null>(null)
  const [deletingLot, setDeletingLot] = useState<BeanLotRead | null>(null)
  const [freezingLot, setFreezingLot] = useState<BeanLotRead | null>(null)
  const [editingRecipe, setEditingRecipe] = useState<RecipeRead | null>(null)
  const [viewingRecipeId, setViewingRecipeId] = useState<number | null>(null)
  const [deletingRecipe, setDeletingRecipe] = useState<RecipeRead | null>(null)
  const [brewingRecipe, setBrewingRecipe] = useState<RecipeRead | undefined>()

  const removeLot = useMutation({
    ...lotsDeleteLotMutation(),
    onSuccess: feedback.onSuccess("Lot deleted"),
    onError: feedback.onError,
  })
  const toggleLotFinished = useMutation({
    ...lotsUpdateLotMutation(),
    onSuccess: feedback.onSuccess("Lot updated"),
    onError: feedback.onError,
  })
  const removeRecipe = useMutation({
    ...recipesDeleteRecipeMutation(),
    onSuccess: feedback.onSuccess("Recipe deleted"),
    onError: feedback.onError,
  })
  const favoriteRecipe = useMutation({
    ...recipesFavoriteRecipeMutation(),
    onSuccess: feedback.onSuccess("Recipe added to favorites"),
    onError: feedback.onError,
  })
  const unfavoriteRecipe = useMutation({
    ...recipesUnfavoriteRecipeMutation(),
    onSuccess: feedback.onSuccess("Recipe removed from favorites"),
    onError: feedback.onError,
  })

  // A failed refetch keeps the old data on screen; the global toast reports it.
  if (isError && !bean) {
    return (
      <p className="text-muted-foreground">
        This bean could not be loaded.{" "}
        <Link to="/beans" className="text-primary underline-offset-4 hover:underline">
          All beans
        </Link>
      </p>
    )
  }
  if (isLoading || !bean) {
    return <Skeleton className="h-64 w-full" />
  }

  const brews = loadedItems(brewsQuery.data)
  const sortedRecipes = [...(recipes ?? [])].sort(
    (a, b) => Number(b.is_favorite) - Number(a.is_favorite) || a.id - b.id,
  )
  const viewingRecipe = recipes?.find((recipe) => recipe.id === viewingRecipeId) ?? null
  const methodName = (methodId: number) => {
    const method = methods?.find((row) => row.id === methodId)
    return method ? optionLabel(method) : `#${methodId}`
  }

  function toggleFavorite(recipe: RecipeRead) {
    const mutation = recipe.is_favorite ? unfavoriteRecipe : favoriteRecipe
    mutation.mutate({ path: { recipe_id: recipe.id } })
  }

  function frozenCode(lot: BeanLotRead) {
    const groupSize = lot.frozen_group_id
      ? (lots ?? []).filter((other) => other.frozen_group_id === lot.frozen_group_id).length
      : 0
    if (!lot.frozen_id && groupSize < 2) return null
    return (
      <span className="flex flex-col">
        {lot.frozen_id ? <span className="font-mono">{lot.frozen_id}</span> : null}
        {groupSize > 1 ? (
          <span className="text-xs text-muted-foreground">Split into {groupSize}</span>
        ) : null}
      </span>
    )
  }

  function lotActions(lot: BeanLotRead) {
    return (
      <RowActions
        canEdit={canEdit(lot, user)}
        onEdit={() => {
          setEditingLot(lot)
          setLotDialogOpen(true)
        }}
        onDelete={() => setDeletingLot(lot)}
        additionalActions={
          canEdit(lot, user)
            ? [
                {
                  label: lot.is_finished ? "Reopen" : "Mark as finished",
                  icon: lot.is_finished ? (
                    <RotateCcw className="size-4" />
                  ) : (
                    <CheckCheck className="size-4" />
                  ),
                  onSelect: () =>
                    toggleLotFinished.mutate({
                      path: { lot_id: lot.id },
                      body: { is_finished: !lot.is_finished },
                    }),
                },
                {
                  label: "Freeze in portions",
                  icon: <Snowflake className="size-4" />,
                  onSelect: () => setFreezingLot(lot),
                  disabledReason: freezeBlocker(lot),
                },
              ]
            : []
        }
      />
    )
  }

  const lotColumns: TableColumn<BeanLotRead>[] = [
    {
      accessorKey: "purchase_date",
      header: "Bought",
      cell: ({ row }) => formatDate(row.original.purchase_date),
    },
    {
      accessorKey: "roast_date",
      header: "Roasted",
      cell: ({ row }) => formatDate(row.original.roast_date),
    },
    {
      accessorKey: "weight_grams",
      header: "Weight",
      cell: ({ row }) => lotWeight(row.original) ?? "—",
    },
    {
      accessorKey: "frozen_id",
      header: "Code",
      cell: ({ row }) => frozenCode(row.original) ?? "—",
    },
    {
      accessorKey: "price",
      header: "Price",
      cell: ({ row }) => lotPrice(row.original) ?? "—",
    },
    {
      id: "status",
      accessorFn: (lot) => (lot.is_finished ? "finished" : isFrozen(lot) ? "frozen" : "open"),
      header: "Status",
      cell: ({ row }) => lotStatus(row.original),
    },
    {
      id: "owner",
      accessorFn: (lot) => lot.owner.username,
      header: "By",
      cell: ({ row }) => (
        <span className="text-muted-foreground">{row.original.owner.username}</span>
      ),
    },
    {
      id: "actions",
      header: "",
      enableSorting: false,
      cell: ({ row }) => <div className="text-right">{lotActions(row.original)}</div>,
    },
  ]

  const brewColumns: TableColumn<BrewRead>[] = [
    {
      accessorKey: "brewed_at",
      header: "Brewed",
      cell: ({ row }) => formatDateTime(row.original.brewed_at),
    },
    {
      id: "method",
      accessorFn: (brew) => methodName(brew.method_id),
      header: "Method",
    },
    {
      accessorKey: "ratio",
      header: "Ratio",
      cell: ({ row }) =>
        row.original.ratio ? `1:${formatNumber(row.original.ratio, 2)}` : "—",
    },
    {
      id: "author",
      accessorFn: (brew) => brew.author.username,
      header: "By",
      cell: ({ row }) => (
        <span className="text-muted-foreground">{row.original.author.username}</span>
      ),
    },
  ]

  function favoriteButton(recipe: RecipeRead) {
    const label = recipe.is_favorite ? "Remove from favorites" : "Add to favorites"
    return (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        aria-pressed={recipe.is_favorite}
        title={label}
        disabled={favoriteRecipe.isPending || unfavoriteRecipe.isPending}
        onClick={(event) => {
          event.stopPropagation()
          toggleFavorite(recipe)
        }}
      >
        <Star
          className={
            recipe.is_favorite
              ? "size-4 fill-amber-400 text-amber-500"
              : "size-4 text-muted-foreground"
          }
        />
      </Button>
    )
  }

  function brewButton(recipe: RecipeRead) {
    // A brew from a recipe keeps its method, and an archived one can't be used (decision 28).
    const archived = methods?.find((method) => method.id === recipe.method_id)?.is_active === false
    return (
      // A disabled button shows no tooltip, so the reason sits on a wrapper.
      <span title={archived ? "Its brew method is archived" : undefined}>
        <Button
          variant="outline"
          size="sm"
          disabled={archived}
          onClick={(event) => {
            event.stopPropagation()
            setBrewingRecipe(recipe)
            setBrewDialogOpen(true)
          }}
        >
          <Coffee className="size-4" />
          Brew
        </Button>
      </span>
    )
  }

  function recipeMenu(recipe: RecipeRead) {
    return (
      <RowActions
        canEdit={canEdit(recipe, user)}
        onEdit={() => {
          setEditingRecipe(recipe)
          setRecipeDialogOpen(true)
        }}
        onDelete={() => setDeletingRecipe(recipe)}
      />
    )
  }

  const recipeColumns: TableColumn<RecipeRead>[] = [
    {
      accessorKey: "name",
      header: "Name",
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          {favoriteButton(row.original)}
          <Wrap className="font-medium">{row.original.name}</Wrap>
        </div>
      ),
    },
    {
      id: "method",
      accessorFn: (recipe) => methodName(recipe.method_id),
      header: "Method",
    },
    {
      accessorKey: "dose_grams",
      header: "Dose",
      cell: ({ row }) => `${formatNumber(row.original.dose_grams)} g`,
    },
    {
      id: "target",
      header: "Target",
      cell: ({ row }) => recipeTarget(row.original) ?? "—",
    },
    {
      id: "details",
      header: "Grind · time",
      cell: ({ row }) =>
        joinParts([row.original.grind_setting, formatSeconds(row.original.brew_time_seconds)]) || "—",
    },
    {
      id: "owner",
      accessorFn: (recipe) => recipe.owner.username,
      header: "By",
      cell: ({ row }) => (
        <span className="text-muted-foreground">{row.original.owner.username}</span>
      ),
    },
    {
      id: "actions",
      header: "",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center justify-end gap-1">
          {brewButton(row.original)}
          {recipeMenu(row.original)}
        </div>
      ),
    },
  ]

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
        <Link to="/beans">
          <ArrowLeft className="size-4" />
          All beans
        </Link>
      </Button>

      <PageHeader
        title={bean.name}
        description={
          <>
            <Link
              to="/roasters/$roasterId"
              params={{ roasterId: String(bean.roaster.id) }}
              className="text-primary underline-offset-4 hover:underline"
            >
              {bean.roaster.name}
            </Link>
            {" · "}
            {bean.owner.username}
          </>
        }
        actions={
          canEdit(bean, user) ? (
            <>
              <Button variant="outline" onClick={() => setMergeDialogOpen(true)}>
                <Merge className="size-4" />
                Merge duplicate
              </Button>
              <Button variant="outline" onClick={() => setEditDialogOpen(true)}>
                <Pencil className="size-4" />
                Edit
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Origin</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4">
            <Field label="Country" value={bean.origin_country} />
            <Field label="Region" value={bean.region} />
            <Field label="Producer" value={bean.producer} />
            <Field label="Variety" value={bean.variety} />
            <Field label="Process" value={humanize(bean.process)} />
            <Field
              label="Altitude"
              value={bean.altitude_masl ? `${bean.altitude_masl} masl` : null}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Roast &amp; notes</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Roast level" value={humanize(bean.roast_level)} />
              <Field label="Roast type" value={humanize(bean.roast_type)} />
              <Field label="Blend" value={humanize(bean.blend)} />
              <Field label="Decaffeinated" value={bean.decaffeinated ? "Yes" : "No"} />
              <Field label="SCA score" value={bean.sca_score ? formatNumber(bean.sca_score, 2) : null} />
              <Field label="EAN" value={bean.ean ? <span className="font-mono">{bean.ean}</span> : null} />
              <Field
                label="Rating"
                value={<QuickBeanRating bean={bean} />}
              />
            </div>
            <Field label="Tasting notes (label)" value={bean.tasting_notes_label} />
            {bean.website ? (
              <Field
                label="Website"
                value={
                  <a
                    href={bean.website}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {bean.website}
                  </a>
                }
              />
            ) : null}
            {bean.notes ? <Field label="Your notes" value={bean.notes} /> : null}
          </CardContent>
        </Card>
      </div>

      <div className="mt-8 mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          Recipes <span className="text-muted-foreground">({recipes?.length ?? 0})</span>
        </h2>
        <Button
          variant="outline"
          onClick={() => {
            setEditingRecipe(null)
            setRecipeDialogOpen(true)
          }}
        >
          <Plus className="size-4" />
          Add recipe
        </Button>
      </div>

      <DataTable
        columns={recipeColumns}
        data={sortedRecipes}
        emptyMessage="No recipes yet. Add a reusable starting point for this bean."
        onRowClick={(recipe) => setViewingRecipeId(recipe.id)}
        mobileCard={(recipe) => (
          <div className="grid grid-cols-1 gap-1 text-sm">
            <div className="flex items-center gap-1">
              {favoriteButton(recipe)}
              <span className="min-w-0 flex-1 font-medium wrap-anywhere">{recipe.name}</span>
              {recipeMenu(recipe)}
            </div>
            <div className="text-muted-foreground">
              {joinParts([
                methodName(recipe.method_id),
                [`${formatNumber(recipe.dose_grams)} g`, recipeTarget(recipe)]
                  .filter(Boolean)
                  .join(" → "),
              ])}
            </div>
            <div className="text-xs text-muted-foreground">
              {joinParts([
                recipe.grind_setting && `Grind ${recipe.grind_setting}`,
                formatSeconds(recipe.brew_time_seconds),
                recipe.owner.username,
              ])}
            </div>
            <div className="mt-1 justify-self-end">{brewButton(recipe)}</div>
          </div>
        )}
      />

      <div className="mt-8 mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          Lots <span className="text-muted-foreground">({lots?.length ?? 0})</span>
        </h2>
        <Button
          variant="outline"
          onClick={() => {
            setEditingLot(null)
            setLotDialogOpen(true)
          }}
        >
          <Plus className="size-4" />
          Add lot
        </Button>
      </div>

      <DataTable
        columns={lotColumns}
        data={lots}
        emptyMessage="No lots yet. Add the bag you bought."
        mobileCard={(lot) => {
          const [title = "Lot", subtitle] = [
            lot.purchase_date && `Bought ${formatDate(lot.purchase_date)}`,
            lot.roast_date && `Roasted ${formatDate(lot.roast_date)}`,
          ].filter(Boolean)
          return (
            <div className="grid grid-cols-1 gap-1 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-medium">{title}</span>
                <div className="flex shrink-0 items-center gap-1">
                  {lotStatus(lot)}
                  {lotActions(lot)}
                </div>
              </div>
              {subtitle ? <div className="text-muted-foreground">{subtitle}</div> : null}
              <div className="text-muted-foreground">
                {joinParts([lotWeight(lot), lotPrice(lot), lot.owner.username])}
              </div>
              {frozenCode(lot)}
            </div>
          )
        }}
      />

      <div className="mt-8 mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          Brews <span className="text-muted-foreground">({totalOf(brewsQuery.data)})</span>
        </h2>
        <Button
          variant="outline"
          onClick={() => {
            setBrewingRecipe(undefined)
            setBrewDialogOpen(true)
          }}
        >
          <Plus className="size-4" />
          Log brew
        </Button>
      </div>

      <DataTable
        columns={brewColumns}
        data={brews}
        emptyMessage="No brews from this bean yet."
        hideRowCount
        onRowClick={(brew) =>
          navigate({ to: "/brews/$brewId", params: { brewId: String(brew.id) } })
        }
        mobileCard={(brew) => (
          <div className="grid grid-cols-1 gap-1 text-sm">
            <span className="font-medium">{formatDateTime(brew.brewed_at)}</span>
            <span className="min-w-0 truncate text-muted-foreground">
              {joinParts([
                methodName(brew.method_id),
                brew.ratio && `1:${formatNumber(brew.ratio, 2)}`,
                brew.author.username,
              ])}
            </span>
          </div>
        )}
      />
      <LoadMore
        shown={brews.length}
        total={totalOf(brewsQuery.data)}
        hasNextPage={brewsQuery.hasNextPage}
        isFetchingNextPage={brewsQuery.isFetchingNextPage}
        onLoadMore={() => brewsQuery.fetchNextPage()}
      />

      <BeanDialog open={editDialogOpen} onOpenChange={setEditDialogOpen} bean={bean} />
      <MergeBeanDialog open={mergeDialogOpen} onOpenChange={setMergeDialogOpen} bean={bean} />
      <LotDialog
        open={lotDialogOpen}
        onOpenChange={setLotDialogOpen}
        beanId={bean.id}
        lot={editingLot}
        onFreezeNew={setFreezingLot}
      />
      <FreezeLotDialog
        open={freezingLot !== null}
        onOpenChange={(next) => !next && setFreezingLot(null)}
        lot={freezingLot}
      />
      <RecipeDialog
        open={recipeDialogOpen}
        onOpenChange={setRecipeDialogOpen}
        beanId={bean.id}
        suggestedName={`${bean.name}: recipe #${(recipes?.length ?? 0) + 1}`}
        recipe={editingRecipe}
      />
      <RecipeDetailsDialog
        recipe={viewingRecipe}
        onOpenChange={(open) => !open && setViewingRecipeId(null)}
        onToggleFavorite={toggleFavorite}
        favoritePending={favoriteRecipe.isPending || unfavoriteRecipe.isPending}
      />
      <BrewDialog
        open={brewDialogOpen}
        onOpenChange={(open) => {
          setBrewDialogOpen(open)
          if (!open) setBrewingRecipe(undefined)
        }}
        brew={null}
        defaultBeanId={bean.id}
        recipe={brewingRecipe}
      />
      <DeleteAlert
        open={deletingRecipe !== null}
        onOpenChange={(open) => !open && setDeletingRecipe(null)}
        description={`Delete "${deletingRecipe?.name}"? Existing brews keep their copied values.`}
        onConfirm={() => {
          if (deletingRecipe) removeRecipe.mutate({ path: { recipe_id: deletingRecipe.id } })
          setDeletingRecipe(null)
        }}
      />
      <DeleteAlert
        open={deletingLot !== null}
        onOpenChange={(open) => !open && setDeletingLot(null)}
        description="Delete this lot? Brews attributed to it keep their history."
        onConfirm={() => {
          if (deletingLot) removeLot.mutate({ path: { lot_id: deletingLot.id } })
          setDeletingLot(null)
        }}
      />
    </>
  )
}

/** Why a lot cannot be frozen in portions right now, or undefined if it can. */
function freezeBlocker(lot: BeanLotRead): string | undefined {
  if (lot.is_finished) return "The lot is finished"
  if (isFrozen(lot)) return "Already in the freezer"
  if (!lot.weight_grams) return "Set the lot's weight first"
  return undefined
}

/** Joins the parts that hold a value with " · ", dropping blanks and the "—" placeholder. */
function joinParts(parts: (string | null | undefined | false)[]): string {
  return parts.filter((part) => part && part !== "—").join(" · ")
}

function lotWeight(lot: BeanLotRead): string | null {
  return lot.weight_grams ? `${formatNumber(lot.weight_grams, 0)} g` : null
}

function lotPrice(lot: BeanLotRead): string | null {
  return lot.price ? formatNumber(lot.price, 2) : null
}

function lotStatus(lot: BeanLotRead) {
  if (lot.is_finished) return <Badge variant="outline">Finished</Badge>
  if (isFrozen(lot)) return <Badge variant="outline">Frozen</Badge>
  return <Badge variant="secondary">Open</Badge>
}

function recipeTarget(recipe: RecipeRead): string | null {
  if (recipe.yield_grams) return `${formatNumber(recipe.yield_grams)} g yield`
  if (recipe.water_grams) return `${formatNumber(recipe.water_grams)} g water`
  return null
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="grid gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-medium">{value || "—"}</span>
    </div>
  )
}
