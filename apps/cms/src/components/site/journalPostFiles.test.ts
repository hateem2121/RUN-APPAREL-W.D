import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { lexical, plainText } from '../../../../../scripts/journal-post-lexical.mjs'
import { stripUntilStable } from '../../../../../scripts/strip-until-stable.mjs'
import { JOURNAL_CLUSTERS, JOURNAL_RELATED_PAGES } from '../../lib/journal'
import { JournalBody } from './JournalBody'

/**
 * The owner-approved posts waiting in `scripts/journal-posts/*.json` (published by
 * `scripts/publish-journal-post.mjs`). Each file is checked here BEFORE it is written to the
 * production CMS: that its body, built as the script builds it, is drawn by the site's own
 * `JournalBody` with every word and link, and that each field passes the rules the CMS will apply
 * (title ≤ 70, description ≤ 160, a known topic, Read more with one guide and one buyer page).
 * A body shape the page cannot draw would otherwise be found only on the live page.
 */

const DIR = join(import.meta.dirname, '..', '..', '..', '..', '..', 'scripts', 'journal-posts')
const FILES = readdirSync(DIR).filter((name) => name.endsWith('.json'))

// Tags are stripped until none is left: one pass can join two pieces into a fresh tag, which is
// what CodeQL's js/incomplete-multi-character-sanitization flagged here (PR #509, 29 Nov 2026).
const decode = (html: string) =>
  stripUntilStable(html, /<[^>]+>/g, '')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')

/** The lines of the post a reader would miss: each must appear in the drawn page's text. */
function missingLines(body: unknown, html: string): string[] {
  const shown = decode(html)
  return plainText(body)
    .split('\n')
    .filter((line: string) => line && !shown.includes(line))
}

const draw = (body: unknown) => renderToStaticMarkup(createElement(JournalBody, { body }))

describe('approved Journal post files', () => {
  it('there is at least one file to check', () => {
    expect(FILES.length).toBeGreaterThan(0)
  })

  for (const name of FILES) {
    const { post } = JSON.parse(readFileSync(join(DIR, name), 'utf8'))

    describe(name, () => {
      it('is drawn by JournalBody with every line and every link', () => {
        const body = lexical(post.body)
        const html = draw(body)
        expect(missingLines(body, html)).toEqual([])
        const links = post.body.flatMap((entry: { p?: unknown }) =>
          Array.isArray(entry.p) ? entry.p.filter((part) => typeof part === 'object') : [],
        )
        for (const link of links) expect(html).toContain(`href="${link.link}"`)
      })

      it('passes the CMS field rules', () => {
        expect(post.title.length).toBeLessThanOrEqual(70)
        expect(post.description.length).toBeLessThanOrEqual(160)
        expect(`${name}`).toBe(`${post.slug}.json`)
        expect(JOURNAL_CLUSTERS.map((cluster) => cluster.value)).toContain(post.cluster)
        const kinds = post.relatedPages.map(
          (path: string) => JOURNAL_RELATED_PAGES.find((page) => page.path === path)?.kind,
        )
        expect(kinds).not.toContain(undefined)
        expect(kinds).toContain('guide')
        expect(kinds).toContain('buyer')
      })
    })
  }

  it('CONTROL: a line the page does not draw is reported', () => {
    const body = lexical([{ p: 'Drawn.' }, { p: 'Also drawn.' }])
    const html = draw(lexical([{ p: 'Drawn.' }]))
    expect(missingLines(body, html)).toEqual(['Also drawn.'])
  })

  it('CONTROL: an unknown block is refused, not dropped', () => {
    expect(() => lexical([{ h4: 'Too deep' }])).toThrow(/Unknown body block/)
  })
})
