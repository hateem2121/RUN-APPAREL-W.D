import {
  createLanguageNoteController,
  LANGUAGE_NOTE_WORDS,
  type LanguageNoteController,
  type Locale,
} from '@run-apparel/shared'
import { useEffect, useRef, useState } from 'react'
import { track } from '../lib/analytics'
import { garmentTwinPath, pageLocale } from '../lib/locale'
import { SITE_ORIGIN } from '../lib/siteLinks'

interface LanguageNoteProps {
  /** The opening screen has gone (App.tsx, `preloaderGone`): the note never shows over it. */
  ready: boolean
  /** The garment, for the site's own telemetry. */
  product: string
  /**
   * The page's address now, colour included. ⚠️ A PROP, NOT READ HERE (23 Dec 2026): App.tsx
   * memoises this component, so picking another colour never redrew it, and the link went to the
   * colour the visitor had opened first.
   */
  pathname: string
}

/**
 * The language note on a garment page (owner's design, 2026-11-16): the website's note, drawn
 * here. The rule, controller and words live in `packages/shared/src/languageNote.ts` and
 * `packages/shared/src/languageNoteController.ts`; the look is `packages/ui/src/notch.css`;
 * the website's copy is `apps/cms/src/components/site/LanguageNote.tsx`.
 *
 * COUNTED TWICE, BY THE OWNER'S CHOICE (2026-11-16):
 *   - `trackerEvent` (inside the shared controller): Google Analytics, only after Accept;
 *   - `track` (via `onEvent`): the site's own telemetry (`lib/telemetry.ts`).
 */
export function LanguageNote({ ready, product, pathname }: LanguageNoteProps) {
  const page = pageLocale()
  const [offer, setOffer] = useState<Locale | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const controller = useRef<LanguageNoteController | null>(null)
  const contextRef = useRef({ page, ready })
  contextRef.current = { page, ready }
  const productRef = useRef(product)
  productRef.current = product

  useEffect(() => {
    const instance = createLanguageNoteController({
      win: window,
      getCard: () => card.current,
      initialContext: contextRef.current,
      fallbackFocusIds: ['main-content'],
      onOfferChange: setOffer,
      onEvent: (event) => {
        track(event, { product: productRef.current })
      },
    })
    controller.current = instance
    const stop = instance.start()
    return () => {
      stop()
      controller.current = null
    }
  }, [])

  useEffect(() => {
    controller.current?.sync({ page, ready })
  }, [page, ready])

  if (!offer) return null
  const words = LANGUAGE_NOTE_WORDS[offer]

  return (
    <section
      className="language-note"
      aria-label={words.label}
      lang={words.lang}
      translate="no"
      data-nosnippet=""
    >
      <div className="language-note__card" ref={card}>
        <p className="language-note__text">{words.text}</p>
        <a
          className="btn btn--ghost language-note__action"
          href={`${SITE_ORIGIN}${garmentTwinPath(pathname)}`}
          hrefLang={words.lang}
          onClick={() => controller.current?.followLink()}
        >
          {words.action}
        </a>
        <button
          type="button"
          className="language-note__close"
          aria-label={words.close}
          onClick={() => controller.current?.dismiss()}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
      </div>
    </section>
  )
}
