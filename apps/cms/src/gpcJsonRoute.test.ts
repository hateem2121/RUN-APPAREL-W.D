import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { GPC_SUPPORT } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import { isStaticFile } from '../door.mjs'
import { GET, dynamic } from './app/.well-known/gpc.json/route'

/**
 * The site's `/.well-known/gpc.json` (owner's choice, 9 Dec 2026). The GPC spec (w3c.github.io/gpc,
 * "GPC Support Representation", read 2026-12-09) asks for `application/json`, a JSON object whose
 * `gpc` is `true` or `false` (anything else reads as "unknown") and whose `lastUpdate` is an
 * RFC 3339 full-date or date-time (anything else reads as "unknown").
 *
 * Registered by the build: `next build` and `opennextjs-cloudflare build` both listed
 * `○ /.well-known/gpc.json` (prerendered) on 2026-12-09, and `e2e/privacyClaims.spec.ts` fetches it
 * from the running site.
 */
describe('/.well-known/gpc.json on the site', () => {
  it('is a JSON object saying the site honours GPC, with a valid date, cached for an hour', async () => {
    const response = GET()
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json')
    expect(response.headers.get('cache-control')).toBe('public, max-age=3600')
    const body: unknown = JSON.parse(await response.text())
    expect(body).toEqual(GPC_SUPPORT)
    expect(body).toMatchObject({ gpc: true })
    // A full-date: four digits, two, two, and a real day (an invalid one reads as "unknown").
    const { lastUpdate } = body as { lastUpdate: string }
    expect(lastUpdate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(new Date(`${lastUpdate}T00:00:00Z`).toISOString().slice(0, 10)).toBe(lastUpdate)
  })

  it('is prerendered, like security.txt', () => {
    expect(dynamic).toBe('force-static')
  })

  it('sits at src/app/, outside the (frontend) and (payload) groups, or it would be wrapped in <html>', () => {
    const path = fileURLToPath(new URL('./app/.well-known/gpc.json/route.ts', import.meta.url))
    expect(readFileSync(path, 'utf8')).toContain("from '@run-apparel/shared'")
    expect(path).not.toMatch(/\((frontend|payload)\)/)
  })

  it('the front door hands it on as a file, not to the page store (whose 404 would replace it)', () => {
    expect(isStaticFile('/.well-known/gpc.json')).toBe(true)
    // Negative control: a page path is not a file.
    expect(isStaticFile('/privacy')).toBe(false)
  })
})
