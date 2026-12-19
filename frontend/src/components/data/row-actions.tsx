import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Archive, ArchiveRestore, Copy, MoreHorizontal, Pencil, Trash2 } from "lucide-react"
import type { ReactNode } from "react"

interface AdditionalRowAction {
  label: string
  icon?: ReactNode
  onSelect: () => void
  /** Shown greyed out with this explanation, instead of hiding an action the user may expect. */
  disabledReason?: string
}

interface RowActionsProps {
  onEdit: () => void
  onDelete: () => void
  /** Edit and delete are hidden for rows the current user does not own. */
  canEdit: boolean
  deleteLabel?: string
  /** Optional create-from-existing action, available independently of edit ownership. */
  onDuplicate?: () => void
  duplicateLabel?: string
  additionalActions?: AdditionalRowAction[]
  /** Offers Archive / Unarchive to whoever can edit (brew methods and grinders, decision 28). */
  onToggleArchived?: () => void
  isArchived?: boolean
}

export function RowActions({
  onEdit,
  onDelete,
  canEdit,
  deleteLabel = "Delete",
  onDuplicate,
  duplicateLabel = "Duplicate",
  additionalActions = [],
  onToggleArchived,
  isArchived = false,
}: RowActionsProps) {
  if (!canEdit && !onDuplicate && additionalActions.length === 0) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Row actions"
          onClick={(event) => event.stopPropagation()}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
        {canEdit ? (
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil className="size-4" />
            Edit
          </DropdownMenuItem>
        ) : null}
        {onDuplicate ? (
          <DropdownMenuItem onSelect={onDuplicate}>
            <Copy className="size-4" />
            {duplicateLabel}
          </DropdownMenuItem>
        ) : null}
        {additionalActions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            onSelect={action.onSelect}
            disabled={action.disabledReason !== undefined}
          >
            {action.icon}
            {action.disabledReason ? (
              <span className="flex flex-col">
                {action.label}
                <span className="text-xs">{action.disabledReason}</span>
              </span>
            ) : (
              action.label
            )}
          </DropdownMenuItem>
        ))}
        {canEdit && onToggleArchived ? (
          <DropdownMenuItem onSelect={onToggleArchived}>
            {isArchived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
            {isArchived ? "Unarchive" : "Archive"}
          </DropdownMenuItem>
        ) : null}
        {canEdit ? (
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>
            <Trash2 className="size-4" />
            {deleteLabel}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
