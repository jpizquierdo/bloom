import { AppSidebar } from "@/components/layout/app-sidebar"
import { Brand } from "@/components/layout/brand"
import { TabBar } from "@/components/layout/tab-bar"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { useIsMobile } from "@/hooks/use-mobile"
import { isLoggedIn } from "@/lib/token"
import { Outlet, createFileRoute, redirect, useRouterState } from "@tanstack/react-router"

export const Route = createFileRoute("/_app")({
  component: AppLayout,
  beforeLoad: () => {
    if (!isLoggedIn()) throw redirect({ to: "/login" })
  },
})

function AppLayout() {
  const isMobile = useIsMobile()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  // On phones, logging a brew takes the whole screen; its page has its own way back.
  const fullScreen = isMobile && pathname === "/brews/new"

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        {fullScreen ? null : (
          <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
            {isMobile ? (
              <Brand />
            ) : (
              <>
                <SidebarTrigger className="-ml-1" />
                <Separator orientation="vertical" className="mr-2 h-4" />
              </>
            )}
            <div className="ml-auto">
              <ThemeToggle />
            </div>
          </header>
        )}
        <div className="flex-1 p-4 md:p-6">
          <Outlet />
        </div>
        {isMobile && !fullScreen ? <TabBar /> : null}
      </SidebarInset>
    </SidebarProvider>
  )
}
