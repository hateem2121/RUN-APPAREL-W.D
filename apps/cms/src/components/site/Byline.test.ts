import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BYLINES } from '../../lib/bylines'
import { POLICIES_RU } from '../../lib/policies.ru'
import { Byline } from './Byline'

describe('Byline', () => {
  it('renders the Russian modification date on non-policy Russian byline pages', () => {
    for (const path of [
      '/guides/minimum-order-and-samples',
      '/careers',
      '/about',
      '/inside-the-factory',
    ]) {
      const entry = BYLINES[path]
      if (!entry) throw new Error(`missing byline for ${path}`)
      const enHtml = renderToStaticMarkup(createElement(Byline, { path, locale: 'en' }))
      const ruHtml = renderToStaticMarkup(createElement(Byline, { path, locale: 'ru' }))
      expect(enHtml, `${path} en`).toContain(`dateTime="${entry.changed.on.slice(0, 10)}"`)
      expect(ruHtml, `${path} ru`).toContain(`dateTime="${entry.changedRu.on.slice(0, 10)}"`)
    }
    // Negative control: /careers has distinct EN (2026-10-26) and RU (2026-11-15) dates.
    const careers = BYLINES['/careers']
    expect(careers?.changed.on.slice(0, 10)).not.toBe(careers?.changedRu.on.slice(0, 10))
  })

  it('calls the day the words last changed "Last updated", never a check (owner, 25 Dec 2026)', () => {
    for (const path of ['/guides/clothing-labels', '/careers', '/about', '/inside-the-factory']) {
      const en = renderToStaticMarkup(createElement(Byline, { path, locale: 'en' }))
      const ru = renderToStaticMarkup(createElement(Byline, { path, locale: 'ru' }))
      expect(en, path).toContain('<dt>Last updated</dt>')
      expect(ru, path).toContain('<dt>Обновлено</dt>')
      expect(en + ru, path).not.toMatch(/Last checked|Последняя проверка/)
    }
  })

  it('keeps Russian policy pages aligned with the owner-approved English lastReviewed date', () => {
    for (const policy of POLICIES_RU) {
      const entry = BYLINES[policy.path]
      if (!entry) throw new Error(`missing byline for ${policy.path}`)
      const ruHtml = renderToStaticMarkup(
        createElement(Byline, { path: policy.path, dateLabel: 'Last reviewed', locale: 'ru' }),
      )
      expect(ruHtml, policy.path).toContain(`dateTime="${policy.lastReviewed}"`)
      expect(ruHtml, policy.path).toContain(`dateTime="${entry.changed.on.slice(0, 10)}"`)
    }
    // Negative control: /policies/environmental has a newer Russian sitemap date (2026-12-12)
    // than its owner-approved review date (2026-11-10), and Byline must display 2026-11-10.
    const envPolicy = POLICIES_RU.find((p) => p.path === '/policies/environmental')
    const envByline = BYLINES['/policies/environmental']
    expect(envByline?.changedRu.on.slice(0, 10)).not.toBe(envPolicy?.lastReviewed)
    const html = renderToStaticMarkup(
      createElement(Byline, {
        path: '/policies/environmental',
        dateLabel: 'Last reviewed',
        locale: 'ru',
      }),
    )
    expect(html).toContain(`dateTime="${envPolicy?.lastReviewed}"`)
    expect(html).not.toContain(`dateTime="${envByline?.changedRu.on.slice(0, 10)}"`)
  })

  it('links named person authors to their localized /about anchor and keeps role authors plain text', () => {
    const enPerson = renderToStaticMarkup(
      createElement(Byline, { path: '/guides/3d-garment-reference', locale: 'en' }),
    )
    expect(enPerson).toContain(
      '<a class="page-byline__author" href="/about#m-hateem-jamshaid">M. Hateem Jamshaid</a>',
    )

    const ruPerson = renderToStaticMarkup(
      createElement(Byline, { path: '/guides/3d-garment-reference', locale: 'ru' }),
    )
    expect(ruPerson).toContain(
      '<a class="page-byline__author" href="/ru/about#m-hateem-jamshaid">M. Hateem Jamshaid</a>',
    )

    const enRole = renderToStaticMarkup(
      createElement(Byline, { path: '/guides/minimum-order-and-samples', locale: 'en' }),
    )
    expect(enRole).not.toContain('<a ')
    expect(enRole).toContain('<dd>Merchandiser, RUN APPAREL</dd>')
  })
})
