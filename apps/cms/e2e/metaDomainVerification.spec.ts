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
 */
const EXPECTED_CONTENT = '0ayx7ip81xc3t4fccp0t02ek5qh7zc'
const META_CRAWLER = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'

/** Every `facebook-domain-verification` meta tag inside the document's `<head>`. */
function verificationTagsInHead(html: string): string[] {
  const headEnd = html.indexOf('</head>')
  const head = headEnd === -1 ? '' : html.slice(0, headEnd)
  return head.match(/<meta[^>]*name="facebook-domain-verification"[^>]*>/g) ?? []
}

test.describe("Meta's domain-verification tag", () => {
  test('the home page sends it in <head>, once, with the code from Business Suite', async ({
    request,
  }) => {
    const response = await request.get('/', { headers: { 'user-agent': META_CRAWLER } })
    expect(response.status()).toBe(200)
    const tags = verificationTagsInHead(await response.text())
    expect(tags, 'the tag must be in the server HTML, inside <head>').toHaveLength(1)
    expect(tags[0]).toContain(`content="${EXPECTED_CONTENT}"`)
  })

  /**
   * The negative control: the reader above must be able to say "absent". /contact has no tag, so
   * finding one there would mean the reader matches something other than the tag (or the tag
   * leaked into the shared layout, which Meta does not need: it checks the root page only).
   */
  test('another page does not carry it, so the reader can see it missing', async ({ request }) => {
    const response = await request.get('/contact', { headers: { 'user-agent': META_CRAWLER } })
    expect(response.status()).toBe(200)
    expect(verificationTagsInHead(await response.text())).toEqual([])
  })
})
