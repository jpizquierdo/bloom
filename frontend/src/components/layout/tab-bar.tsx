import { BrewDialog } from "@/components/brews/brew-dialog"
import { Button } from "@/components/ui/button"
import { useSidebar } from "@/components/ui/sidebar"
import { Link } from "@tanstack/react-router"
import { Bean, Coffee, LayoutDashboard, type LucideIcon, Menu, Plus } from "lucide-react"
import { useState } from "react"

const TAB =
  "flex h-14 flex-1 flex-col items-center justify-center gap-1 text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[active]:font-medium data-[active]:text-primary"

/** Phone navigation: the daily pages, a button to log a brew, and the sidebar for the rest. */
export function TabBar() {
  const { isMobile, setOpenMobile } = useSidebar()
  const [logging, setLogging] = useState(false)

  return (
    <>
      {isMobile ? (
        <nav
          aria-label="Main"
          className="sticky bottom-0 z-10 flex items-center border-t bg-background pb-[env(safe-area-inset-bottom)]"
        >
          <Tab title="Home" to="/" icon={LayoutDashboard} />
          <Tab title="Beans" to="/beans" icon={Bean} />
          <div className="flex flex-1 justify-center">
            <Button
              size="icon"
              className="size-11 rounded-full"
              aria-label="Log brew"
              onClick={() => setLogging(true)}
            >
              <Plus className="size-5" />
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
      ) : null}
      {/* Outside the nav, so rotating to the desktop layout keeps a half-filled form. Mounted only
          while open: closed, it would keep fetching the last bean's lots on every page. */}
      {logging ? <BrewDialog open onOpenChange={setLogging} brew={null} /> : null}
    </>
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
