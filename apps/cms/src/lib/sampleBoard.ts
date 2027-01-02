import type { FamilyPage } from './familyPages'

/** Drawn from all five ranges, and about small orders or printing: the fits would only make them longer. */
const NOT_ABOUT_FIT: ReadonlySet<string> = new Set([
  '/low-moq-sportswear-manufacturer',
  '/custom-sublimation-sportswear-manufacturer',
])

/** What a buyer page's sample card leaves out; the page and its sitemap entry both read these. */
export const showsFits = (page: FamilyPage) => !NOT_ABOUT_FIT.has(page.path)
export const mostSamples = (page: FamilyPage) => (page.productLine?.crossFamily ? 18 : undefined)
