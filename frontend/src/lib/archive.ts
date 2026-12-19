/** Brew methods and grinders are archived instead of deleted (decision 28). */
interface Archivable {
  id: number
  is_active: boolean
}

/** Catalog pages hide archived rows unless "Show archived" is on. */
export function visibleRows<T extends Archivable>(rows: T[] | undefined, showArchived: boolean) {
  return showArchived ? rows : rows?.filter((row) => row.is_active)
}

/** Pickers offer active rows, plus the edited record's own value even if it's archived. */
export function pickable<T extends Archivable>(rows: T[] | undefined, keepId?: number | null) {
  return (rows ?? []).filter((row) => row.is_active || row.id === keepId)
}

export function optionLabel(row: { name: string; is_active: boolean }) {
  return row.is_active ? row.name : `${row.name} (archived)`
}
