import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { MOTION_STORAGE_KEY } from '@run-apparel/shared'
import { describe, expect, it, vi } from 'vitest'
import { MOTION_BOOT_SCRIPT, THEME_BOOT_SCRIPT, THEME_STORAGE_KEY } from './themeBoot'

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

describe('the reduced-motion boot script', () => {
  it("reads the shared key that the viewer's inline boot script also reads", () => {
    expect(MOTION_STORAGE_KEY).toBe('run-motion')
    const viewerHtml = readFileSync(
      join(import.meta.dirname, '..', '..', '..', 'viewer', 'index.html'),
      'utf8',
    )
    expect(viewerHtml).toContain(`localStorage.getItem('${MOTION_STORAGE_KEY}')`)
    expect(viewerHtml).toMatch(/motion === 'reduced' \|\| motion === 'full'/)
  })

  it('applies a stored reduced or full choice and ignores anything else', () => {
    for (const choice of ['reduced', 'full']) {
      const result = run(choice, MOTION_BOOT_SCRIPT)
      expect(result.getItem).toHaveBeenCalledWith('run-motion')
      expect(result.setAttribute).toHaveBeenCalledWith('data-motion', choice)
    }

    expect(run(null, MOTION_BOOT_SCRIPT).setAttribute).not.toHaveBeenCalled()
    expect(run('normal', MOTION_BOOT_SCRIPT).setAttribute).not.toHaveBeenCalled()
    expect(() => run(new Error('SecurityError'), MOTION_BOOT_SCRIPT)).not.toThrow()
  })

  it('never writes, and cannot end its own <script> element', () => {
    expect(MOTION_STORAGE_KEY).toMatch(/^[a-z-]+$/)
    expect(MOTION_BOOT_SCRIPT).toContain(`localStorage.getItem('${MOTION_STORAGE_KEY}')`)
    expect(MOTION_BOOT_SCRIPT).not.toMatch(/setItem|removeItem|cookie/)
    expect(MOTION_BOOT_SCRIPT).not.toContain('</')
  })
})
