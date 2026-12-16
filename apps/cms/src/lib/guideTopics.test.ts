import { describe, expect, it } from 'vitest'
import { GUIDE_TOPICS, guidesByTopic, recommendedTemplateFor } from './guideTopics'
import { GUIDES } from './guides'
import {
  TEMPLATE_CATALOG,
  TEMPLATE_IDS,
  TOPIC_TEMPLATE_MAP,
  type TemplateId,
} from './templateCatalog'

/*
 * The guides index in five groups (owner, 28 Nov 2026, look-and-feel audit): every guide in exactly
 * one, in the owner's words and order. A new guide with no group would vanish from the index, so this
 * fails until it is given one.
 */
describe('the guides index topics', () => {
  it('uses the five names the owner approved, in his order', () => {
    expect(GUIDE_TOPICS.map((topic) => topic.name)).toEqual([
      'Planning an order',
      'Fabrics and fibres',
      'How garments are made',
      'Printing, labels and trims',
      'Quality, rules and shipping',
    ])
  })

  it('places every guide exactly once, and nothing that is not a guide', () => {
    const placed = GUIDE_TOPICS.flatMap((topic) => topic.paths)
    expect(new Set(placed).size, 'a guide is in two groups').toBe(placed.length)
    expect([...placed].sort()).toEqual(GUIDES.map((guide) => guide.path).sort())
  })

  it('hands the index every guide, grouped, and no empty group', () => {
    const groups = guidesByTopic()
    expect(groups.every((group) => group.guides.length > 0)).toBe(true)
    expect(groups.flatMap((group) => group.guides).length).toBe(GUIDES.length)
  })

  it('maps every topic and all 30 guides deterministically to one of the four templates', () => {
    const validIds = new Set<TemplateId>(TEMPLATE_IDS)
    for (const topic of GUIDE_TOPICS) {
      expect(validIds.has(TOPIC_TEMPLATE_MAP[topic.name] as TemplateId), topic.name).toBe(true)
    }

    const templatePages = new Map<string, TemplateId>(
      TEMPLATE_IDS.map((id) => [TEMPLATE_CATALOG[id].page, id]),
    )
    const recommendedNonTemplateIds = new Set<TemplateId>()

    for (const guide of GUIDES) {
      const id = recommendedTemplateFor(guide.path)
      expect(validIds.has(id), guide.path).toBe(true)
      const own = templatePages.get(guide.path)
      if (own) {
        expect(id, `${guide.path} should map to its own template`).toBe(own)
      } else {
        recommendedNonTemplateIds.add(id)
      }
    }

    // All four existing templates are recommended across the 26 non-template guides.
    expect(recommendedNonTemplateIds).toEqual(validIds)
  })

  it('provides non-empty EN and RU shelf titles and 1-line summaries for all four templates', () => {
    for (const id of TEMPLATE_IDS) {
      const entry = TEMPLATE_CATALOG[id]
      expect(entry.title.length, `${id} title`).toBeGreaterThan(0)
      expect(entry.summary.length, `${id} summary`).toBeGreaterThan(0)
      expect(entry.titleRu, `${id} titleRu`).toMatch(/[А-яЁё]/)
      expect(entry.summaryRu, `${id} summaryRu`).toMatch(/[А-яЁё]/)
    }
  })
})
