'use client'

import {
  createLanguageNoteController,
  LANGUAGE_NOTE_WORDS,
  type LanguageNoteController,
} from '@run-apparel/shared'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { isRussianPath } from '../../lib/i18n/islandWords'
import { hasRussianTwin, type Locale } from '../../lib/locale'
import { twinOf } from './LanguageLink'

/**
 * The language note (owner's design, 2026-11-16): "this page is also in your language", a slim
 * card just under the menu bar. The rule, controller and words live in
 * `packages/shared/src/languageNote.ts` and `packages/shared/src/languageNoteController.ts`;
 * the look is `packages/ui/src/notch.css`; the 3D garment pages draw the same note from
 * `apps/viewer/src/components/LanguageNote.tsx`.
 *
 * ⚠️ ABSENT UNDER `navigator.webdriver`, like the cookie card, so the other browser suites see the
 * pages as before. Its own suite lifts the flag.
 */
export function LanguageNote() {
  const pathname = usePathname() || '/'
  const page: Locale = isRussianPath(pathname) ? 'ru' : 'en'
  const hasTwin = page === 'ru' || hasRussianTwin(pathname)
  const [offer, setOffer] = useState<Locale | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const controller = useRef<LanguageNoteController | null>(null)
  const contextRef = useRef({ page, hasTwin })
  contextRef.current = { page, hasTwin }

  useEffect(() => {
    const instance = createLanguageNoteController({
      win: window,
      getCard: () => card.current,
      initialContext: contextRef.current,
      fallbackFocusIds: ['main'],
      curtainAttribute: 'data-preload',
      allowStepBelow: true,
      onOfferChange: setOffer,
    })
    controller.current = instance
    const stop = instance.start()
    return () => {
      stop()
      controller.current = null
    }
  }, [])

  useEffect(() => {
    controller.current?.sync({ page, hasTwin })
  }, [page, hasTwin])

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
        {/* A plain link (LanguageLink.tsx says why): the other language is another
            document, so the browser loads it whole. */}
        <a
          className="btn btn--ghost language-note__action"
          href={twinOf(pathname, page)}
          hrefLang={words.lang}
          onClick={(event) => {
            // The address as it is NOW: the quote list lives in its `#` and changes without a render
            // (lib/quoteList.ts), and the plain twin dropped it (live, 31 Dec 2026).
            const { search, hash } = window.location
            event.currentTarget.href = `${twinOf(pathname, page)}${search}${hash}`
            controller.current?.followLink()
          }}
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
