import { ConsentBanner as SharedConsentBanner } from '@run-apparel/ui/chrome'
import { consentWords, sitePath } from '../lib/locale'
import { SITE_ORIGIN } from '../lib/siteLinks'

const FALLBACK_FOCUS_IDS = ['main-content', 'viewer-top'] as const

/**
 * The cookie choice on the garment pages: the same question, words and stored answer as the
 * website's (`apps/cms/src/components/site/ConsentBanner.tsx`), because both are one origin.
 * A visitor who chose on the website is not asked again here, and the other way round.
 *
 * ⚠️ THE GARMENT PAGES SET NOTHING BEFORE THIS (audit FA-O-13, 2026-09-06). Google
 * Analytics and Apollo's visitor tracker arrived on 2026-09-30 by owner decision; both keep
 * an identifier in the browser, so neither may start before Accept. The logic and browser
 * controller live in `packages/shared/src/consent.ts` and
 * `packages/shared/src/consentBannerController.ts`; the shared React shell lives in
 * `packages/ui/src/chrome.tsx`.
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

  return (
    <SharedConsentBanner
      copy={copy}
      privacyHref={`${SITE_ORIGIN}${sitePath('/privacy')}#cookies`}
      fallbackFocusIds={FALLBACK_FOCUS_IDS}
      ignoredFocusSelector=".action-bar"
    />
  )
}
