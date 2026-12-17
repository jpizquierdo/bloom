import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsMobile } from "@/hooks/use-mobile"
import { cn } from "@/lib/utils"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  type ColumnDef,
  type RowData,
  type SortingState,
  columnFilteringFeature,
  createFilteredRowModel,
  createSortedRowModel,
  filterFn_includesString,
  flexRender,
  globalFilteringFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  useTable,
} from "@tanstack/react-table"
import { ArrowUpDown } from "lucide-react"
import { type ReactNode, useState } from "react"

// The "auto" sort and filter only pick from what is registered here: these are the ones
// table v8 chose automatically.
const features = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    text: sortFn_text,
    datetime: sortFn_datetime,
    basic: sortFn_basic,
  },
  filterFns: { includesString: filterFn_includesString },
})

export type TableColumn<TData extends RowData> = ColumnDef<typeof features, TData, unknown>

interface DataTableProps<TData extends RowData> {
  columns: TableColumn<TData>[]
  data: TData[] | undefined
  isLoading?: boolean
  /** Placeholder for the search box; omit to hide the box entirely. */
  searchPlaceholder?: string
  emptyMessage?: string
  toolbar?: ReactNode
  onRowClick?: (row: TData) => void
  /** On phones, render each row as this card instead of a table row. */
  mobileCard?: (row: TData) => ReactNode
  /** Hide the "N of M rows" line, e.g. when a server-paged list shows its own count. */
  hideRowCount?: boolean
}

export function DataTable<TData extends RowData>({
  columns,
  data,
  isLoading,
  searchPlaceholder,
  emptyMessage = "Nothing here yet.",
  toolbar,
  onRowClick,
  mobileCard,
  hideRowCount,
}: DataTableProps<TData>) {
  const isMobile = useIsMobile()
  const [sorting, setSorting] = useState<SortingState>([])
  const [globalFilter, setGlobalFilter] = useState("")

  const table = useTable({
    features,
    data: data ?? [],
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
  })

  return (
    <div className="grid gap-4">
      {(searchPlaceholder || toolbar) && (
        <div className="flex flex-wrap items-center gap-2">
          {searchPlaceholder ? (
            <Input
              value={globalFilter}
              onChange={(event) => setGlobalFilter(event.target.value)}
              placeholder={searchPlaceholder}
              className="max-w-xs"
            />
          ) : null}
          {toolbar ? <div className="flex items-center gap-2">{toolbar}</div> : null}
        </div>
      )}

      {isMobile && mobileCard ? (
        <div className="grid grid-cols-1 gap-3">
          {isLoading ? (
            ["a", "b", "c"].map((key) => <Skeleton key={key} className="h-24 w-full rounded-lg" />)
          ) : table.getRowModel().rows.length === 0 ? (
            <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
              {emptyMessage}
            </div>
          ) : (
            table.getRowModel().rows.map((row) => (
              <div
                key={row.id}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                className={cn("rounded-lg border bg-card p-4", onRowClick && "cursor-pointer")}
              >
                {mobileCard(row.original)}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="hover:bg-transparent">
                  {headerGroup.headers.map((header) => (
                    <TableHead key={header.id}>
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="-ml-3 h-8"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          <ArrowUpDown className="size-3.5 opacity-50" />
                        </Button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>

            <TableBody>
              {isLoading ? (
                ["a", "b", "c"].map((rowKey) => (
                  <TableRow key={rowKey}>
                    {table.getAllColumns().map((column) => (
                      <TableCell key={column.id}>
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : table.getRowModel().rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell
                    colSpan={columns.length}
                    className="h-28 text-center text-muted-foreground"
                  >
                    {emptyMessage}
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                    className={onRowClick ? "cursor-pointer" : undefined}
                  >
                    {row.getAllCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {!hideRowCount && !isLoading && data && data.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          {table.getFilteredRowModel().rows.length} of {data.length} row
          {data.length === 1 ? "" : "s"}
        </p>
      ) : null}
    </div>
  )
}
