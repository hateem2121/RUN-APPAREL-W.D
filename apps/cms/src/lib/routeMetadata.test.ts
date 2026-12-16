import { describe, expect, it } from 'vitest'
import { FAMILY_PAGES } from './familyPages'
import { FAMILY_PAGES_RU } from './familyPages.ru'
import { FAQ_TOPICS } from './faqs'
import { FAQ_TOPICS_RU } from './faqs.ru'
import { LIBRARY_GUIDES_RU } from './guideLibrary.ru'
import { GUIDES } from './guides'
import { GUIDES_RU } from './guides.ru'
import { POLICIES } from './policies'
import { POLICIES_RU } from './policies.ru'
import {
  familyPageAt,
  familyPageMetadata,
  faqTopicAtForLocale,
  faqTopicMetadata,
  guideAtForLocale,
  guideMetadata,
  policyAtForLocale,
  policyMetadata,
} from './routeMetadata'
import { buildMetadata, metaTitleOf } from './seo'

describe('routeMetadata', () => {
  it('builds identical metadata for all 14 family pages (EN and RU)', () => {
    for (const page of FAMILY_PAGES) {
      expect(familyPageAt(page.path)).toBe(page)
      expect(familyPageAt(page.path, 'en')).toBe(page)
      expect(familyPageMetadata(page.path)).toEqual(
        buildMetadata({
          title: metaTitleOf(page),
          description: page.description,
          path: page.path,
          locale: 'en',
        }),
      )
    }
    for (const page of FAMILY_PAGES_RU) {
      expect(familyPageAt(page.path, 'ru')).toBe(page)
      expect(familyPageMetadata(page.path, 'ru')).toEqual(
        buildMetadata({
          title: metaTitleOf(page),
          description: page.description,
          path: page.path,
          locale: 'ru',
        }),
      )
    }
  })

  it('builds identical metadata with metaTitleOf() for all 60 guide routes (EN and RU)', () => {
    for (const guide of GUIDES) {
      expect(guideAtForLocale(guide.path)).toBe(guide)
      expect(guideMetadata(guide.path)).toEqual(
        buildMetadata({
          title: metaTitleOf(guide),
          description: guide.description,
          path: guide.path,
          locale: 'en',
        }),
      )
    }
    for (const guide of [...GUIDES_RU, ...LIBRARY_GUIDES_RU]) {
      expect(guideAtForLocale(guide.path, 'ru')).toBe(guide)
      expect(guideMetadata(guide.path, 'ru')).toEqual(
        buildMetadata({
          title: metaTitleOf(guide),
          description: guide.description,
          path: guide.path,
          locale: 'ru',
        }),
      )
    }
    // NEGATIVE CONTROL: a guide whose metaTitle differs from title uses metaTitle, not title.
    const withMetaTitle = [...GUIDES_RU, ...LIBRARY_GUIDES_RU].find(
      (entry) => entry.metaTitle && entry.metaTitle !== entry.title,
    )
    expect(withMetaTitle).toBeDefined()
    if (withMetaTitle) {
      const meta = guideMetadata(withMetaTitle.path, 'ru')
      expect(meta.title).toBe(withMetaTitle.metaTitle)
      expect(meta.title).not.toBe(withMetaTitle.title)
    }
  })

  it('builds identical metadata with metaTitleOf() for all 14 policy routes (EN and RU)', () => {
    for (const policy of POLICIES) {
      expect(policyAtForLocale(policy.path)).toBe(policy)
      expect(policyMetadata(policy.path)).toEqual(
        buildMetadata({
          title: metaTitleOf(policy),
          description: policy.description,
          path: policy.path,
          locale: 'en',
        }),
      )
    }
    for (const policy of POLICIES_RU) {
      expect(policyAtForLocale(policy.path, 'ru')).toBe(policy)
      expect(policyMetadata(policy.path, 'ru')).toEqual(
        buildMetadata({
          title: metaTitleOf(policy),
          description: policy.description,
          path: policy.path,
          locale: 'ru',
        }),
      )
    }
    // NEGATIVE CONTROL: a policy with metaTitle uses metaTitle, not its short title.
    const workplace = POLICIES.find((entry) => entry.path === '/policies/workplace-conduct')
    expect(workplace?.metaTitle).toBeTruthy()
    expect(policyMetadata('/policies/workplace-conduct').title).toBe(workplace?.metaTitle)
    expect(policyMetadata('/policies/workplace-conduct').title).not.toBe(workplace?.title)
  })

  it('builds identical metadata for all 10 FAQ topic routes (EN and RU)', () => {
    for (const topic of FAQ_TOPICS) {
      expect(faqTopicAtForLocale(topic.path)).toBe(topic)
      expect(faqTopicMetadata(topic.path)).toEqual(
        buildMetadata({
          title: metaTitleOf(topic),
          description: topic.description,
          path: topic.path,
          locale: 'en',
        }),
      )
    }
    for (const topic of FAQ_TOPICS_RU) {
      expect(faqTopicAtForLocale(topic.path, 'ru')).toBe(topic)
      expect(faqTopicMetadata(topic.path, 'ru')).toEqual(
        buildMetadata({
          title: metaTitleOf(topic),
          description: topic.description,
          path: topic.path,
          locale: 'ru',
        }),
      )
    }
  })

  it('throws clear errors for unknown paths in both locales', () => {
    expect(() => familyPageAt('/no-such-family', 'en')).toThrow('familyPages.ts has no page')
    expect(() => familyPageAt('/no-such-family', 'ru')).toThrow('familyPages.ru.ts has no page')
    expect(() => guideAtForLocale('/guides/no-such-guide', 'en')).toThrow()
    expect(() => guideAtForLocale('/guides/no-such-guide', 'ru')).toThrow()
    expect(() => policyAtForLocale('/policies/no-such-policy', 'en')).toThrow()
    expect(() => policyAtForLocale('/policies/no-such-policy', 'ru')).toThrow()
    expect(() => faqTopicAtForLocale('/faq/no-such-topic', 'en')).toThrow()
    expect(() => faqTopicAtForLocale('/faq/no-such-topic', 'ru')).toThrow()
  })
})
