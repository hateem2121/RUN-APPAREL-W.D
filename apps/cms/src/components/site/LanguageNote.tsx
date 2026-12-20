'use client'

import { LanguageNote as SharedLanguageNote } from '@run-apparel/ui/chrome'
import { usePathname } from 'next/navigation'
import { isRussianPath } from '../../lib/i18n/islandWords'
import { hasRussianTwin, type Locale } from '../../lib/locale'
import { twinOf } from './LanguageLink'

const FALLBACK_FOCUS_IDS = ['main'] as const

/**
 * The language note (owner's design, 2026-11-16): "this page is also in your language", a slim
 * card just under the menu bar. The rule, controller and words live in
 * `packages/shared/src/languageNote.ts` and `packages/shared/src/languageNoteController.ts`;
 * the shared React shell lives in `packages/ui/src/chrome.tsx`; the look is
 * `packages/ui/src/notch.css`.
 *
 * ⚠️ ABSENT UNDER `navigator.webdriver`, like the cookie card, so the other browser suites see the
 * pages as before. Its own suite lifts the flag.
 */
export function LanguageNote() {
  const pathname = usePathname() || '/'
  const page: Locale = isRussianPath(pathname) ? 'ru' : 'en'
  const hasTwin = page === 'ru' || hasRussianTwin(pathname)

  return (
    <SharedLanguageNote
      page={page}
      hasTwin={hasTwin}
      twinHref={twinOf(pathname, page)}
      fallbackFocusIds={FALLBACK_FOCUS_IDS}
      curtainAttribute="data-preload"
      allowStepBelow
    />
  )
}
