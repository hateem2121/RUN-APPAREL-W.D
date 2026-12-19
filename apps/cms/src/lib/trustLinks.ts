import { ABOUT_PAGE } from './aboutPages'
import { ABOUT_PAGE_RU } from './aboutPages.ru'
import { CASE_STUDIES_HUB, CASE_STUDIES_PATH } from './caseStudies'
import { CASE_STUDIES_HUB_RU } from './caseStudies.ru'
import { PRESS_PAGE } from './companyPages'
import { PRESS_PAGE_RU } from './companyPages.ru'
import { guideAt } from './guides'
import { guideAtRu } from './i18n/ruNames'
import { JOURNAL_HUB, JOURNAL_PATH } from './journal'
import { JOURNAL_HUB_RU } from './journal.ru'
import type { Locale } from './locale'

const BUYERS_ASK_GUIDE_PATH = '/guides/what-sportswear-buyers-ask'

export type TrustLink = {
  readonly href: string
  readonly name: string
}

/**
 * Contextual `<main>` trust links shared by the commercial landing pages, `/products`, `/about`,
 * and `/inside-the-factory`. Every label is read from the target page's own approved copy, and
 * `IntentLink` localizes each path to `/ru/*` on Russian pages.
 */
export function trustLinksFor(
  locale: Locale,
  options?: { readonly includeAbout?: boolean },
): readonly TrustLink[] {
  const ru = locale === 'ru'
  const buyersAskGuide = ru ? guideAtRu(BUYERS_ASK_GUIDE_PATH) : guideAt(BUYERS_ASK_GUIDE_PATH)
  const about = ru ? ABOUT_PAGE_RU : ABOUT_PAGE
  const caseStudies = ru ? CASE_STUDIES_HUB_RU : CASE_STUDIES_HUB
  const journal = ru ? JOURNAL_HUB_RU : JOURNAL_HUB
  const press = ru ? PRESS_PAGE_RU : PRESS_PAGE

  return [
    ...(options?.includeAbout ? [{ href: about.path, name: about.title }] : []),
    { href: CASE_STUDIES_PATH, name: caseStudies.title },
    { href: buyersAskGuide.path, name: buyersAskGuide.title },
    { href: JOURNAL_PATH, name: journal.title },
    { href: press.path, name: press.title },
  ]
}
