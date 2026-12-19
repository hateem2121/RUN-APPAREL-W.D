import {
  CONSENT_ANSWERED_EVENT,
  type ConsentBannerController,
  createConsentBannerController,
} from '@run-apparel/shared'
import { useEffect, useRef, useState } from 'react'
import { consentWords, sitePath } from '../lib/locale'
import { SITE_ORIGIN } from '../lib/siteLinks'

/**
 * The cookie choice on the garment pages: the same question, words and stored answer as the
 * website's (`apps/cms/src/components/site/ConsentBanner.tsx`), because both are one origin.
 * A visitor who chose on the website is not asked again here, and the other way round.
 *
 * ⚠️ THE GARMENT PAGES SET NOTHING BEFORE THIS (audit FA-O-13, 2026-09-06). Google
 * Analytics and Apollo's visitor tracker arrived on 2026-09-30 by owner decision; both keep
 * an identifier in the browser, so neither may start before Accept. The logic and browser
 * controller live in `packages/shared/src/consent.ts` and
 * `packages/shared/src/consentBannerController.ts`; this file only draws the question.
 *
 * Mounted on both the ready garment page and the viewer's error screens (`App.tsx` and
 * `ErrorBoundary.tsx`) so consent choices and `garment-error` contact click tracking stay
 * consistent across every viewer state.
 *
 * ⚠️ ABSENT UNDER `navigator.webdriver`, as the cursor is: a fixed card over the foot of
 * the page would cover the action bar every layout test measures, and an automated browser
 * has no choice to give. `e2e/consent.spec.ts` lifts the flag to exercise it.
 *
 * It is a plain link to the site's privacy page, not a router link: that page is drawn by
 * the other program, and its button is how a visitor changes their mind later.
 *
 * The three guarantees added after the visual audit of 2026-10-01 are the website's, for the
 * same reasons (`packages/shared/src/consentBannerController.ts` has the measurements):
 * mounted straight after the skip link (`App.tsx`), it takes focus when asked for again and
 * gives it back when answered, and Decline removes Google's cookies on every load (live site
 * 2026-10-01). Focus clearance skips `.action-bar` and caps lift by `.notch-shell` so a focus
 * on `#viewer-top` (2,245px) or `<main>` never throws a first visit to the footer (1,574px at
 * 390x844, 2026-10-01) or slides the garment under the 60px top bar.
 */
export function ConsentBanner() {
  const copy = consentWords()
  const [open, setOpen] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  const controller = useRef<ConsentBannerController | null>(null)

  useEffect(() => {
    const instance = createConsentBannerController({
      win: window,
      getCard: () => card.current,
      fallbackFocusIds: ['main-content', 'viewer-top'],
      ignoredFocusSelector: '.action-bar',
      onOpenChange: setOpen,
      onAnswered: () => {
        // The language note waits for this (languageNote.ts, owner 17 Dec 2026), as on the website.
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

  // Asked for, it takes focus; on a first visit it does not, so the page keeps the reader.
  useEffect(() => {
    if (open) controller.current?.focusCardIfReopened()
  }, [open])

  if (!open) return null

  return (
    <section className="consent" aria-label={copy.label}>
      <div className="consent__card" ref={card} tabIndex={-1}>
        <p className="consent__text">
          {copy.text} <a href={`${SITE_ORIGIN}${sitePath('/privacy')}#cookies`}>{copy.more}</a>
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
