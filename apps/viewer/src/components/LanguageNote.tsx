import { LanguageNote as SharedLanguageNote } from '@run-apparel/ui/chrome'
import { track } from '../lib/analytics'
import { garmentTwinPath, pageLocale } from '../lib/locale'
import { SITE_ORIGIN } from '../lib/siteLinks'

const FALLBACK_FOCUS_IDS = ['main-content'] as const

interface LanguageNoteProps {
  /** The opening screen has gone (App.tsx, `preloaderGone`): the note never shows over it. */
  ready: boolean
  /** The garment, for the site's own telemetry. */
  product: string
}

/**
 * The language note on a garment page (owner's design, 2026-11-16): the website's note, drawn
 * here. The rule, controller and words live in `packages/shared/src/languageNote.ts` and
 * `packages/shared/src/languageNoteController.ts`; the shared React shell lives in
 * `packages/ui/src/chrome.tsx`; the look is `packages/ui/src/notch.css`.
 *
 * COUNTED TWICE, BY THE OWNER'S CHOICE (2026-11-16):
 *   - `trackerEvent` (inside the shared controller): Google Analytics, only after Accept;
 *   - `track` (via `onEvent`): the site's own telemetry (`lib/telemetry.ts`).
 */
export function LanguageNote({ ready, product }: LanguageNoteProps) {
  const page = pageLocale()
  const twinHref =
    typeof window !== 'undefined'
      ? `${SITE_ORIGIN}${garmentTwinPath(window.location.pathname)}`
      : SITE_ORIGIN

  return (
    <SharedLanguageNote
      page={page}
      ready={ready}
      twinHref={twinHref}
      fallbackFocusIds={FALLBACK_FOCUS_IDS}
      onEvent={(event) => {
        track(event, { product })
      }}
    />
  )
}
