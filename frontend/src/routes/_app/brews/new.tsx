import {
  beansListBeansOptions,
  brewMethodsListBrewMethodsOptions,
  brewsCreateBrewMutation,
  brewsGetBrewOptions,
  lotsListLotsOptions,
  recipesCreateBrewFromRecipeMutation,
  recipesGetRecipeOptions,
} from "@/client/@tanstack/react-query.gen"
import type { BrewRead, RecipeRead } from "@/client/types.gen"
import {
  BeanField,
  BrewedAtField,
  LotField,
  NotesField,
  TdsField,
} from "@/components/brews/brew-form"
import { BrewTimer, type TimerPhase } from "@/components/brews/brew-timer"
import {
  BloomField,
  BrewTimeField,
  DoseField,
  GrindSettingField,
  GrinderField,
  MethodField,
  WaterField,
  WaterTempField,
  YieldField,
} from "@/components/brews/preparation-fields"
import { DeleteAlert } from "@/components/data/delete-alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Form } from "@/components/ui/form"
import { Skeleton } from "@/components/ui/skeleton"
import { useCurrentUser } from "@/lib/auth"
import {
  type BrewFormValues,
  CLEARABLE,
  EMPTY_BREW,
  brewMeasures,
  brewSchema,
  preparationValues,
} from "@/lib/brew-form"
import { isFrozen } from "@/lib/domain"
import { patchBody, stripEmpty } from "@/lib/format"
import { submitAndClose, useCrudFeedback } from "@/lib/mutations"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQuery } from "@tanstack/react-query"
import {
  createFileRoute,
  useBlocker,
  useCanGoBack,
  useNavigate,
  useRouter,
} from "@tanstack/react-router"
import { ArrowLeft, Loader2 } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

const id = z.number().int().positive().optional().catch(undefined)

export const Route = createFileRoute("/_app/brews/new")({
  /** `bean` preselects a bean, `recipe` brews from a recipe, `from` brews an earlier brew again. */
  validateSearch: z.object({ bean: id, recipe: id, from: id }),
  component: NewBrewPage,
})

function NewBrewPage() {
  const { bean, recipe, from } = Route.useSearch()
  const leave = useLeave()
  const recipeQuery = useQuery({
    ...recipesGetRecipeOptions({ path: { recipe_id: recipe ?? 0 } }),
    enabled: recipe !== undefined,
  })
  const brewQuery = useQuery({
    ...brewsGetBrewOptions({ path: { brew_id: from ?? 0 } }),
    enabled: recipe === undefined && from !== undefined,
  })
  const query = recipe !== undefined ? recipeQuery : from !== undefined ? brewQuery : null

  const title =
    recipe !== undefined
      ? `Brew from ${recipeQuery.data?.name ?? "a recipe"}`
      : from !== undefined
        ? "Brew again"
        : "Log a brew"

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="-ml-2 shrink-0"
          aria-label="Back"
          onClick={() => leave(false)}
        >
          <ArrowLeft className="size-5" />
        </Button>
        <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight">{title}</h1>
      </div>

      {/* The form copies its source once, so wait for a fresh answer instead of a cached one. */}
      {query && !query.isFetchedAfterMount ? (
        <Skeleton className="h-64 w-full" />
      ) : query && !query.data ? (
        <p className="text-muted-foreground">
          {recipe !== undefined ? "This recipe" : "This brew"} could not be loaded.
        </p>
      ) : (
        <NewBrewForm
          key={`${bean}-${recipe}-${from}`}
          beanId={bean}
          recipe={recipe !== undefined ? recipeQuery.data : undefined}
          from={recipe === undefined && from !== undefined ? brewQuery.data : undefined}
        />
      )}
    </div>
  )
}

function useLeave() {
  const navigate = useNavigate()
  const router = useRouter()
  const canGoBack = useCanGoBack()
  // Opened from a home-screen shortcut there is nothing to go back to.
  return (ignoreBlocker: boolean) => {
    if (canGoBack) router.history.back({ ignoreBlocker })
    else navigate({ to: "/brews", replace: true, ignoreBlocker })
  }
}

