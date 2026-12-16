import type { Locale } from '../../lib/locale'
import { faqTopicAtForLocale } from '../../lib/routeMetadata'
import { FaqTopicPage } from './FaqPages'

/** Shared server shell for all 10 FAQ topic routes (5 English, 5 Russian). */
export function FaqTopicRoute({ path, locale = 'en' }: { path: string; locale?: Locale }) {
  return <FaqTopicPage topic={faqTopicAtForLocale(path, locale)} locale={locale} />
}
