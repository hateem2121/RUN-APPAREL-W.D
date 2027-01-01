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
      '1e831dd06affcd1c8a8d066e7d1c0685154e7e797cb3abe44dfecdbf3c9eeef2',
    )
  })
  it('in Russian', async () => {
    expect(await fingerprint(RuPrivacyPage)).toBe(
      '30ed6a7304bf041328fad477b159c7be4c52eeefa244a57d46a762904f8eaea8',
    )
  })
})
