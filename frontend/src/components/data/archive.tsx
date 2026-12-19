import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"

export function ShowArchivedSwitch({
  checked,
  onCheckedChange,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center gap-2">
      <Switch id="show-archived" checked={checked} onCheckedChange={onCheckedChange} />
      <Label htmlFor="show-archived">Show archived</Label>
    </div>
  )
}

export function ArchivedBadge({ row }: { row: { is_active: boolean } }) {
  return row.is_active ? null : <Badge variant="outline">Archived</Badge>
}
