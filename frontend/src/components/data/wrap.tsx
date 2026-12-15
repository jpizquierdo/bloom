import { cn } from "@/lib/utils"
import type { ReactNode } from "react"

/**
 * Long free text in a table cell. Cells are `nowrap`, so without this a long name, email or URL
 * widens the table and pushes its last columns (often the actions) out of view. The minimum width
 * stops a narrow window from squeezing the column to a few letters per line.
 */
export function Wrap({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("block min-w-48 whitespace-normal wrap-anywhere", className)}>
      {children}
    </span>
  )
}
