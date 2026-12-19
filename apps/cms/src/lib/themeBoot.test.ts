import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import * as themeBoot from './themeBoot'
import { THEME_BOOT_SCRIPT, THEME_STORAGE_KEY } from './themeBoot'

/** Runs a boot script against a fake `localStorage` and `document`, as the browser would. */
function run(stored: string | null | Error, script = THEME_BOOT_SCRIPT) {
  const setAttribute = vi.fn()
  const getItem = vi.fn(() => {
    if (stored instanceof Error) throw stored
    return stored
  })
  new Function('localStorage', 'document', script)(
    { getItem },
    { documentElement: { setAttribute } },
  )
  return { setAttribute, getItem }
}

describe('the theme boot script (XS-05)', () => {
  it("remembers the choice under the viewer's own key", () => {
    expect(THEME_STORAGE_KEY).toBe('run-theme')
    // A filesystem read across the app boundary, which a test may do (biome bans IMPORTS).
    const viewer = readFileSync(
      join(import.meta.dirname, '..', '..', '..', 'viewer', 'src', 'lib', 'theme.ts'),
      'utf8',
    )
    expect(viewer).toContain(`const STORAGE_KEY = '${THEME_STORAGE_KEY}'`)
  })

  it('applies a stored light or dark choice', () => {
    for (const theme of ['light', 'dark']) {
      const { setAttribute, getItem } = run(theme)
      expect(getItem).toHaveBeenCalledWith('run-theme')
      expect(setAttribute).toHaveBeenCalledWith('data-theme', theme)
    }
  })

  it('ignores anything else, and survives storage that throws', () => {
    expect(run(null).setAttribute).not.toHaveBeenCalled()
    expect(run('chartreuse').setAttribute).not.toHaveBeenCalled()
    expect(() => run(new Error('SecurityError'))).not.toThrow()
  })

  it('embeds the key as a plain literal, which is only safe while the key is a plain word', () => {
    // GitHub's code scan (CodeQL js/bad-code-sanitization, 2026-10-01) flags JSON.stringify
    // as an escape for text pasted into script code. A fixed key of letters and hyphens
    // needs no escaping at all — so the key's shape is the thing to pin, not an escaper.
    expect(THEME_STORAGE_KEY).toMatch(/^[a-z-]+$/)
    expect(THEME_BOOT_SCRIPT).toContain(`localStorage.getItem('${THEME_STORAGE_KEY}')`)
  })

  it('never writes, and cannot end its own <script> element', () => {
    // A plain visit must leave nothing on the device (e2e/headers.spec.ts): reading only.
    expect(THEME_BOOT_SCRIPT).not.toMatch(/setItem|removeItem|cookie/)
    expect(THEME_BOOT_SCRIPT).not.toContain('</')
  })
})

/**
 * The pause button and its stored choice are gone (owner, 18 Dec 2026; D60). A visitor who pressed
 * it from 12 Dec has `run-motion` on their device and no button to undo it, so neither host may
 * read it back before the first paint: only the system's Reduce motion setting decides.
 */
describe('no boot script restores the old pause choice', () => {
  it('the site boots the theme only', () => {
    expect(Object.keys(themeBoot).sort()).toEqual(['THEME_BOOT_SCRIPT', 'THEME_STORAGE_KEY'])
    expect(THEME_BOOT_SCRIPT).not.toMatch(/motion/i)
    const component = readFileSync(
      join(import.meta.dirname, '..', 'components', 'site', 'ThemeBoot.tsx'),
      'utf8',
    )
    expect(component).not.toMatch(/motion/i)
  })

  it("the viewer's inline boot script does not read it either", () => {
    const viewerHtml = readFileSync(
      join(import.meta.dirname, '..', '..', '..', 'viewer', 'index.html'),
      'utf8',
    )
    // negative control: the theme key this file pins is found the same way
    expect(viewerHtml).toContain("localStorage.getItem('run-theme')")
    expect(viewerHtml).not.toContain('run-motion')
    expect(viewerHtml).not.toContain('data-motion')
  })
})
