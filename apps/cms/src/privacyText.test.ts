import { createHash } from 'node:crypto'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import RuPrivacyPage from './app/(ru)/ru/privacy/page'
import PrivacyPage from './app/(frontend)/privacy/page'

vi.mock('./lib/content', () => ({
  getSiteSettings: async () => ({
    companyName: 'RUN APPAREL (PVT) LTD',
    email: 'someone@example.com',
  }),
}))

/**
 * The privacy notice may change its LAYOUT only, not one word (owner, 31 Dec 2026). The hashes were
 * computed from the pages at 36398d37, before the headings moved beside their text: every word, link,
 * id and element in order, with only the class names and the plain boxes taken out. A change to the words that the owner
 * has approved updates them.
 * ⚠️ 2 Jan 2027: these two hold the lines about YouTube, WHICH WAIT FOR HIS YES in the draft pull request.
 */
const fingerprint = async (page: () => Promise<ReactElement>) => {
  const body = renderToStaticMarkup(await page())
    .replace(/ class="[^"]*"/g, '')
    // Boxes that only place the text (`LegalParts.tsx`).
    .replace(/<\/?div>/g, '')
    // The fonts' addresses hold the folder the test runs in.
    .replace(/<link rel="preload"[^>]*>/g, '')
  return createHash('sha256').update(body).digest('hex')
}

describe('the privacy notice says exactly what it said before', () => {
  it('in English', async () => {
    expect(await fingerprint(PrivacyPage)).toBe(
      '6469d17f60a765c1f2fa01b1adb04c7ea7e765a5bb6721067382e8cf6390f14d',
    )
  })
  it('in Russian', async () => {
    expect(await fingerprint(RuPrivacyPage)).toBe(
      '996eba658cf19fe164a7f4dbee8f5e6e86d6e7d269c95fa21a43b24441a16158',
    )
  })
})
