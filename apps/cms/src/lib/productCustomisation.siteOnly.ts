import type { ViewerCustomisationStep } from '@run-apparel/shared'

/**
 * Site-only build stub for `productCustomisation.ru.ts`.
 *
 * The site-only Worker (`SITE_ONLY=1`, `wrangler.site.jsonc`) serves the marketing website without
 * `/api/[...slug]` (`publicViewerEndpoint` is never reachable there). Aliasing the ~152 KiB Russian
 * customisation lookup table to this stub in `next.config.mjs` keeps the site-only Worker inside
 * its 18,000 KiB cold-start budget without affecting the CMS Worker or unit tests.
 */
export const russianCustomisationIntroHtml = (
  _slug: string,
  _englishIntroHtml: string,
): string | undefined => undefined

export const russianCustomisationSteps = (
  _slug: string,
  _englishSteps: readonly ViewerCustomisationStep[],
): ViewerCustomisationStep[] | undefined => undefined
