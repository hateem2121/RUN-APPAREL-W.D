import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PUBLIC_PAGE_CSP, ruSourcePath, VIDEO_PAGE_SOURCES } from '../publicViewerHeaders.mjs'

/**
 * The film watch pages may play their films from media.wear-run.com (owner, 11 Dec 2026;
 * `lib/filmWatch.ts`), read out of the BUILD, as `cspNonceMarker.test.ts` reads the script guard's
 * trigger: a header is proven in `.next/routes-manifest.json`, never in a handler, because a rule
 * Next does not apply last is a rule nobody receives (apps/cms/CLAUDE.md, `withPayload`).
 *
 * What would fail this: media-src dropped or narrowed so the media host is not in it (the film shows
 * its poster and never plays), the watch pages falling off the public pages' header list (they would
 * get the 404's isolation headers instead), or the policy on them stopping being exactly
 * PUBLIC_PAGE_CSP (the script guard would stop nonce-ing them and they would keep 'unsafe-inline').
 */
const CMS_ROOT = join(import.meta.dirname, '..')
const MANIFEST = join(CMS_ROOT, '.next', 'routes-manifest.json')
const REQUIRE_BUILD = process.env.REQUIRE_BUILD_ARTIFACTS === '1'
const HAS_BUILD = existsSync(MANIFEST)

type HeaderRule = { source: string; regex: string; headers: { key: string; value: string }[] }

const builtRules = (): HeaderRule[] =>
  (JSON.parse(readFileSync(MANIFEST, 'utf8')) as { headers: HeaderRule[] }).headers

/** Last matching rule wins, over the compiled regexes. */
function received(rules: HeaderRule[], pathname: string, key: string): string | undefined {
  let value: string | undefined
  for (const rule of rules) {
    if (!new RegExp(rule.regex).test(pathname)) continue
    for (const h of rule.headers) if (h.key.toLowerCase() === key) value = h.value
  }
  return value
}

/** The sources one directive of a policy allows, or null when the policy has no such directive. */
function directive(policy: string | undefined, name: string): string[] | null {
  const found = (policy ?? '')
    .split(';')
    .map((part) => part.trim().split(/\s+/))
    .find(([head]) => head === name)
  return found ? found.slice(1) : null
}

const WATCH_PAGES = [...VIDEO_PAGE_SOURCES, ...VIDEO_PAGE_SOURCES.map(ruSourcePath)]

describe('the film watch pages’ media-src, as built', () => {
  it('a CI step that forgot to build cannot pass this file', () => {
    expect(REQUIRE_BUILD && !HAS_BUILD, 'REQUIRE_BUILD_ARTIFACTS=1 but no routes-manifest').toBe(
      false,
    )
  })

  it('the policy names the media host in media-src, and keeps the site’s own films', () => {
    expect(directive(PUBLIC_PAGE_CSP, 'media-src')).toEqual([
      "'self'",
      'https://media.wear-run.com',
    ])
  })

  it.skipIf(!HAS_BUILD && !REQUIRE_BUILD)(
    'all twelve watch pages receive it, as the public pages’ own rule (isolation included)',
    () => {
      const rules = builtRules()
      expect(WATCH_PAGES).toHaveLength(12)
      for (const path of WATCH_PAGES) {
        const policy = received(rules, path, 'content-security-policy')
        expect(policy, `${path} would not be nonce-guarded`).toBe(PUBLIC_PAGE_CSP)
        expect(directive(policy, 'media-src'), path).toContain('https://media.wear-run.com')
        // The 404's rule says `cross-origin`; a page on the public list says `same-origin`.
        expect(received(rules, path, 'cross-origin-resource-policy'), path).toBe('same-origin')
      }
    },
  )

  it.skipIf(!HAS_BUILD && !REQUIRE_BUILD)(
    'negative control: a build whose policy lost the media host fails the check',
    () => {
      const planted = builtRules().map((rule) => ({
        ...rule,
        headers: rule.headers.map((h) =>
          h.key.toLowerCase() === 'content-security-policy'
            ? {
                ...h,
                value: h.value.replace(
                  "media-src 'self' https://media.wear-run.com",
                  "media-src 'self'",
                ),
              }
            : h,
        ),
      }))
      const policy = received(planted, '/videos/kaizen-360', 'content-security-policy')
      expect(directive(policy, 'media-src')).not.toContain('https://media.wear-run.com')
      // And the same reader, on the real build, finds it.
      expect(
        directive(
          received(builtRules(), '/videos/kaizen-360', 'content-security-policy'),
          'media-src',
        ),
      ).toContain('https://media.wear-run.com')
    },
  )
})
