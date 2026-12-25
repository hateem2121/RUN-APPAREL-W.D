import { getClientQuotes, getProductCards, getSiteSettings } from '../../lib/content'
import type { Locale } from '../../lib/locale'
import { familyPageAt } from '../../lib/routeMetadata'
import { FamilyLanding } from './FamilyLanding'

/**
 * Shared server shell for all 14 buyer (product family) routes (7 English, 7 Russian).
 *
 * Fetches site settings, product cards, and client quotes in parallel and renders `<FamilyLanding>`
 * for the requested path and locale so English and Russian routes never drift on server data.
 */
export async function FamilyPageRoute({ path, locale = 'en' }: { path: string; locale?: Locale }) {
  const [settings, products, quotes] = await Promise.all([
    getSiteSettings(),
    getProductCards(locale),
    getClientQuotes(),
  ])
  return (
    <FamilyLanding
      page={familyPageAt(path, locale)}
      products={products}
      settings={settings}
      quotes={quotes}
      locale={locale}
    />
  )
}
