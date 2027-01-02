import { describe, expect, it } from 'vitest'
import { FIT_GUIDE, FITS } from './fits'
import { FIT_SECTION, GUIDE_SAMPLES, sectionRows, sectionShape } from './guideLayout'
import { guideSamples } from './samples'
import { type Guide, GUIDES, guideAt } from './guides'
import { guideAtRu } from './i18n/ruNames'
import { sectionIds } from '../components/site/GuidePage'

/**
 * What would have to break for these to fail: a section lost, repeated or moved when short ones pair up; a
 * table, photo or tool squeezed into half a row; garments drawn away from the section they follow; or a
 * renamed or rewritten section whose material pictures vanish, or stand beside words that do not name them.
 */
const BOTH = GUIDES.flatMap(({ path }) => [
  { name: path, guide: guideAt(path) },
  { name: `/ru${path}`, guide: guideAtRu(path) },
])

describe('a guide’s rows', () => {
  for (const { name, guide } of BOTH)
    it(`${name}: every section once and in order, only short ones sharing a row`, () => {
      const rows = sectionRows(guide, sectionIds(guide))
      expect(rows.flat()).toEqual(guide.sections.map((_section, index) => index))
      for (const row of rows.filter((entry) => entry.length > 1))
        for (const index of row) {
          const section = guide.sections[index]
          if (!section) throw new Error(`no section ${index}`)
          expect(sectionShape(section), section.heading).toBe('short')
          if (guide.garments?.after === section.heading) expect(index).toBe(row.at(-1))
        }
    })

  it('sees each shape', () => {
    const words = (length: number, more = {}): Guide['sections'][number] => ({
      heading: 'x',
      blocks: [{ kind: 'text', text: 'x'.repeat(length) }],
      ...more,
    })
    expect(sectionShape(words(619))).toBe('short')
    expect(sectionShape(words(620))).toBe('columns')
    expect(sectionShape(words(10, { photo: 'any' }))).toBe('full')
    expect(sectionShape({ heading: 'x', blocks: [{ kind: 'orderSteps' }] })).toBe('full')
  })
})

describe('the materials in a guide', () => {
  it('the pattern guide shows every drawn fit where it explains ease, and nowhere else', () => {
    const ids = sectionIds(guideAt(FIT_GUIDE))
    expect(ids).toContain(FIT_SECTION)
    for (const [index, id] of ids.entries())
      expect(guideSamples(FIT_GUIDE, id, index), id).toHaveLength(
        id === FIT_SECTION ? FITS.length : 0,
      )
  })
  for (const [key, wanted] of Object.entries(GUIDE_SAMPLES))
    it(`${key}: every picture, because the section's own words name it, in both languages`, () => {
      const [path = '', id = ''] = key.split('#')
      const index = sectionIds(guideAt(path)).indexOf(id)
      expect(index, 'no section has this id').toBeGreaterThanOrEqual(0)
      for (const locale of ['en', 'ru'] as const)
        expect(guideSamples(path, id, index, locale).map((sample) => sample.id)).toEqual(wanted)
      // NEGATIVE CONTROL: the same pictures beside another section's words are refused.
      expect(guideSamples(path, id, guideAt(path).sections.length, 'en')).toEqual([])
    })
})
