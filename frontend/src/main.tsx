import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider, createRouter } from "@tanstack/react-router"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { toast } from "sonner"

import { PageError } from "@/components/layout/page-error"
import { errorMessage } from "@/lib/api"
import { isLoggedIn } from "@/lib/token"
import "@/index.css"
import { routeTree } from "@/routeTree.gen"

// An installed app has no reload button, so coming back to it (or back online) refreshes the
// page. Not under an open dialog: a row that changed would reset the form being filled in.
const noOpenDialog = () => document.querySelector("[role=dialog]") === null

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    // Otherwise a failed list just reads as empty. After a 401 the token is already gone
    // and the user is on their way to /login, so stay quiet. The message is the toast id,
    // so a page whose queries all fail the same way shows it once.
    onError: (error) => {
      if (!isLoggedIn()) return
      const message = errorMessage(error, "Could not load data")
      toast.error(message, { id: message })
    },
  }),
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: noOpenDialog,
      refetchOnReconnect: noOpenDialog,
    },
  },
})

const router = createRouter({ routeTree, defaultPreload: "intent", defaultErrorComponent: PageError })

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
