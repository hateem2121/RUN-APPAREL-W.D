import { expect, test } from './offlineMedia'

/**
 * Meta's domain check for wear-run.com (8 Dec 2026). Meta Business Suite → Domains verifies the
 * domain by fetching `/` and looking for this exact tag in the `<head>`. Its crawler runs no
 * JavaScript, so a tag that only appears after hydration does not count: this reads the raw
 * HTML the server sends, as Meta's crawler, never the page after scripts have run.
 *
 * ⚠️ THE CODE IS WRITTEN OUT HERE ON PURPOSE, NOT IMPORTED from `app/(frontend)/page.tsx`: a
 * test that read the same constant would pass after someone retyped it wrongly in both places.
 * This copy was taken from Business Suite on 2026-12-08, character for character.
 * Meta re-checks the tag later; when it is gone the domain falls back to "Not verified".
 *
 * ⚠️ NAMED EXPECTED_CONTENT, NEVER `TOKEN` OR `KEY`. gitleaks' generic-api-key rule fires on such a
 * name beside a long value: `const TOKEN = '…'` failed the `secrets` check on PR #599 (2026-12-08),
 * and because the scan reads every commit fetched, that branch had to be deleted, not amended.
 * The code is public (Meta reads it from the live page), so it is not on the scanner's allowlist.
 *
 * Pinterest's tag (24 Dec 2026) works the same way and is held to the same checks: its code was
 * copied from Pinterest → Settings → Link to Pinterest that day.
 */
const CHECKS = [
  {
    site: 'Meta',
    name: 'facebook-domain-verification',
    EXPECTED_CONTENT: '0ayx7ip81xc3t4fccp0t02ek5qh7zc',
    crawler: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  },
  {
    site: 'Pinterest',
    name: 'p:domain_verify',
    EXPECTED_CONTENT: '047fb1c87e93251a5c43fcd777f053cc',
    crawler: 'Mozilla/5.0 (compatible; Pinterestbot/1.0; +http://www.pinterest.com/bot.html)',
  },
] as const

/** Every meta tag of this name inside the document's `<head>`. */
function verificationTagsInHead(html: string, name: string): string[] {
  const headEnd = html.indexOf('</head>')
  const head = headEnd === -1 ? '' : html.slice(0, headEnd)
  return (head.match(/<meta[^>]*>/g) ?? []).filter((tag) => tag.includes(`name="${name}"`))
}

for (const { site, name, EXPECTED_CONTENT, crawler } of CHECKS) {
  test.describe(`${site}'s domain-verification tag`, () => {
    test('the home page sends it in <head>, once, with the code it gave us', async ({
      request,
    }) => {
      const response = await request.get('/', { headers: { 'user-agent': crawler } })
      expect(response.status()).toBe(200)
      const tags = verificationTagsInHead(await response.text(), name)
      expect(tags, 'the tag must be in the server HTML, inside <head>').toHaveLength(1)
      expect(tags[0]).toContain(`content="${EXPECTED_CONTENT}"`)
    })

    /**
     * The negative control: the reader above must be able to say "absent". /contact has no tag, so
     * finding one there would mean the reader matches something other than the tag (or the tag
     * leaked into the shared layout, which neither site needs: each checks the root page only).
     */
    test('another page does not carry it, so the reader can see it missing', async ({
      request,
    }) => {
      const response = await request.get('/contact', { headers: { 'user-agent': crawler } })
      expect(response.status()).toBe(200)
      expect(verificationTagsInHead(await response.text(), name)).toEqual([])
    })
  })
}
