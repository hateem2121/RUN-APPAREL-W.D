import { BALL_FILM_PATH, ballFilmWords } from './ballFilm'
import type { Metadata } from 'next'
import { FAMILY_PAGES, type FamilyPage } from './familyPages'
import { FAMILY_PAGES_RU } from './familyPages.ru'
import { type FaqTopic, faqTopicAt } from './faqs'
import { type Guide, guideAt } from './guides'
import { faqTopicAtRu, guideAtRu, policyAtRu } from './i18n/ruNames'
import type { Locale } from './locale'
import { type Policy, policyAt } from './policies'
import { buildMetadata, metaTitleOf } from './seo'

/**
 * Per-family page lookup and metadata builders (following `filmWatchMetadata` in `filmWatch.ts`).
 *
 * WHY A SIBLING MODULE. `familyPages.ts` cannot import `seo.ts` directly without closing a module
 * cycle (`seo -> shareImages -> journal -> familyPages`), and `seo.ts` imports `guides.ts`. Keeping
 * the route metadata helpers here avoids import cycles while giving all 98 English and Russian
 * family, guide, policy, and FAQ routes one place for `metaTitleOf()` + `buildMetadata()`.
 */

/** Look up a buyer (product family) page by its English path and locale. Throws if missing. */
export function familyPageAt(path: string, locale: Locale = 'en'): FamilyPage {
  const pages = locale === 'ru' ? FAMILY_PAGES_RU : FAMILY_PAGES
  const page = pages.find((entry) => entry.path === path)
  if (!page) {
    throw new Error(
      locale === 'ru'
        ? `familyPages.ru.ts has no page at ${path}`
        : `familyPages.ts has no page at ${path}`,
    )
  }
  return page
}

/** Page metadata for a buyer (product family) page in English or Russian. */
export function familyPageMetadata(path: string, locale: Locale = 'en'): Metadata {
  const page = familyPageAt(path, locale)
  return buildMetadata({
    title: metaTitleOf(page),
    description: page.description,
    path,
    locale,
  })
}

/** Look up a buyer guide by its English path and locale. */
export function guideAtForLocale(path: string, locale: Locale = 'en'): Guide {
  return locale === 'ru' ? guideAtRu(path) : guideAt(path)
}

/** Page metadata for a buyer guide in English or Russian. */
export function guideMetadata(path: string, locale: Locale = 'en'): Metadata {
  const guide = guideAtForLocale(path, locale)
  return buildMetadata({
    title: metaTitleOf(guide),
    description: guide.description,
    path,
    locale,
  })
}

/** Look up a policy page by its English path and locale. */
export function policyAtForLocale(path: string, locale: Locale = 'en'): Policy {
  return locale === 'ru' ? policyAtRu(path) : policyAt(path)
}

/** Page metadata for a policy page in English or Russian. */
export function policyMetadata(path: string, locale: Locale = 'en'): Metadata {
  const policy = policyAtForLocale(path, locale)
  return buildMetadata({
    title: metaTitleOf(policy),
    description: policy.description,
    path,
    locale,
  })
}

/** Look up an FAQ topic page by its English path and locale. */
export function faqTopicAtForLocale(path: string, locale: Locale = 'en'): FaqTopic {
  return locale === 'ru' ? faqTopicAtRu(path) : faqTopicAt(path)
}

/** Page metadata for an FAQ topic page in English or Russian. */
export function faqTopicMetadata(path: string, locale: Locale = 'en'): Metadata {
  const topic = faqTopicAtForLocale(path, locale)
  return buildMetadata({
    title: metaTitleOf(topic),
    description: topic.description,
    path,
    locale,
  })
}

/** The long ORBX film's page. Here and not in `ballFilm.ts`, which the share cards read (`seo.ts` reads them). */
export function ballFilmMetadata(locale: Locale = 'en'): Metadata {
  const { title, description } = ballFilmWords(locale)
  return buildMetadata({ title, description, path: BALL_FILM_PATH, locale })
}
