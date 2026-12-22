import { Button } from "@/components/ui/button"

/** A page that failed to load or render. An installed app has no reload button of its own. */
export function PageError() {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 py-16 text-center">
      <p className="text-muted-foreground">This page could not be loaded.</p>
      <Button onClick={() => window.location.reload()}>Reload</Button>
    </div>
  )
}
