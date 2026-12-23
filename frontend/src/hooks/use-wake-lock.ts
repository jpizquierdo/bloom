import { useEffect } from "react"

/** Keeps the screen on while `active`. Needs HTTPS; where it is missing or refused, nothing happens. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return
    let lock: WakeLockSentinel | undefined
    let ended = false

    // The browser drops the lock whenever the page is hidden, so ask again on return.
    async function request() {
      if (document.visibilityState !== "visible") return
      try {
        const granted = await navigator.wakeLock.request("screen")
        if (ended) granted.release()
        else lock = granted
      } catch {
        // Refused, for example in low power mode: the timer works without it.
      }
    }

    request()
    document.addEventListener("visibilitychange", request)
    return () => {
      ended = true
      document.removeEventListener("visibilitychange", request)
      lock?.release()
    }
  }, [active])
}
