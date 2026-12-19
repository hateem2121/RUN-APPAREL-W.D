'use client'

import {
  CONSENT_ANSWERED_EVENT,
  CONSENT_COPY,
  CONSENT_VISIBILITY_EVENT,
  type ConsentBannerController,
  createConsentBannerController,
} from '@run-apparel/shared'
import { useEffect, useRef, useState } from 'react'
import { IntentLink as Link } from './IntentLink'

/**
 * The cookie choice, on every page of the website.
 *
 * ⚠️ THIS IS WHAT REPLACED "NO COOKIES, SO NO BANNER". Until 2026-09-30 the site stored
 * nothing and asked nothing (`Analytics.tsx` has that account). The owner then asked for
 * Google Analytics and Apollo's visitor tracker, and both keep an identifier in the
 * browser, which is exactly what the law requires a choice for. The logic, the controller
 * and the words all live in `packages/shared/src/consent.ts` and
 * `packages/shared/src/consentBannerController.ts`, because the garment pages (`apps/viewer`)
 * are the same origin and must behave identically.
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
 * Three more guarantees since the visual audit of 2026-10-01, each in `e2e/consent.spec.ts`
 * (and implemented in `packages/shared/src/consentBannerController.ts`):
 *   - it is mounted straight after the skip link (`layout.tsx`), so a keyboard user meets
 *     the question first instead of after the whole page and footer, and `base.css` keeps
 *     the strip it covers clear of focus while it is open (WCAG 2.2 SC 2.4.11);
 *   - asked for again from the footer, it takes focus, and gives it back when answered;
 *   - while the answer is Decline, every page load removes Google's cookies again, because
 *     `_ga_YBY5G3HQLD` was measured outliving the click on the live site (2026-10-01).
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
  const controller = useRef<ConsentBannerController | null>(null)

  useEffect(() => {
    const instance = createConsentBannerController({
      win: window,
      getCard: () => card.current,
      fallbackFocusIds: ['main'],
      onOpenChange: setOpen,
      onAnswered: () => {
        // The privacy page's button asks again whether there is still a question to reopen.
        document.dispatchEvent(new Event(CONSENT_ANSWERED_EVENT))
      },
    })
    controller.current = instance
    const stop = instance.start()
    return () => {
      stop()
      controller.current = null
    }
  }, [])

  /*
   * Asked for, it takes focus, so a keyboard or screen-reader user is in the question they
   * opened rather than left on the footer link behind it. Not on a first visit: moving focus
   * on page load would pull a visitor out of the page they came to read.
   */
  useEffect(() => {
    if (open) controller.current?.focusCardIfReopened()
  }, [open])

  // Dispatch after React commits `open` so sibling effects (e.g. MobileContactBar) have
  // already attached their listener and the DOM matches `detail.open`.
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

  if (!open) return null

  return (
    <section className="consent" aria-label={label}>
      <div className="consent__card" ref={card} tabIndex={-1}>
        <p className="consent__text">
          {copy.text} <Link href={privacyHref}>{copy.more}</Link>
        </p>
        <div className="consent__actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => controller.current?.decline()}
          >
            {copy.decline}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => controller.current?.accept()}
          >
            {copy.accept}
          </button>
        </div>
      </div>
    </section>
  )
}
