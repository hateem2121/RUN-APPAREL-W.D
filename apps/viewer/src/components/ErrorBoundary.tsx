import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { diagnostic } from '../lib/diagnostic'
import { chrome } from '../lib/locale'
import { ConsentBanner } from './ConsentBanner'
import { ContactClicks } from './ContactClicks'
import { Header } from './Header'
import { CrashedState } from './States'

/**
 * Catch a render-time throw and show the branded crash screen (`CrashedState`) instead
 * of a blank page.
 *
 * ⚠️ NOT `UnavailableState`, THE 404 SCREEN, which this drew until 2026-10-14. On 8 Oct
 * 2026 a translated page crashed on HD IMAGE and a buyer holding the garment read "This
 * reference is no longer live" (`CrashedState` has the story). A crash says nothing about
 * whether the garment is published; only the API's 404 does, and `App.tsx` keeps that
 * screen for it.
 *
 * ⚠️ THIS MUST REPORT, OR IT MAKES THINGS WORSE. React re-throws an UNCAUGHT
 * render error to `window.onerror`, which `lib/telemetry.ts` already listens for —
 * that is how the uncaught React error found in the 2026-08-03 Events audit was
 * captured at all. The moment a boundary catches an error, React stops doing that
 * and routes it to `onCaughtError` (console only). So a silent boundary trades a
 * white screen for a white screen nobody hears about, which is a worse trade than
 * it looks. `componentDidCatch` below is not optional decoration; it is the thing
 * that keeps the existing telemetry path alive.
 *
 * It reports through the same `diagnostic()` seam as every other viewer failure
 * (`lib/diagnostic.ts`), which means it works with Sentry switched OFF — the
 * default. The Events table and the weekly digest pick it up with no further
 * configuration. When Sentry is enabled it also surfaces there, with a real
 * component stack, which `window.onerror` never carried.
 *
 * NO AUTO-RESET, deliberately. Retrying a render that just threw invites a loop
 * that burns the device's battery and fills the Events table with the same row;
 * `CrashedState` offers both contact routes, so a visitor is never stranded.
 * Recovery is a page load — since 2026-10-14 a "Reload Page" button the visitor taps,
 * never one the page presses for them (`ReloadPageButton` says why it is a reload and
 * not a re-draw, and why it waits while the device is offline).
 *
 * ⚠️ This said "already offers the catalogue and both contact routes" until
 * 2026-09-05, and the catalogue button was removed on 2026-09-04 — so the safety
 * argument for not auto-resetting cited an affordance that no longer existed. The
 * argument still holds on the two contact routes alone, which is why the decision
 * did not change; but a comment that justifies a behaviour with a deleted button is
 * how a later reader concludes the behaviour is now unsafe and "fixes" it.
 */

/** Component names only — no props, no state, no user data. Enough to locate the bug. */
const STACK_FRAMES = 8

function topOfStack(componentStack: string | null | undefined): string {
  if (!componentStack) return ''
  return componentStack.trim().split('\n').slice(0, STACK_FRAMES).join(' ← ').replace(/\s+/g, ' ')
}

/**
 * Inner boundary around the optional fallback chrome (skip link, ConsentBanner, ContactClicks,
 * Header). Modeled on `LazyPieceBoundary`: if any chrome piece throws during a crash fallback,
 * this returns `null` so `CrashedState` stays intact.
 */
class FallbackChromeBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    diagnostic('fallback-chrome-failed', {
      reason: (error.message || String(error)).slice(0, 200),
      componentStack: topOfStack(info.componentStack),
    })
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

function FallbackChrome() {
  return (
    <>
      <a className="skip-link" href="#main-content">
        {chrome().skipLink}
      </a>
      <ConsentBanner />
      <ContactClicks email={DEFAULT_SITE_SETTINGS.email} bootIfAccepted />
      <Header wordmark={DEFAULT_SITE_SETTINGS.temporaryWordmark} />
    </>
  )
}

interface Props {
  children: ReactNode
  /** For tests that verify a failing chrome child leaves `CrashedState` intact. */
  fallbackChrome?: ReactNode
}

interface State {
  failed: boolean
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // `reason` is the field lib/telemetry.ts maps onto the Events row's `message`
    // (see its onDiagnostic handler); anything else here reaches the console only.
    diagnostic('react-render-error', {
      reason: error.message || String(error),
      // Named separately from `reason` so the console keeps the full picture even
      // though only `reason` is transmitted.
      componentStack: topOfStack(info.componentStack),
    })
  }

  override render(): ReactNode {
    if (this.state.failed) {
      return (
        <div className="page">
          <FallbackChromeBoundary>
            {this.props.fallbackChrome ?? <FallbackChrome />}
          </FallbackChromeBoundary>
          <CrashedState />
        </div>
      )
    }
    return this.props.children
  }
}
