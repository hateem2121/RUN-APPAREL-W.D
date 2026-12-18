import {
  type ClickWindow,
  effectiveConsent,
  safeStorage,
  startTrackers,
  type TrackerWindow,
  watchContactClicks,
} from '@run-apparel/shared'
import { useEffect } from 'react'

/**
 * Counts a tap on the WhatsApp, phone or inquiry-email link for Google Analytics, for a visitor
 * who accepted the cookie question. Draws nothing. The rules, and why it listens from the start,
 * are in `packages/shared/src/contactClicks.ts`; the website mounts the same call.
 *
 * When `bootIfAccepted` is set (the error screens), a tap on a contact link boots trackers on
 * demand if — and only if — the visitor already accepted cookies (`effectiveConsent(...) ===
 * 'accepted'`, not under webdriver, and not already started/pending). The error screens also carry
 * `ConsentBanner`, which starts them on load; this is the backstop for when that chrome rendered
 * nothing (`FallbackChromeBoundary` in ErrorBoundary.tsx drops a piece that throws).
 */
export function ContactClicks({
  email,
  bootIfAccepted = false,
}: {
  email: string
  bootIfAccepted?: boolean
}) {
  useEffect(() => {
    const win = window as unknown as ClickWindow
    const beforeTrack = bootIfAccepted
      ? () => {
          if (navigator.webdriver) return
          if (win.runTrackersStarted || win.runTrackersPending) return
          if (
            effectiveConsent(
              safeStorage(() => window.localStorage),
              navigator,
            ) !== 'accepted'
          ) {
            return
          }
          startTrackers(win as TrackerWindow)
        }
      : undefined
    // Taps on the first screen before this code arrived (index.html; accepted visitors only).
    // `splice` empties the list, so a second run of this effect cannot count them twice.
    const earlier = (window as unknown as { runEarlyTaps?: unknown[] }).runEarlyTaps?.splice(0)
    return watchContactClicks(win, email, beforeTrack, earlier)
  }, [email, bootIfAccepted])
  return null
}
