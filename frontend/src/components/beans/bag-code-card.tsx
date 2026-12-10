import {
  lotsFindLotByCodeOptions,
  lotsUpdateLotMutation,
} from "@/client/@tanstack/react-query.gen"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { canEdit, useCurrentUser } from "@/lib/auth"
import { isFrozen } from "@/lib/domain"
import { formatDate, humanize, todayInput } from "@/lib/format"
import { useCrudFeedback } from "@/lib/mutations"
import { useMutation, useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { Snowflake } from "lucide-react"

interface BagCodeCardProps {
  code: string
  /** Say so when nothing matches; off while other search results are showing. */
  showNotFound: boolean
}

/** The frozen bag a code written on it belongs to, with a one-click unfreeze. */
export function BagCodeCard({ code, showNotFound }: BagCodeCardProps) {
  const { user } = useCurrentUser()
  const feedback = useCrudFeedback()
  const { data, isLoading } = useQuery(lotsFindLotByCodeOptions({ query: { frozen_id: code } }))
  const unfreeze = useMutation({
    ...lotsUpdateLotMutation(),
    onSuccess: feedback.onSuccess("Bag unfrozen"),
    onError: feedback.onError,
  })

  const lot = data?.[0]
  if (isLoading) return null
  if (!lot) {
    return showNotFound ? (
      <p className="mb-6 text-sm text-muted-foreground">
        No bag with the code <span className="font-mono">{code.toLowerCase()}</span>.
      </p>
    ) : null
  }

  const details = [
    lot.weight_grams ? `${lot.weight_grams} g` : null,
    lot.freeze_date ? `frozen on ${formatDate(lot.freeze_date)}` : null,
    lot.freezing_storage_type ? humanize(lot.freezing_storage_type) : null,
  ].filter(Boolean)

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <Snowflake className="size-4" />
          Bag <span className="font-mono">{lot.frozen_id}</span>
          {lot.is_finished ? (
            <Badge variant="outline">Finished</Badge>
          ) : isFrozen(lot) ? (
            <Badge variant="outline">Frozen</Badge>
          ) : (
            <Badge variant="secondary">Unfrozen on {formatDate(lot.unfreeze_date)}</Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <p className="text-sm">
          <span className="font-medium">{lot.bean.name}</span>
          <span className="text-muted-foreground"> · {lot.bean.roaster.name}</span>
          {details.length ? (
            <span className="block text-muted-foreground">{details.join(" · ")}</span>
          ) : null}
        </p>
        <div className="flex flex-wrap gap-2">
          {isFrozen(lot) && canEdit(lot, user) ? (
            <Button
              size="sm"
              disabled={unfreeze.isPending}
              onClick={() =>
                unfreeze.mutate({ path: { lot_id: lot.id }, body: { unfreeze_date: todayInput() } })
              }
            >
              Unfreeze today
            </Button>
          ) : null}
          <Button size="sm" variant="outline" asChild>
            <Link to="/beans/$beanId" params={{ beanId: String(lot.bean_id) }}>
              View coffee
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
