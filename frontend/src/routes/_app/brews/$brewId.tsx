import {
  beansGetBeanOptions,
  brewMethodsListBrewMethodsOptions,
  brewsGetBrewOptions,
  equipmentListEquipmentOptions,
  lotsGetLotOptions,
  recipesGetRecipeOptions,
  tastingsDeleteTastingMutation,
  tastingsListTastingsOptions,
} from "@/client/@tanstack/react-query.gen"
import type { TastingRead } from "@/client/types.gen"
import { RecipeDialog } from "@/components/beans/recipe-dialog"
import { BrewDialog } from "@/components/brews/brew-dialog"
import { BrewDiagnostics } from "@/components/brews/diagnostics"
import { QuickTasting } from "@/components/brews/quick-tasting"
import { TastingDialog } from "@/components/brews/tasting-dialog"
import { DeleteAlert } from "@/components/data/delete-alert"
import { Metric } from "@/components/data/metric"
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
import { Skeleton } from "@/components/ui/skeleton"
import { StarRating } from "@/components/ui/star-rating"
import { canEdit, useCurrentUser } from "@/lib/auth"
import { TASTING_SCORES } from "@/lib/domain"
import { formatDate, formatDateTime, formatNumber, formatSeconds, humanize } from "@/lib/format"
import { useCrudFeedback } from "@/lib/mutations"
import { useMutation, useQuery } from "@tanstack/react-query"
import { Link, createFileRoute } from "@tanstack/react-router"
import { ArrowLeft, BookmarkPlus, Copy, Pencil, Plus } from "lucide-react"
import { useState } from "react"

export const Route = createFileRoute("/_app/brews/$brewId")({ component: BrewDetailPage })

