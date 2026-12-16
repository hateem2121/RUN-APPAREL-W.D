import { type ConsentController, startConsentController } from '@run-apparel/shared'
import { useEffect, useRef, useState } from 'react'
import { consentWords, sitePath } from '../lib/locale'
import { SITE_ORIGIN } from '../lib/siteLinks'

/**
 * The cookie choice on the garment pages: the same question, words, lifecycle controller,
 * focus restoration and focus clearance as the website's
 * (`apps/cms/src/components/site/ConsentBanner.tsx`), backed by `packages/shared/src/consentController.ts`.
 *
 * Mounted on both the ready garment page and the viewer's error screens (`App.tsx` and
 * `ErrorBoundary.tsx`) so consent choices and `garment-error` contact click tracking stay
 * consistent across every viewer state.
 *
 * It is a plain link to the site's privacy page, not a router link: that page is drawn by
 * the other program, and its button is how a visitor changes their mind later.
 */
export function ConsentBanner() {
  const copy = consentWords()
  const [open, setOpen] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  const controller = useRef<ConsentController | null>(null)

  useEffect(() => {
    const next = startConsentController({
      win: window,
      doc: document,
      getCard: () => card.current,
      fallbackIds: ['main-content', 'viewer-top'],
      ignoreFocusSelector: '.action-bar',
      onOpenChange: setOpen,
    })
    controller.current = next
    return () => {
      next.stop()
      controller.current = null
    }
  }, [])

  useEffect(() => controller.current?.onOpenRendered(open), [open])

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
