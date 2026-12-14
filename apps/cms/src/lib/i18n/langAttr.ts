import type { Locale } from '../locale'

/**
 * WCAG 2.2 SC 3.1.2 (Language of Parts, Technique H58): attributes for an untranslated English
 * CMS value rendered inside a Russian (`<html lang="ru">`) page.
 *
 * ⚠️ NEVER place `lang="en"` on a container that wraps Russian child text — `lang` inherits, so
 * screen readers would pronounce Russian buttons or labels with an English voice.
 */
export function englishLangAttr(localeOrRu: Locale | boolean): { lang?: 'en' } {
  const ru = localeOrRu === 'ru' || localeOrRu === true
  return ru ? { lang: 'en' } : {}
}

/**
 * Attributes for a link whose text AND destination page are English on a Russian page
 * (e.g. English news posts on `/ru/press` or case studies on `/ru/case-studies`).
 */
export function englishLinkLangAttrs(localeOrRu: Locale | boolean): {
  lang?: 'en'
  hrefLang?: 'en'
} {
  const ru = localeOrRu === 'ru' || localeOrRu === true
  return ru ? { lang: 'en', hrefLang: 'en' } : {}
}

export type LocalizedText = {
  readonly text: string
  readonly lang?: 'en'
}

/**
 * Resolves a CMS value on the given locale: returns the Russian translation when available on a
 * Russian route, or falls back to the English value tagged with `lang: 'en'` so screen readers
 * switch voices instead of reading English with Russian rules (WCAG 2.2 SC 3.1.2, Technique H58).
 */
export function resolveLocalizedText(
  localeOrRu: Locale | boolean,
  english: string,
  russian: string | null | undefined,
): LocalizedText {
  const ru = localeOrRu === 'ru' || localeOrRu === true
  if (!ru || !english) return { text: english }
  if (russian) return { text: russian }
  return { text: english, lang: 'en' }
}
