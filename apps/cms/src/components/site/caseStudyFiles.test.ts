import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { toCaseStudy } from '../../lib/caseStudyPublic'
import { CaseStudyPage } from './CaseStudyPage'

/**
 * The owner-approved case studies in `scripts/case-studies/*.json` (published by
 * `scripts/publish-case-study.mjs`), checked BEFORE they are written to the production CMS: each
 * is read by the page's own `toCaseStudy` and drawn by `CaseStudyPage`, and every word of every
 * field — the quote and its signature included — must reach the page. The CMS rules are checked
 * too: title ≤ 70, description ≤ 160, every required field filled, the date a month and year
 * (the hub's promise), no client name, and a quote only with the client's permission.
 */

const DIR = join(import.meta.dirname, '..', '..', '..', '..', '..', 'scripts', 'case-studies')
const FILES = readdirSync(DIR).filter((name) => name.endsWith('.json'))
const REQUIRED = [
  'title',
  'slug',
  'description',
  'clientDescription',
  'whatWasMade',
  'quantity',
  'timeline',
  'challenge',
  'whatWeDid',
  'result',
] as const
const TEXT_FIELDS = [
  ...REQUIRED.filter((field) => field !== 'slug'),
  'clientQuote',
  'quoteAttribution',
]

const asPublished = (study: Record<string, unknown>) => ({
  ...study,
  _status: 'published',
  firstPublishedAt: '2026-11-28T00:00:00.000Z',
  shareImage: { url: 'https://media.wear-run.com/x.jpg', alt: 'x', width: 1200, height: 630 },
})

function draw(study: Record<string, unknown>): string {
  const view = toCaseStudy(asPublished(study))
  if (!view) throw new Error('toCaseStudy refused the row')
  return renderToStaticMarkup(createElement(CaseStudyPage, { study: view }))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
}

/** The fields whose words the drawn page does not carry. */
const missingFields = (study: Record<string, unknown>, text: string) =>
  TEXT_FIELDS.filter((field) => typeof study[field] === 'string' && !text.includes(study[field]))

describe('approved case-study files', () => {
  it('there is at least one file to check', () => {
    expect(FILES.length).toBeGreaterThan(0)
  })

  for (const name of FILES) {
    const { study } = JSON.parse(readFileSync(join(DIR, name), 'utf8'))

    describe(name, () => {
      it('is drawn by CaseStudyPage with every field, the quote and its signature', () => {
        expect(missingFields(study, draw(study))).toEqual([])
      })

      it('passes the CMS rules and the hub’s promises', () => {
        expect(name).toBe(`${study.slug}.json`)
        for (const field of REQUIRED) expect(String(study[field] ?? '').trim()).not.toBe('')
        expect(study.title.length).toBeLessThanOrEqual(70)
        expect(study.description.length).toBeLessThanOrEqual(160)
        expect(study.timeline).toMatch(
          /^(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/,
        )
        expect(study.clientNamed).toBe(false)
        expect(study.clientName).toBeUndefined()
        if (study.clientQuote) expect(study.clientPermission).toBe(true)
      })
    })
  }

  it('CONTROL: a quote without the permission box is reported missing from the page', () => {
    const { study } = JSON.parse(readFileSync(join(DIR, FILES[0] ?? ''), 'utf8'))
    const withheld = { ...study, clientPermission: false }
    expect(missingFields(withheld, draw(withheld))).toEqual(['clientQuote', 'quoteAttribution'])
  })

  it('renders the production specification table when verified spec fields are populated', () => {
    const { study } = JSON.parse(readFileSync(join(DIR, FILES[0] ?? ''), 'utf8'))
    const withSpecs = {
      ...study,
      fabricWeight: '150 GSM interlock',
      stitchClass: '4-needle 6-thread flatlock',
      decorationMethod: 'Sublimation',
      aqlLevel: 'AQL 2.5',
      leadTime: '4 weeks',
    }
    const rendered = draw(withSpecs)
    expect(rendered).toContain('Production specification')
    expect(rendered).toContain('150 GSM interlock')
    expect(rendered).toContain('4-needle 6-thread flatlock')
    expect(rendered).toContain('Sublimation')
    expect(rendered).toContain('AQL 2.5')
    expect(rendered).toContain('4 weeks')
  })
})
