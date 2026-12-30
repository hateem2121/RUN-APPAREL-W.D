import { describe, expect, it } from 'vitest'
import { GLOSSARY_TERMS } from './glossary'
import { withGlossaryLinks } from './glossaryLinks'
import { GUIDES, type GuideSection } from './guides'
import { guideAtRu } from './i18n/ruNames'

const added = (sections: readonly GuideSection[], locale: 'en' | 'ru') => {
  const before = JSON.stringify(sections)
  const after = withGlossaryLinks(sections, locale)
  // Only links are added: the words, and the links already there, stay.
  expect(JSON.stringify(sections)).toBe(before)
  return after.flatMap((section, s) =>
    section.blocks.flatMap((block, b) => {
      const old = sections[s]?.blocks[b]
      const count = old && 'links' in old ? (old.links?.length ?? 0) : 0
      return 'links' in block ? (block.links ?? []).slice(count) : []
    }),
  )
}

const text = (words: string, links?: { phrase: string; href: string }[]): GuideSection[] => [
  { heading: 'A section', blocks: [{ kind: 'text', text: words, links }] },
]

describe('a guide’s trade words lead to the glossary (owner, 25 Dec 2026)', () => {
  it('links the first use only, and leaves a word another link already holds', () => {
    expect(added(text('A tech pack. A tech pack again, with grading.'), 'en')).toEqual([
      { phrase: 'tech pack', href: '/glossary#tech-pack' },
      { phrase: 'grading', href: '/glossary#grading' },
    ])
    const guide = [{ phrase: 'our tech pack guide', href: '/guides/tech-pack-template' }]
    expect(added(text('See our tech pack guide.', guide), 'en')).toEqual([])
  })

  it('never links a weight’s unit, or a word that means something else', () => {
    expect(added(text('A fabric of 240 GSM.'), 'en')).toEqual([])
    expect(added(text('Gray chips for grading color change.'), 'en')).toEqual([])
    expect(added(text('Две-три градации тиража, например 50 и 250.'), 'ru')).toEqual([])
    expect(added(text('Ткань 240\u00a0г/м², ГТЗ и ТЗК.'), 'ru')).toEqual([])
  })

  // 30 Dec 2026: five Russian guides say г/м² and ТЗ where the English ones say GSM and tech pack, and
  // had no link there.
  it('gives a Russian guide the GSM and tech pack links its English one has', () => {
    for (const guide of GUIDES) {
      const ru = added(guideAtRu(guide.path).sections, 'ru').map(({ href }) => href)
      for (const { href } of added(guide.sections, 'en'))
        if (/#(gsm|tech-pack)$/.test(href)) expect(ru, guide.path).toContain(href)
    }
  })

  const guides = GUIDES.map(({ path }) => path)
  it('reaches guides in both languages, each word once a guide, at a term the glossary has', () => {
    const terms = new Set(GLOSSARY_TERMS.map(({ id }) => `/glossary#${id}`))
    const count = { en: 0, ru: 0 }
    for (const guide of GUIDES)
      for (const [locale, sections] of [
        ['en', guide.sections],
        ['ru', guideAtRu(guide.path).sections],
      ] as const) {
        const links = added(sections, locale)
        const hrefs = links.map(({ href }) => href)
        expect(new Set(hrefs).size, `${locale} ${guide.path}`).toBe(hrefs.length)
        for (const href of hrefs) expect(terms.has(href), href).toBe(true)
        // The two guides that grade a color change, not a size.
        if (/dyeing|testing/.test(guide.path)) expect(hrefs).not.toContain('/glossary#grading')
        count[locale] += links.length
      }
    expect(guides.length).toBeGreaterThan(0)
    expect(count.en).toBeGreaterThanOrEqual(15)
    expect(count.ru).toBeGreaterThanOrEqual(12)
  })
})
