'use client'

import {
  acceptTrackers,
  CONSENT_ANSWERED_EVENT,
  CONSENT_COPY,
  CONSENT_OPEN_EVENT,
  CONSENT_VISIBILITY_EVENT,
  type CookieJar,
  declineTrackers,
  effectiveConsent,
  followOtherTab,
  forgetTrackers,
  liftClearOfBottomOverlay,
  questionAvailable,
  restoreTrackers,
  safeStorage,
  startTrackers,
  type TrackerWindow,
} from '@run-apparel/shared'
import { IntentLink as Link } from './IntentLink'
import { useEffect, useRef, useState } from 'react'

const storage = () => safeStorage(() => window.localStorage)
const trackerWindow = () => window as unknown as TrackerWindow
const cookieJar = (): CookieJar => ({
  hostname: window.location.hostname,
  readCookies: () => document.cookie,
  writeCookie: (value) => {
    // biome-ignore lint/suspicious/noDocumentCookie: expiring Google's cookies; the Cookie Store API is not in Firefox or Safari
    document.cookie = value
  },
})

// Focus goes back BEFORE the card unmounts; removing a focused element drops focus to <body>.
// When the visitor asked for the question, return to their trigger if it is still connected;
// on a first visit (or if the trigger unmounted), hand keyboard users to <main> without
// scrolling so sequential navigation continues at the page content (WCAG 2.2 SC 2.4.3).
function restoreFocus(returnTo: { current: HTMLElement | null }, card: HTMLDivElement | null) {
  const target = returnTo.current
  returnTo.current = null
  if (target?.isConnected) {
    target.focus()
    return
  }
  if (card?.contains(document.activeElement)) {
    document.getElementById('main')?.focus({ preventScroll: true })
  }
}

/**
 * The cookie choice, on every page of the website.
 *
 * ⚠️ THIS IS WHAT REPLACED "NO COOKIES, SO NO BANNER". Until 2026-09-30 the site stored
 * nothing and asked nothing (`Analytics.tsx` has that account). The owner then asked for
 * Google Analytics and Apollo's visitor tracker, and both keep an identifier in the
 * browser, which is exactly what the law requires a choice for. The logic, the reasons
 * and the words all live in `packages/shared/src/consent.ts`, because the garment pages
 * (`apps/viewer`) are the same origin and must behave identically.
 *
 * What this component guarantees, and `e2e/consent.spec.ts` checks in a real browser:
 *   - a visitor who has not chosen is asked, and NOTHING loads or is stored meanwhile;
 *   - Accept starts both trackers; Decline starts neither;
 *   - the choice is remembered, so nobody is asked twice;
 *   - a browser sending Global Privacy Control with no stored answer is treated as Decline: no
 *     question, nothing loads, nothing is written (owner, 9 Dec 2026; a stored Accept still wins);
 *   - the privacy page's button brings the question back, and a Decline after an Accept
 *     removes what was stored and reloads the page without the trackers.
 *
 * ⚠️ ABSENT UNDER `navigator.webdriver`, like `Cursor.tsx`. A fixed card over the foot of
 * every page would sit on top of whatever the other browser suites click there, and an
 * automated browser has no choice to give. The consent suite lifts the flag to see it.
 * The safe direction: an automated visit is never tracked.
 *
 * Renders nothing on the server and on first paint, so the page's HTML is the same for
 * everyone and a crawler never reads the question as the page's content.
 *
 * Three more guarantees since the visual audit of 2026-10-01, each in `e2e/consent.spec.ts`:
 *   - it is mounted straight after the skip link (`layout.tsx`), so a keyboard user meets
 *     the question first instead of after the whole page and footer, and `base.css` keeps
 *     the strip it covers clear of focus while it is open (WCAG 2.2 SC 2.4.11);
 *   - asked for again from the footer, it takes focus, and gives it back when answered;
 *   - while the answer is Decline, every page load removes Google's cookies again, because
 *     one was measured outliving the click (see the effect below).
 */
