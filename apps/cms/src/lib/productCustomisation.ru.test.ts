import { describe, expect, it } from 'vitest'
import {
  extractPlainTextFromHtml,
  PRODUCT_CUSTOMISATION_RU,
  russianCustomisationIntroHtml,
  russianCustomisationSteps,
} from './productCustomisation.ru'

describe('PRODUCT_CUSTOMISATION_RU', () => {
  it('covers all 45 live products with non-empty Russian intro and 4 Russian steps', () => {
    const slugs = Object.keys(PRODUCT_CUSTOMISATION_RU)
    expect(slugs).toHaveLength(45)
    for (const slug of slugs) {
      const entry = PRODUCT_CUSTOMISATION_RU[slug]!
      expect(entry.intro.en.trim(), `${slug} intro.en`).not.toBe('')
      expect(entry.intro.ru.trim(), `${slug} intro.ru`).toMatch(/[А-Яа-яЁё]/)
      expect(entry.steps, `${slug} steps`).toHaveLength(4)
      for (const step of entry.steps) {
        expect(step.titleEn.trim(), `${slug} titleEn`).not.toBe('')
        expect(step.titleRu.trim(), `${slug} titleRu`).toMatch(/[А-Яа-яЁё]/)
        expect(step.bodyEn.trim(), `${slug} bodyEn`).not.toBe('')
        expect(step.bodyRu.trim(), `${slug} bodyRu`).toMatch(/[А-Яа-яЁё]/)
      }
    }
  })

  it('extracts plain text from Payload richText HTML and decodes apostrophe entities', () => {
    expect(
      extractPlainTextFromHtml(
        '<div class="payload-richtext"><p>A men&#39;s jacket &amp; vest</p></div>',
      ),
    ).toBe("A men's jacket & vest")
  })

  it('projects Russian intro HTML only when stored English matches verbatim', () => {
    const entry = PRODUCT_CUSTOMISATION_RU['r-wzu']!
    const htmlWithEntity = `<div class="payload-richtext"><p>${entry.intro.en.replaceAll("'", '&#39;')}</p></div>`
    const projected = russianCustomisationIntroHtml('r-wzu', htmlWithEntity)
    expect(projected).toContain(entry.intro.ru)
    expect(projected).toMatch(/^<div class="payload-richtext"><p>.*<\/p><\/div>$/)

    // Any 1-character drift in CMS English drops the Russian projection
    const drifted = `<div class="payload-richtext"><p>${entry.intro.en} (updated)</p></div>`
    expect(russianCustomisationIntroHtml('r-wzu', drifted)).toBeUndefined()
    expect(russianCustomisationIntroHtml('unknown-slug', htmlWithEntity)).toBeUndefined()
  })

  it('projects Russian steps only when every stored English step matches verbatim', () => {
    const entry = PRODUCT_CUSTOMISATION_RU.rxps!
    const steps = entry.steps.map((s, idx) => ({
      number: idx + 1,
      title: s.titleEn,
      body: s.bodyEn,
    }))
    const projected = russianCustomisationSteps('rxps', steps)
    expect(projected).toEqual(
      entry.steps.map((s, idx) => ({
        number: idx + 1,
        title: s.titleRu,
        body: s.bodyRu,
      })),
    )

    // Drifting one step body disables projection so no stale Russian is served
    const driftedBody = steps.map((s, idx) => (idx === 2 ? { ...s, body: `${s.body}!` } : s))
    expect(russianCustomisationSteps('rxps', driftedBody)).toBeUndefined()

    // Drifting one step title or changing step count also disables projection
    const driftedTitle = steps.map((s, idx) => (idx === 0 ? { ...s, title: 'CHANGED' } : s))
    expect(russianCustomisationSteps('rxps', driftedTitle)).toBeUndefined()
    expect(russianCustomisationSteps('rxps', steps.slice(0, 3))).toBeUndefined()
    expect(russianCustomisationSteps('unknown-slug', steps)).toBeUndefined()
  })
})
