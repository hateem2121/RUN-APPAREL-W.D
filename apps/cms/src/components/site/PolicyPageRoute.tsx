import type { Locale } from '../../lib/locale'
import { policyAtForLocale } from '../../lib/routeMetadata'
import { PolicyPage } from './PolicyPage'

/** Shared server shell for all 14 policy routes (7 English, 7 Russian). */
export function PolicyPageRoute({ path, locale = 'en' }: { path: string; locale?: Locale }) {
  return <PolicyPage policy={policyAtForLocale(path, locale)} locale={locale} />
}
