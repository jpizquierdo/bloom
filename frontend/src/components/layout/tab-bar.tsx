import { Button } from "@/components/ui/button"
import { useSidebar } from "@/components/ui/sidebar"
import { Link } from "@tanstack/react-router"
import { Bean, Coffee, House, type LucideIcon, Menu, Plus } from "lucide-react"

const TAB =
  "flex h-14 flex-1 flex-col items-center justify-center gap-1 text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[active]:font-medium data-[active]:text-primary"

/** Phone navigation: the daily pages, a button to log a brew, and the sidebar for the rest. */
export function TabBar() {
  const { setOpenMobile } = useSidebar()

  return (
    <nav
      aria-label="Main"
      className="sticky bottom-0 z-10 flex items-center border-t bg-background pb-[env(safe-area-inset-bottom)]"
    >
      <Tab title="Home" to="/" icon={House} />
      <Tab title="Beans" to="/beans" icon={Bean} />
      <div className="flex flex-1 justify-center">
        <Button asChild size="icon" className="size-11 rounded-full">
          <Link to="/brews/new" aria-label="Log brew">
            <Plus className="size-5" />
          </Link>
        </Button>
      </div>
      <Tab title="Brews" to="/brews" icon={Coffee} />
      <button
        type="button"
        className={TAB}
        aria-haspopup="dialog"
        onClick={() => setOpenMobile(true)}
      >
        <Menu className="size-5" />
        More
      </button>
    </nav>
  )
}

function Tab({ title, to, icon: Icon }: { title: string; to: string; icon: LucideIcon }) {
  return (
    <Link
      to={to}
      className={TAB}
      activeOptions={{ exact: to === "/" }}
      activeProps={{ "data-active": true }}
    >
      <Icon className="size-5" />
      {title}
    </Link>
  )
}
