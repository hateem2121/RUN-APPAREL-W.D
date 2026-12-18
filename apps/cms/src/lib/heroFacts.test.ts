import { describe, expect, it } from 'vitest'
import { FACTS, LEAD_TIME, LINEAGE, STANDARD_MINIMUM } from './companyFacts'
import { heroFacts } from './heroFacts'

/**
 * The home page's four facts (owner, 2026-12-17, "These words"). Each figure must be the one the
 * rest of the site states, read from its constant: a hand-typed copy is how a home page ends up
 * telling a buyer 50 while the contact page says 250 (the two disagreed until 2026-12-11).
 */
const firstOrder = FACTS.find((fact) => fact.label.startsWith('Minimum order'))?.value
const sampleDays = FACTS.find((fact) => fact.label.startsWith('Working days'))?.value

/** Everything wrong with a set of facts, as sentences. */
function problemsWith(facts: { value: string; label: string }[]): string[] {
  const problems: string[] = []
  if (facts.length !== 4) problems.push(`${facts.length} facts, not 4`)
  const text = facts.map((fact) => `${fact.value} ${fact.label}`).join(' | ')
  if (facts.some((fact) => !fact.value.trim() || !fact.label.trim())) problems.push('an empty part')
  for (const [name, figure] of [
    ['the first-order test run', firstOrder],
    ['the standard minimum', STANDARD_MINIMUM],
    ['the sample days', sampleDays],
    ['the bulk weeks', /(\d+–\d+) weeks/.exec(LEAD_TIME)?.[1]],
    ['the family year', /\b(1[89]\d\d)\b/.exec(LINEAGE)?.[1]],
  ] as const) {
    if (!figure || !text.includes(figure)) problems.push(`${name} (${figure}) is missing`)
  }
  return problems
}

describe('the four facts under the home headline', () => {
  it.each(['en', 'ru'] as const)('%s: says each figure the rest of the site says', (locale) => {
    expect(problemsWith(heroFacts(locale))).toEqual([])
  })

  it('keeps "usually" on the sample and the bulk time, and 1889 on the family', () => {
    const en = heroFacts('en').map((fact) => `${fact.value} ${fact.label}`)
    expect(en).toEqual([
      `${firstOrder} pieces First order (standard ${STANDARD_MINIMUM} per style)`,
      `${sampleDays} days To a sample, usually (working days)`,
      '2–4 weeks Bulk, usually, from order confirmation',
      '1889 Family-run since',
    ])
    const ru = heroFacts('ru').map((fact) => `${fact.value} ${fact.label}`)
    expect(ru).toEqual([
      `${firstOrder} шт. Первый заказ (обычно от ${STANDARD_MINIMUM} на модель)`,
      `${sampleDays} дней До образца, обычно (рабочих)`,
      '2–4 недели Серия, обычно, с подтверждения заказа',
      '1889 Семейное производство с',
    ])
  })

  // NEGATIVE CONTROL: a figure that drifted from its source, or a fact that went missing, is caught.
  it('sees the fault: a drifted figure and a missing fact', () => {
    const drifted = heroFacts('en').map((fact) =>
      fact.value === '2–4 weeks' ? { ...fact, value: '3–5 weeks' } : fact,
    )
    expect(problemsWith(drifted)).toEqual(['the bulk weeks (2–4) is missing'])
    expect(problemsWith(heroFacts('en').slice(1))).toEqual([
      '3 facts, not 4',
      `the first-order test run (${firstOrder}) is missing`,
      `the standard minimum (${STANDARD_MINIMUM}) is missing`,
    ])
  })
})