export function ConsentBanner({
  copy = CONSENT_COPY,
  privacyHref = '/privacy#cookies',
  label = copy.label,
}: {
  /** The Russian section passes its own words and /ru link (lib/i18n/chrome.ts). */
  copy?: { readonly [K in keyof typeof CONSENT_COPY]: string }
  privacyHref?: string
  label?: string
} = {}) {
  const [open, setOpen] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  // Where focus was when the visitor asked for the question; null on a first visit.
  const returnTo = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (navigator.webdriver) return
    // Global Privacy Control with no stored answer reads as Decline, and the question never shows
    // (owner, 9 Dec 2026); a stored Accept still wins (`effectiveConsent`, consent.ts).
    const choice = effectiveConsent(storage(), navigator)
    if (choice === 'accepted') startTrackers(trackerWindow())
    if (choice === null) setOpen(true)
    /*
     * ⚠️ DECLINE IS ENFORCED ON EVERY LOAD, NOT ONLY AT THE CLICK. Measured on the live site
     * 2026-10-01: after Accept then Decline, `_ga_YBY5G3HQLD` was still stored on the next
     * page, timestamped at the moment of the click. `forgetTrackers` had expired it, and
     * Google's script, still running in the page until the reload, wrote it again. Nothing
     * loads Google once the answer is Decline, so clearing here catches that late write and
     * any other, and costs one read of `document.cookie` when there is nothing to clear.
     */
    if (choice === 'declined') forgetTrackers(storage(), cookieJar())

    // Cancelled so the footer's link knows a question opened and does not navigate away. Under GPC
    // without an Accept there is nothing to answer: left uncancelled, the link goes to
    // /privacy#cookies, which says why.
    const reopen = (event: Event) => {
      if (!questionAvailable(storage(), navigator)) return
      event.preventDefault()
      returnTo.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      setOpen(true)
    }
    document.addEventListener(CONSENT_OPEN_EVENT, reopen)

    // Back or Forward can bring this page back exactly as it was left (polish audit X13):
    // catch up with a choice made on another page since. `consent.ts` has the four cases.
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      const { answered, reload } = restoreTrackers(trackerWindow(), storage(), cookieJar())
      if (reload) window.location.reload()
      // Only the question put up unasked closes; one the visitor asked for stays open.
      else if (answered && returnTo.current === null) {
        restoreFocus(returnTo, card.current)
        setOpen(false)
      }
    }
    window.addEventListener('pageshow', restored)

    /*
     * Another open tab answered the question (site check-up, 2026-10-22). The browser fires
     * `storage` only in the tabs that did not write, so this tab learns of it here and not
     * through its own buttons: it closes the question it put up unasked (one the visitor asked
     * for stays, as on `pageshow`), starts the trackers for an Accept, and forgets them for a
     * Decline, reloading if they already run. `followOtherTab` (consent.ts) has the cases.
     */
    const answeredElsewhere = (event: StorageEvent) => {
      if (event.storageArea !== null && event.storageArea !== window.localStorage) return
      const followed = followOtherTab(event, trackerWindow(), storage(), cookieJar())
      if (!followed) return
      if (followed.reload) window.location.reload()
      else if (followed.answered && returnTo.current === null) {
        restoreFocus(returnTo, card.current)
        setOpen(false)
      }
    }
    window.addEventListener('storage', answeredElsewhere)
    return () => {
      document.removeEventListener(CONSENT_OPEN_EVENT, reopen)
      window.removeEventListener('pageshow', restored)
      window.removeEventListener('storage', answeredElsewhere)
    }
  }, [])

  /*
   * Asked for, it takes focus, so a keyboard or screen-reader user is in the question they
   * opened rather than left on the footer link behind it. Not on a first visit: moving focus
   * on page load would pull a visitor out of the page they came to read.
   */
  useEffect(() => {
    if (open && returnTo.current) card.current?.focus()
  }, [open])

  useEffect(() => {
    document.dispatchEvent(new CustomEvent(CONSENT_VISIBILITY_EVENT, { detail: { open } }))
    return () => {
      if (open) {
        document.dispatchEvent(
          new CustomEvent(CONSENT_VISIBILITY_EVENT, { detail: { open: false } }),
        )
      }
    }
  }, [open])

  /*
   * ⚠️ WEBKIT DOES NOT SCROLL A FOCUSED FIELD OUT FROM UNDER THE CARD; THE OTHER TWO DO.
   * Measured 2026-10-01 in e2e/consent.spec.ts at 390x844: with `scroll-padding-block-end`
   * (base.css), Chromium and Firefox scrolled the contact form's fields clear of the card,
   * and WebKit left four of them under it. WebKit treats an element that is already inside
   * the viewport as visible and does not scroll; the padding only shapes a scroll it was
   * going to make anyway, which is why the footer links, further down, passed. So while the
   * question is open, a focus that lands under it moves the page by exactly the overlap.
   * Where the browser already scrolled, the overlap is zero and this does nothing.
   *
   * ⚠️ NEVER BY MORE THAN THE ELEMENT'S OWN TOP. The first version moved by the whole
   * overlap, and `<main>` is focusable (`tabIndex={-1}`, for the skip link): the skip link,
   * or a click on any plain text, focused it, and the page went to its foot — 2,825px on
   * /privacy at 390x844, and every first visit to a garment page opened at the footer
   * (measured 2026-10-01; e2e/consent.spec.ts pins both). The cap alone was not enough: on
   * a garment page `<main>` starts under the 60px top bar, so a click on its text still
   * moved the page 60px and slid the garment under the bar. So anything taller than the
   * room above the card is left alone — no scroll could clear it, and WCAG 2.4.11 fails
   * only a component "entirely hidden", which one that tall never is.
   */
  useEffect(() => {
    if (!open) return
    const keepClear = (event: FocusEvent) => {
      const box = card.current?.getBoundingClientRect()
      if (!box || !(event.target instanceof Element) || card.current?.contains(event.target)) return
      const target = event.target.getBoundingClientRect()
      const headerRect = document.querySelector('.notch-shell')?.getBoundingClientRect()
      const topInset =
        headerRect && headerRect.height > 0 && headerRect.bottom > 0 ? headerRect.bottom : 0
      const lift = liftClearOfBottomOverlay(box, target, window.innerHeight, { topInset })
      if (lift > 0) {
        window.scrollBy({ top: lift, behavior: 'instant' })
      }
    }
    document.addEventListener('focusin', keepClear)
    return () => document.removeEventListener('focusin', keepClear)
  }, [open])

  if (!open) return null

  // Focus goes back BEFORE the card unmounts; removing a focused element drops focus to <body>.
  const close = () => {
    restoreFocus(returnTo, card.current)
    setOpen(false)
    // The privacy page's button asks again whether there is still a question to reopen.
    document.dispatchEvent(new Event(CONSENT_ANSWERED_EVENT))
  }

  const accept = () => {
    acceptTrackers(trackerWindow(), storage())
    close()
  }

  const decline = () => {
    const mustReload = declineTrackers(trackerWindow(), storage(), cookieJar())
    close()
    if (mustReload) window.location.reload()
  }

  return (
    <section className="consent" aria-label={label}>
      <div className="consent__card" ref={card} tabIndex={-1}>
        <p className="consent__text">
          {copy.text} <Link href={privacyHref}>{copy.more}</Link>
        </p>
        <div className="consent__actions">
          <button type="button" className="btn btn--ghost" onClick={decline}>
            {copy.decline}
          </button>
          <button type="button" className="btn btn--ghost" onClick={accept}>
            {copy.accept}
          </button>
        </div>
      </div>
    </section>
  )
}
