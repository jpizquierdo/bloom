import { Button } from "@/components/ui/button"
import { useWakeLock } from "@/hooks/use-wake-lock"
import type { BrewFormValues } from "@/lib/brew-form"
import { formatSeconds } from "@/lib/format"
import { Play, RotateCcw, Square } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useFormContext, useWatch } from "react-hook-form"

export type TimerPhase = "idle" | "running" | "done"

const DOUBLE_TAP_MS = 1000

interface BrewTimerProps {
  phase: TimerPhase
  onPhaseChange: (phase: TimerPhase) => void
  /** What the first phase of the brew is called for this method. */
  bloomLabel: string
  /** Form values copied from a recipe or an earlier brew; "" when there is none. */
  target: string
  bloomTarget: string
}

/** Times a brew into the brew time and bloom fields, which stay editable by hand. */
export function BrewTimer({
  phase,
  onPhaseChange,
  bloomLabel,
  target,
  bloomTarget,
}: BrewTimerProps) {
  const form = useFormContext<BrewFormValues>()
  const { isSubmitted } = form.formState
  const [brewTime, bloom] = useWatch({
    control: form.control,
    name: ["brew_time_seconds", "bloom_seconds"],
  })
  // Wall-clock time, so the count is right after the phone was locked or the app left.
  const [startedAt, setStartedAt] = useState(0)
  const [now, setNow] = useState(0)
  const [bloomMarked, setBloomMarked] = useState(false)
  const lastPress = useRef(0)
  const running = phase === "running"
  useWakeLock(running)

  useEffect(() => {
    if (!running) return
    const interval = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(interval)
  }, [running])

  const secondsAt = (time: number) => Math.max(0, Math.floor((time - startedAt) / 1000))
  // The form rejects 0 seconds.
  const measured = () => String(Math.max(1, secondsAt(Date.now())))
  const fill = (name: "brew_time_seconds" | "bloom_seconds", value: string) =>
    form.setValue(name, value, { shouldDirty: true })

  function start() {
    if (bloomMarked) fill("bloom_seconds", "")
    setBloomMarked(false)
    setStartedAt(Date.now())
    setNow(Date.now())
    onPhaseChange("running")
  }

  function stop() {
    fill("brew_time_seconds", measured())
    // A copied bloom that was not marked is a target, not something that happened in this brew.
    if (!bloomMarked && bloom === bloomTarget) fill("bloom_seconds", "")
    if (isSubmitted) form.trigger(["brew_time_seconds", "bloom_seconds"])
    onPhaseChange("done")
  }

  function pressMain() {
    // One button starts and stops, so a double tap would undo itself: Stop would start over.
    const time = Date.now()
    if (time - lastPress.current < DOUBLE_TAP_MS) return
    lastPress.current = time
    if (running) stop()
    else start()
  }

  function markBloom() {
    if (bloomMarked) return
    setBloomMarked(true)
    fill("bloom_seconds", measured())
  }

  // Once stopped, show the fields themselves, so a correction by hand shows here too.
  const shown = running ? secondsAt(now) : phase === "done" ? Number(brewTime) : 0
  const notes = [
    target ? `Target ${formatSeconds(Number(target))}` : null,
    bloomMarked && bloom
      ? `${bloomLabel} ${formatSeconds(Number(bloom))}`
      : bloomTarget
        ? `${bloomLabel} target ${formatSeconds(Number(bloomTarget))}`
        : null,
  ].filter(Boolean)
  const [MainIcon, mainLabel] = running
    ? [Square, "Stop"]
    : phase === "done"
      ? [RotateCcw, "Restart"]
      : [Play, "Start"]

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
      <div>
        <div role="timer" aria-label="Brew timer" className="text-3xl font-semibold tabular-nums">
          {formatSeconds(shown)}
        </div>
        {notes.length ? <p className="text-sm text-muted-foreground">{notes.join(" · ")}</p> : null}
      </div>
      <div className="ml-auto flex gap-2">
        {running ? (
          // aria-disabled, not disabled: a disabled button would drop the keyboard focus.
          <Button
            key="bloom"
            type="button"
            variant="outline"
            className="h-11 aria-disabled:opacity-50"
            aria-disabled={bloomMarked}
            onClick={markBloom}
          >
            {bloomLabel}
          </Button>
        ) : null}
        <Button
          key="main"
          type="button"
          variant={running ? "default" : "outline"}
          className="h-11"
          onClick={pressMain}
        >
          <MainIcon className="size-4" />
          {mainLabel}
        </Button>
      </div>
    </div>
  )
}