/** Under "More details", with whichever of water and yield the method does not lead with. */
const MORE_FIELDS = new Set([
  "water_temp_celsius",
  "brew_time_seconds",
  "bloom_seconds",
  "tds_percent",
  "brewed_at",
  "notes",
])

interface NewBrewFormProps {
  beanId?: number
  recipe?: RecipeRead
  from?: BrewRead
}

function NewBrewForm({ beanId: presetBeanId, recipe, from }: NewBrewFormProps) {
  const feedback = useCrudFeedback()
  const leave = useLeave()
  const { user } = useCurrentUser()

  // "Brew again" starts without a TDS or a date: those belong to the earlier cup.
  const [initial] = useState<BrewFormValues>(() =>
    from
      ? {
          ...preparationValues(from),
          lot_id: from.lot_id ? String(from.lot_id) : "",
          notes: from.notes ?? "",
        }
      : recipe
        ? preparationValues(recipe)
        : { ...EMPTY_BREW, bean_id: presetBeanId ? String(presetBeanId) : "" },
  )
  const form = useForm<BrewFormValues>({
    resolver: zodResolver(brewSchema),
    defaultValues: initial,
  })
  const [timer, setTimer] = useState<TimerPhase>("idle")
  const timing = timer === "running"
  // A measured time can equal the recipe's, which would not count as a change.
  const unsaved = form.formState.isDirty || timer !== "idle"

  // Only a blank form narrows to beans with an open lot: otherwise the preselected bean might
  // be missing from the list.
  const blank = initial.bean_id === ""
  const [showAllBeans, setShowAllBeans] = useState(false)
  const { data: beans } = useQuery(
    beansListBeansOptions({ query: { open_lot: blank && !showAllBeans } }),
  )

  // Default the lot to the bean's most recent open one, once per bean so a manual choice stays.
  // It also clears a stale lot when the bean changes. "Brew again" keeps the copied lot.
  const beanId = form.watch("bean_id")
  const { data: lots, isFetchedAfterMount: lotsFetched } = useQuery({
    ...lotsListLotsOptions({ path: { bean_id: Number(beanId) } }),
    enabled: beanId !== "",
  })
  const autoLotBeanRef = useRef(from ? initial.bean_id : null)
  useEffect(() => {
    if (beanId === "" || autoLotBeanRef.current === beanId) return
    if (!lots || !lotsFetched || !user) {
      // Never send the previous bean's lot while this one's are loading.
      autoLotBeanRef.current = null
      form.setValue("lot_id", "")
      return
    }
    autoLotBeanRef.current = beanId
    // Lots are shared: only default to a bag of your own.
    const open = lots.find((lot) => lot.user_id === user.id && !lot.is_finished && !isFrozen(lot))
    // As the field's default, so it does not count as something the user typed.
    form.resetField("lot_id", { defaultValue: open ? String(open.id) : "" })
  }, [beanId, lots, lotsFetched, user, form])

  // Espresso is measured by what lands in the cup, everything else by the water poured.
  const { data: methods } = useQuery(brewMethodsListBrewMethodsOptions())
  const methodId = form.watch("method_id")
  const isEspresso =
    methods?.find((method) => String(method.id) === methodId)?.category === "espresso"
  const methodsLoaded = methods !== undefined
  const otherMass = isEspresso ? "water_grams" : "yield_grams"

  const [moreOpen, setMoreOpen] = useState(
    Object.entries(initial).some(([name, value]) => MORE_FIELDS.has(name) && value !== ""),
  )
  // Never submit a mass the user can't see: switching method can move a filled one in there.
  useEffect(() => {
    if (methodsLoaded && form.getValues(otherMass) !== "") setMoreOpen(true)
  }, [methodsLoaded, otherMass, form])

  const create = useMutation({
    ...brewsCreateBrewMutation(),
    onSuccess: feedback.onSuccess("Brew logged"),
    onError: feedback.onError,
  })
  const createFromRecipe = useMutation({
    ...recipesCreateBrewFromRecipeMutation(),
    onSuccess: feedback.onSuccess("Brew logged"),
    onError: feedback.onError,
  })
  const isPending = create.isPending || createFromRecipe.isPending

  const blocker = useBlocker({
    shouldBlockFn: () => unsaved,
    enableBeforeUnload: () => unsaved,
    withResolver: true,
  })

  // From an effect, because the user may go back while the save is still running: it does not run
  // once the page is gone, and it sees a "Discard?" prompt that opened meanwhile.
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    if (!saved) return
    if (blocker.status === "blocked") blocker.proceed()
    else leave(true)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per save
  }, [saved])

  function onSubmit(values: BrewFormValues) {
    const measures = brewMeasures(values)
    const dose_grams = Number(values.dose_grams)
    // A brew from a recipe patches its snapshot: a cleared field overrides the recipe with null.
    const request = recipe
      ? createFromRecipe.mutateAsync({
          path: { recipe_id: recipe.id },
          body: { ...patchBody(measures, CLEARABLE), dose_grams },
        })
      : create.mutateAsync({
          body: {
            ...stripEmpty(measures),
            bean_id: Number(values.bean_id),
            method_id: Number(values.method_id),
            dose_grams,
          },
        })
    return submitAndClose(request, () => setSaved(true))
  }

  return (
    <>
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit, (errors) => {
            if (Object.keys(errors).some((name) => MORE_FIELDS.has(name) || name === otherMass)) {
              setMoreOpen(true)
            }
          })}
          className="grid grid-cols-1 gap-4"
        >
          {recipe?.notes ? (
            <div className="grid gap-1 rounded-md border bg-muted/40 p-3">
              <span className="text-xs font-medium text-muted-foreground">Recipe notes</span>
              <p className="text-sm whitespace-pre-wrap">{recipe.notes}</p>
            </div>
          ) : null}

          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <BeanField
              beans={beans}
              disabled={recipe !== undefined}
              description={recipe ? "The bean is set by the recipe." : undefined}
            >
              {blank ? (
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Checkbox
                    checked={showAllBeans}
                    onCheckedChange={(checked) => setShowAllBeans(checked === true)}
                  />
                  Show beans without an open lot
                </label>
              ) : null}
            </BeanField>
            {/* Not with a cached list: the default above would replace a choice made from it. */}
            {lotsFetched ? <LotField /> : null}
            <MethodField
              disabled={recipe !== undefined}
              description={recipe ? "The method is set by the recipe." : undefined}
              keepId={recipe?.method_id}
            />
          </div>

          <div className="grid grid-cols-2 items-start gap-4">
            <DoseField />
            {isEspresso ? <YieldField /> : <WaterField />}
            <GrinderField />
            <GrindSettingField />
          </div>

          <BrewTimer
            phase={timer}
            onPhaseChange={setTimer}
            bloomLabel={isEspresso ? "Pre-infusion" : "Bloom"}
            target={initial.brew_time_seconds}
            bloomTarget={initial.bloom_seconds}
          />

          <details
            open={moreOpen}
            onToggle={(event) => setMoreOpen(event.currentTarget.open)}
            // The browser can't show its message on a field inside a closed section.
            onInvalidCapture={(event) => {
              event.currentTarget.open = true
            }}
            className="rounded-md border px-3"
          >
            <summary className="cursor-pointer py-3 text-sm font-medium">More details</summary>
            <div className="grid grid-cols-1 items-start gap-4 pb-4 sm:grid-cols-2">
              {isEspresso ? <WaterField /> : <YieldField description="Beverage in the cup." />}
              <WaterTempField />
              <BrewTimeField />
              <BloomField />
              <TdsField />
              <BrewedAtField />
              <NotesField />
            </div>
          </details>

          <div className="sticky bottom-0 z-10 -mx-4 -mb-4 border-t bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:static md:m-0 md:border-0 md:p-0">
            <Button type="submit" className="w-full md:w-auto" disabled={isPending || timing}>
              {isPending ? <Loader2 className="animate-spin" /> : null}
              {timing ? "Stop the timer to save" : "Log brew"}
            </Button>
          </div>
        </form>
      </Form>

      <DeleteAlert
        open={blocker.status === "blocked"}
        onOpenChange={(open) => !open && blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
        title="Discard this brew?"
        description="What you have filled in will be lost."
        confirmLabel="Discard"
      />
    </>
  )
}
