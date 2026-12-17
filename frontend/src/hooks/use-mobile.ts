import * as React from "react"

const MOBILE_BREAKPOINT = 768

const query = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)

function subscribe(onChange: () => void) {
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

/** Read synchronously, so a phone never renders one frame of the desktop layout. */
export function useIsMobile() {
  return React.useSyncExternalStore(subscribe, () => query.matches)
}