function BrewDetailPage() {
  const { brewId } = Route.useParams()
  const id = Number(brewId)
  const { user } = useCurrentUser()
  const feedback = useCrudFeedback()

  const { data: brew, isLoading, isError } = useQuery(brewsGetBrewOptions({ path: { brew_id: id } }))
  const { data: tastings } = useQuery(tastingsListTastingsOptions({ path: { brew_id: id } }))
  const { data: methods } = useQuery(brewMethodsListBrewMethodsOptions())
  const { data: equipment } = useQuery(equipmentListEquipmentOptions())
  const { data: bean } = useQuery({
    ...beansGetBeanOptions({ path: { bean_id: brew?.bean_id ?? 0 } }),
    enabled: brew !== undefined,
  })
  const { data: lot } = useQuery({
    ...lotsGetLotOptions({ path: { lot_id: brew?.lot_id ?? 0 } }),
    enabled: brew?.lot_id != null,
  })
  const { data: sourceRecipe } = useQuery({
    ...recipesGetRecipeOptions({ path: { recipe_id: brew?.recipe_id ?? 0 } }),
    enabled: brew?.recipe_id != null,
  })

  const [brewDialogOpen, setBrewDialogOpen] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  const [recipeDialogOpen, setRecipeDialogOpen] = useState(false)
  const [tastingDialogOpen, setTastingDialogOpen] = useState(false)
  const [editingTasting, setEditingTasting] = useState<TastingRead | null>(null)
  const [deletingTasting, setDeletingTasting] = useState<TastingRead | null>(null)

  const removeTasting = useMutation({
    ...tastingsDeleteTastingMutation(),
    onSuccess: feedback.onSuccess("Tasting deleted"),
    onError: feedback.onError,
  })

  // A failed refetch keeps the old data on screen; the global toast reports it.
  if (isError && !brew) {
    return (
      <p className="text-muted-foreground">
        This brew could not be loaded.{" "}
        <Link to="/brews" className="text-primary underline-offset-4 hover:underline">
          All brews
        </Link>
      </p>
    )
  }
  if (isLoading || !brew) {
    return <Skeleton className="h-64 w-full" />
  }

  const method = methods?.find((item) => item.id === brew.method_id)
  const grinder = equipment?.find((item) => item.id === brew.grinder_id)
  // You may taste a brew at most once, so route to editing your own tasting.
  const myTasting = tastings?.find((tasting) => tasting.user_id === user?.id)
  const lotLabel = lot
    ? [
        lot.roast_date ? `roasted ${formatDate(lot.roast_date)}` : null,
        lot.weight_grams ? `${lot.weight_grams} g` : null,
      ]
        .filter(Boolean)
        .join(" · ") || `Lot #${lot.id}`
    : "—"

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
        <Link to="/brews">
          <ArrowLeft className="size-4" />
          All brews
        </Link>
      </Button>

      <PageHeader
        title={bean ? bean.name : "Brew"}
        description={[
          bean?.roaster.name,
          method?.name,
          formatDateTime(brew.brewed_at),
          `by ${brew.author.username}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setDuplicating(true)
                setBrewDialogOpen(true)
              }}
            >
              <Copy className="size-4" />
              Brew again
            </Button>
            <Button variant="outline" onClick={() => setRecipeDialogOpen(true)}>
              <BookmarkPlus className="size-4" />
              Save as recipe
            </Button>
            {canEdit(brew, user) ? (
              <Button
                variant="outline"
                onClick={() => {
                  setDuplicating(false)
                  setBrewDialogOpen(true)
                }}
              >
                <Pencil className="size-4" />
                Edit brew
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Preparation</CardTitle>
            {sourceRecipe ? (
              <CardDescription>Started from recipe: {sourceRecipe.name}</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Metric label="Dose" value={`${formatNumber(brew.dose_grams)} g`} />
            <Metric
              label="Yield"
              value={brew.yield_grams ? `${formatNumber(brew.yield_grams)} g` : "—"}
            />
            <Metric
              label="Water"
              value={brew.water_grams ? `${formatNumber(brew.water_grams)} g` : "—"}
            />
            <Metric
              label="Ratio"
              value={brew.ratio ? `1:${formatNumber(brew.ratio, 2)}` : "—"}
            />
            <Metric label="Time" value={formatSeconds(brew.brew_time_seconds)} />
            <Metric label="Bloom" value={formatSeconds(brew.bloom_seconds)} />
            <Metric
              label="Temp"
              value={
                brew.water_temp_celsius ? `${formatNumber(brew.water_temp_celsius)} °C` : "—"
              }
            />
            <Metric label="Grinder" value={grinder?.name ?? "—"} />
            <Metric label="Setting" value={brew.grind_setting ?? "—"} />
            {brew.lot_id ? <Metric label="Lot" value={lotLabel} /> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Extraction</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid grid-cols-2 gap-4">
              <Metric label="TDS" value={formatNumber(brew.tds_percent, 2)} />
              <Metric
                label="Yield %"
                value={formatNumber(brew.extraction_yield_percent, 2)}
              />
            </div>
            <BrewDiagnostics brew={brew} />
          </CardContent>
        </Card>
      </div>

      {brew.notes ? (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Notes</CardTitle>
          </CardHeader>
          <CardContent className="whitespace-pre-wrap text-sm">{brew.notes}</CardContent>
        </Card>
      ) : null}

      <div className="mt-8 mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Tastings</h2>
        <div className="flex items-center gap-3">
          <QuickTasting brewId={id} tasting={myTasting} size={20} />
          <Button
            variant="outline"
            onClick={() => {
              setEditingTasting(myTasting ?? null)
              setTastingDialogOpen(true)
            }}
          >
            {myTasting ? <Pencil className="size-4" /> : <Plus className="size-4" />}
            {myTasting ? "Edit your tasting" : "Add tasting"}
          </Button>
        </div>
      </div>

      {tastings && tastings.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {tastings.map((tasting) => (
            <Card key={tasting.id}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  Overall
                  {tasting.overall ? (
                    <StarRating value={tasting.overall} readOnly size={16} />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </CardTitle>
                <CardDescription>
                  {tasting.author.username}
                </CardDescription>
                <CardAction>
                  <RowActions
                    canEdit={canEdit(tasting, user)}
                    onEdit={() => {
                      setEditingTasting(tasting)
                      setTastingDialogOpen(true)
                    }}
                    onDelete={() => setDeletingTasting(tasting)}
                  />
                </CardAction>
              </CardHeader>
              <CardContent className="grid gap-3">
                <div className="grid gap-1.5">
                  {TASTING_SCORES.filter((score) => tasting[score] !== null).map((score) => (
                    <div key={score} className="flex items-center gap-2 text-sm">
                      <span className="w-24 shrink-0 text-muted-foreground">
                        {humanize(score)}
                      </span>
                      <StarRating value={tasting[score] ?? 0} readOnly size={16} />
                    </div>
                  ))}
                </div>

                {tasting.descriptors && tasting.descriptors.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {tasting.descriptors.map((descriptor) => (
                      <Badge key={descriptor} variant="secondary">
                        {descriptor}
                      </Badge>
                    ))}
                  </div>
                ) : null}

                {tasting.notes ? (
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                    {tasting.notes}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Nobody has tasted this brew yet.
        </div>
      )}

      <BrewDialog
        open={brewDialogOpen}
        onOpenChange={(open) => {
          setBrewDialogOpen(open)
          if (!open) setDuplicating(false)
        }}
        brew={duplicating ? null : brew}
        prefillFrom={duplicating ? brew : undefined}
      />
      <RecipeDialog
        open={recipeDialogOpen}
        onOpenChange={setRecipeDialogOpen}
        beanId={brew.bean_id}
        suggestedName={`${bean?.name ?? "Bean"}: recipe`}
        recipe={null}
        prefillFrom={brew}
      />
      <TastingDialog
        open={tastingDialogOpen}
        onOpenChange={setTastingDialogOpen}
        brewId={id}
        tasting={editingTasting}
      />
      <DeleteAlert
        open={deletingTasting !== null}
        onOpenChange={(open) => !open && setDeletingTasting(null)}
        description="Delete this tasting?"
        onConfirm={() => {
          if (deletingTasting) {
            removeTasting.mutate({ path: { tasting_id: deletingTasting.id } })
          }
          setDeletingTasting(null)
        }}
      />
    </>
  )
}
