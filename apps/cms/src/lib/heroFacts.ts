import { FACTS, LEAD_TIME, STANDARD_MINIMUM } from './companyFacts'
import type { Locale } from './locale'
import { FAMILY_SINCE } from './press'

/**
 * The four facts under the home headline (owner, 2026-12-17, visual audit theme I, question tool:
 * "These words"). In 10 buyer searches that day wear-run.com did not appear while Sialkot rivals
 * showed three or four numbers on their first screen; the home page showed one, in the 10px label.
 * This row replaced that label on the home page (his choice the same day: each fact said once).
 *
 * ⚠️ NO NUMBER IS TYPED HERE. Each is read from the constant every other page states it from, so the
 * home page cannot disagree with the contact page or the guides: the first-order test run and the
 * sample days from `FACTS`, the standard minimum from `STANDARD_MINIMUM` (owner, 2026-12-11), the
 * weeks from `LEAD_TIME`, the year from `LINEAGE` through `FAMILY_SINCE`. "Usually" stays on the
 * sample and the bulk time (owner, 2026-11-05 and 2026-10-06): each order's own date is in its quote.
 * 1889 is the family's year, not the company's (D45), so it reads "Family-run since".
 * `heroFacts.test.ts` fails if a figure goes missing or drifts from its source.
 */
export type HeroFact = { value: string; label: string }

const factValue = (start: string) => FACTS.find((fact) => fact.label.startsWith(start))?.value ?? ''

const FIRST_ORDER = factValue('Minimum order')
const SAMPLE_DAYS = factValue('Working days')
const BULK_WEEKS = /(\d+–\d+) weeks/.exec(LEAD_TIME)?.[1] ?? ''

const HERO_FACTS_EN: HeroFact[] = [
  {
    value: `${FIRST_ORDER} pieces`,
    label: `First order (standard ${STANDARD_MINIMUM} per style)`,
  },
  { value: `${SAMPLE_DAYS} days`, label: 'To a sample, usually (working days)' },
  { value: `${BULK_WEEKS} weeks`, label: 'Bulk, usually, from order confirmation' },
  { value: FAMILY_SINCE, label: 'Family-run since' },
]

const HERO_FACTS_RU: HeroFact[] = [
  {
    value: `${FIRST_ORDER} шт.`,
    label: `Первый заказ (обычно от ${STANDARD_MINIMUM} на модель)`,
  },
  { value: `${SAMPLE_DAYS} дней`, label: 'До образца, обычно (рабочих)' },
  { value: `${BULK_WEEKS} недели`, label: 'Серия, обычно, с подтверждения заказа' },
  { value: FAMILY_SINCE, label: 'Семейное производство с' },
]

export function heroFacts(locale: Locale): HeroFact[] {
  return locale === 'ru' ? HERO_FACTS_RU : HERO_FACTS_EN
}
