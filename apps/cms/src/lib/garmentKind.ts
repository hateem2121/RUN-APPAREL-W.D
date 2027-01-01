import type { ProductCard } from './content'
import { FAMILY_NAMES_RU } from './families.ru'
import { GARMENT_TYPE_RU } from './garmentTypes.ru'
import type { Locale } from './locale'
import { sportOf, TEAMWEAR_SPORTS } from './sports'
import { SPORT_NAMES_RU } from './sports.ru'

/**
 * A garment type that already says what the garment is for: a sport, or a use such as training or
 * lounge. "Sweatshirt" and "Neoprene Wetsuit" do not, so those get their sport or range after them.
 */
const SAYS_ITS_USE =
  /\b(?:soccer|football|tennis|pickleball|cycling|yoga|running|training|sports?|scrimmage|lounge|commuter)\b/i

/**
 * The line under a garment's name on its card (owner, 31 Dec 2026: "each product card must also show
 * for which sports, purpose"): the CMS's own garment type, which names the sport for most garments,
 * then the sport or the range for the few whose type does not. No new claim is made here.
 *
 * `namesRange`: the line ends on the range, so the card need not say the range again as it opens.
 * A type the Russian list lacks is shown in English and marked so (WCAG 3.1.2).
 */
export function garmentKind(
  product: Pick<ProductCard, 'garmentType' | 'category'>,
  locale: Locale = 'en',
): { text: string; lang: 'en' | undefined; namesRange: boolean } {
  const type = product.garmentType?.trim() ?? ''
  if (!type) return { text: '', lang: undefined, namesRange: false }
  const ru = locale === 'ru'
  const typeRu = GARMENT_TYPE_RU[type]
  if (ru && !typeRu) return { text: type, lang: 'en', namesRange: false }
  const name = (ru && typeRu) || type
  if (SAYS_ITS_USE.test(type)) return { text: name, lang: undefined, namesRange: false }
  const sport = sportOf(type, TEAMWEAR_SPORTS)?.label
  const range = product.category ?? ''
  const use = ru ? (sport ? SPORT_NAMES_RU[sport] : FAMILY_NAMES_RU[range]) : (sport ?? range)
  return {
    text: use ? `${name} · ${use}` : name,
    lang: undefined,
    namesRange: !sport && Boolean(use),
  }
}
