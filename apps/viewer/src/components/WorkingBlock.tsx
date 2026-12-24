import { loaderTiming, type TrackerWindow } from '@run-apparel/shared'
import { useEffect, useRef, useState } from 'react'
import type { LoadPhase } from '../lib/loadProgress'
import { formatMb, showsIndeterminateSweep } from '../lib/loadProgress'
import { MOTION_REST_AFTER_MS } from '../lib/motion'
import { createTimeLeft } from '../lib/timeLeft'
import { LoomMark } from './LoomMark'
import { words } from '../lib/words'

export type WorkingBlockExitReason = 'ready' | 'fallback' | 'hd_toggle' | 'unmount'

interface WorkingBlockProps {
  phase: LoadPhase
  percent: number | null
  bytesLoaded: number
  bytesTotal: number
  reduceMotion: boolean
  /** "Download stopped, trying again", when it did. */
  retryNote: string | null
  /** True briefly after a tap on the loading canvas, acknowledging the active download. */
  tapCue?: boolean
  /** Why the loader is leaving, updated by Stage right before unmounting WorkingBlock. */
  exitReasonRef?: { readonly current: WorkingBlockExitReason }
}

/**
 * The Working block (owner, 30 Oct 2026): S4 in a button, with %, MB done and left, and time left.
 *
 * ⚠️ NEVER SAYS "READY" WHILE THE MODEL IS STILL BEING DECODED. The approved demo had nothing after
 * the last byte. A real garment does: `preparing` is decode and shader compile, with no number to
 * show (lib/loadProgress.ts), so at 100% it says so and the line goes back to a moving pick.
 *
 * ⚠️ ONE STRING PER ELEMENT, always rendered: a translated page throws if React removes a text node
 * the browser has replaced (LoadingTitle's incident, 2026-10-08). `aria-hidden` for the reason
 * Stage's comment gives; the coarse live region there is what a screen reader hears.
 */
export function WorkingBlock({
  phase,
  percent,
  bytesLoaded,
  bytesTotal,
  reduceMotion,
  retryNote,
  tapCue = false,
  exitReasonRef,
}: WorkingBlockProps) {
  const ref = useRef<HTMLDivElement>(null)
  const clock = useRef(createTimeLeft(words().timeLeft))
  const latestExitReasonRef = useRef(exitReasonRef)
  latestExitReasonRef.current = exitReasonRef
  const [waking, setWaking] = useState(false)
  const [resting, setResting] = useState(false)

  // How long the block showed, sent when the download is over (F3; PostHog after Accept only).
  useEffect(() => {
    const shownFrom = performance.now()
    return () =>
      loaderTiming(
        window as unknown as TrackerWindow,
        'model_3d',
        performance.now() - shownFrom,
        latestExitReasonRef.current?.current ?? 'unmount',
      )
  }, [])

  // The block shows, and S4 starts, after 1 s (24 Dec 2026): with the file kept from an earlier visit
  // the 3D is there 0.4 s in, and the block flashed for 0.29 s (live, 6 of 6). Hidden, not absent,
  // so the picture keeps its place. A tap on the garment shows it at once.
  useEffect(() => {
    const id = window.setTimeout(() => setWaking(true), 1000)
    return () => window.clearTimeout(id)
  }, [])

  // And rests after five seconds of weaving (C1, WCAG 2.2.2); the numbers keep moving.
  useEffect(() => {
    if (!waking) return
    const id = window.setTimeout(() => setResting(true), MOTION_REST_AFTER_MS)
    return () => window.clearTimeout(id)
  }, [waking])

  // The garment stands above the block, never under it: page.css reads this height.
  useEffect(() => {
    const el = ref.current
    const host = el?.parentElement
    if (!el || !host || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      host.style.setProperty('--working-h', `${el.offsetHeight}px`)
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      host.style.removeProperty('--working-h')
    }
  }, [])

  const started = bytesLoaded > 0
  const preparing = phase === 'preparing'
  const fraction = bytesTotal > 0 ? Math.min(1, bytesLoaded / bytesTotal) : 0
  const pending = !started && !preparing
  const sweep = showsIndeterminateSweep(preparing ? 'preparing' : 'downloading', reduceMotion)
  // The bar sweeps only while the mark weaves, from one second to six (audit 2026-11-28, WCAG 2.2.2):
  // it ran `pick-loop` with `infinite` and the mark's rest never reached it. At rest it shows what a
  // reduced-motion visitor sees, the real share or a still bar.
  const pick = (sweep || pending) && !reduceMotion && waking && !resting
  const left = Math.max(0, bytesTotal - bytesLoaded)
  const when = preparing
    ? words().almostReady
    : pending || bytesTotal === 0
      ? words().timeLeft.estimating
      : clock.current.read(fraction, performance.now())

  const detail = retryNote ?? (tapCue ? words().loadingTapCue : null)

  return (
    <>
      {/* The browser's own bar, for assistive technology to ask at any moment (C2). The visible bar
          below stays a scaled stripe: a width-based bar costs a layout pass ten times a second (the
          2026-08-14 fix in page.css), so this one is not drawn. No value while preparing: working. */}
      <progress
        className="visually-hidden"
        aria-label={words().modelDownload}
        max={100}
        {...(!preparing && percent !== null ? { value: percent } : {})}
      />
      <div
        ref={ref}
        className={`stage__loading working${waking && !resting && !reduceMotion ? '' : ' working--rest'}${tapCue ? ' working--ack' : ''}`}
        data-tap-cue={tapCue ? 'true' : undefined}
        style={waking || tapCue ? undefined : { visibility: 'hidden' }}
        aria-hidden="true"
      >
        <span className="working__mark">
          <LoomMark id="stage-loom" />
        </span>
        <span className="stage__loading-title">
          <span>{preparing ? words().preparing : words().working}</span>
          <span>{words().view3dSuffix}</span>
        </span>
        <span className="working__pct">
          {preparing ? '100%' : started && percent === null ? '' : `${percent ?? 0}%`}
        </span>
        <span className={`stage__loading-bar${pick ? ' stage__loading-bar--indeterminate' : ''}`}>
          <span
            style={
              !pick && phase === 'downloading' && percent !== null
                ? { transform: `scaleX(${percent / 100})` }
                : undefined
            }
          />
        </span>
        <span className="working__meta">
          <span>
            {pending
              ? words().preparingEllipsis
              : preparing
                ? words().mbDownloaded(formatMb(bytesTotal))
                : words().mbDone(formatMb(bytesLoaded))}
          </span>
          <span>
            {started && !preparing && bytesTotal > 0 ? words().mbLeft(formatMb(left)) : ''}
          </span>
          <span>{when}</span>
        </span>
        {detail && <span className="stage__loading-detail">{detail}</span>}
      </div>
    </>
  )
}
