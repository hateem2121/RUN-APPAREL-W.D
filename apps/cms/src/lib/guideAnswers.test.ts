import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BUYER_QUESTIONS, TOTAL_INQUIRIES } from './buyerQuestions'
import { GUIDES, type Guide } from './guides'
import { guideAtRu } from './i18n/ruNames'
import { ORDER_PHASES } from './orderProcess'
import { ORDER_PHASES_RU } from './orderProcess.ru'

/**
 * "In short" on every guide (owner, 25 Dec 2026, 30 English and 30 Russian answers read and approved).
 * An answer may only repeat what its own guide states further down, so a fact changed there and not
 * here fails, and it may not be the lede said again.
 */
const sectionsOf = (guide: Guide, ru: boolean) =>
  JSON.stringify([guide.sections, ru ? ORDER_PHASES_RU : ORDER_PHASES])

const numbersIn = (text: string) => text.match(/\d[\d,.\u00a0]*\d|\d/g) ?? []
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/)

const BOTH = GUIDES.flatMap((guide) => [
  { name: guide.path, guide, ru: false },
  { name: `/ru${guide.path}`, guide: guideAtRu(guide.path), ru: true },
])

describe('every guide opens with a short answer', () => {
  it.each(BOTH)('$name: one short paragraph, never the lede again', ({ guide }) => {
    const words = guide.answer.split(/\s+/).length
    expect(words).toBeGreaterThanOrEqual(30)
    expect(words).toBeLessThanOrEqual(65)
    for (const said of sentences(guide.lede)) expect(sentences(guide.answer)).not.toContain(said)
  })

  it.each(BOTH)('$name: every number in it stands in the guide itself', ({ guide, ru }) => {
    const said = sectionsOf(guide, ru)
    for (const number of numbersIn(guide.answer)) expect(said, number).toContain(number)
  })

  it('NEGATIVE CONTROL: a number the guide does not state is caught', () => {
    const guide = GUIDES[0]
    if (!guide) throw new Error('no guides')
    expect(sectionsOf(guide, false)).not.toContain('73,512')
  })

  it('the buyer-question counts are the table’s', () => {
    const asked = (topic: string) =>
      BUYER_QUESTIONS.find((question) => question.topic === topic)?.count
    expect([TOTAL_INQUIRIES, asked('Minimum order'), asked('Samples')]).toEqual([20, 20, 20])
    expect([asked('Price per piece'), asked('Fabrics and fibers')]).toEqual([19, 19])
    expect([asked('Lead time'), asked('Shipping and import duty')]).toEqual([18, 18])
  })

  it('the guide page draws it under the lede', () => {
    const page = readFileSync(join(import.meta.dirname, '../components/site/GuidePage.tsx'), 'utf8')
    expect(page.indexOf('{guide.answer}')).toBeGreaterThan(page.indexOf('{guide.lede}'))
  })
})
