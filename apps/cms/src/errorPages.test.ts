import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import RussianSiteError from './app/(ru)/error'
import GlobalError from './app/global-error'

/**
 * EVERY PUBLIC ROOT LAYOUT HAS A CRASH PAGE OF ITS OWN, AND THE ROOT HAS ONE TOO (audit WEB-12,
 * 30 Nov 2026). Until then the Russian section, a root layout of its own, had none, and nothing
 * caught a root layout's own failure: both drew Next's plain English screen. Next 16.4.6
 * `error.md`: an `error.js` never wraps the layout beside it, and `global-error.js` is the only
 * boundary above a root layout.
 */
const APP = join(fileURLToPath(new URL('.', import.meta.url)), 'app')

/** The route groups that carry their own `<html>`: a layout straight inside the group. */
function rootLayoutGroups(): string[] {
  return (
    readdirSync(APP, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^\(.+\)$/.test(entry.name))
      .map((entry) => entry.name)
      // `layout.cms.tsx` is the admin's: only the whole build reads that ending (apps/cms/CLAUDE.md).
      .filter((group) =>
        ['layout.tsx', 'layout.cms.tsx'].some((name) => existsSync(join(APP, group, name))),
      )
  )
}

/** The first <button> in an element tree, found without a DOM (the pages use no hooks). */
function findButton(node: ReactNode): ReactElement<{ onClick?: () => void }> | null {
  if (!isValidElement(node)) return null
  const element = node as ReactElement<{ onClick?: () => void; children?: ReactNode }>
  if (element.type === 'button') return element
  const children = Array.isArray(element.props.children)
    ? element.props.children
    : [element.props.children]
  for (const child of children) {
    const found = findButton(child as ReactNode)
    if (found) return found
  }
  return null
}

describe('every root layout can fail into a page of the site’s own (WEB-12)', () => {
  it('finds the three root layouts, so the check below is not vacuous', () => {
    // (payload) is the admin; Payload's own RootLayout draws its errors, so it is not required to
    // carry the site's page, but it must still be found here or the walk is broken.
    expect(rootLayoutGroups().sort()).toEqual(['(frontend)', '(payload)', '(ru)'])
  })

  it('gives each PUBLIC root layout an error.tsx beside it, and the root a global-error.tsx', () => {
    const missing = rootLayoutGroups()
      .filter((group) => group !== '(payload)')
      .filter((group) => !existsSync(join(APP, group, 'error.tsx')))
    expect(missing).toEqual([])
    expect(existsSync(join(APP, 'global-error.tsx'))).toBe(true)
  })
})

describe('the Russian crash page', () => {
  const html = renderToStaticMarkup(
    createElement(RussianSiteError, { error: new Error('boom-ru'), retry: () => {} }),
  )

  it('speaks Russian, links the Russian products and keeps the address', () => {
    expect(html.match(/<h1/g)).toHaveLength(1)
    expect(html).toContain('Попробовать ещё раз</button>')
    expect(html).toContain('href="/ru/products"')
    expect(html).toContain(`mailto:${DEFAULT_SITE_SETTINGS.email}`)
    // No English left behind from the page it was copied from.
    expect(html).not.toMatch(/Try again|See products|Something went wrong/)
  })

  it('never shows the error text (a message on a public page is a leak)', () => {
    expect(html).not.toContain('boom-ru')
  })

  it('"Попробовать ещё раз" calls retry(), which re-fetches, and never reset()', () => {
    const retry = vi.fn()
    const reset = vi.fn()
    const tree = (RussianSiteError as unknown as (props: object) => ReactNode)({
      error: new Error('boom'),
      retry,
      reset,
    })
    findButton(tree)?.props.onClick?.()
    expect(retry).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
  })
})

describe('the site-wide crash page (global-error.tsx)', () => {
  const html = renderToStaticMarkup(
    createElement(GlobalError, { error: new Error('boom-root'), retry: () => {} }),
  )

  it('brings its own document, title and one heading', () => {
    expect(html).toMatch(/^<html lang="en">/)
    expect(html).toContain('<body>')
    expect(html).toContain('<title>Something went wrong | RUN APPAREL</title>')
    expect(html.match(/<h1/g)).toHaveLength(1)
  })

  it('offers a retry, the products, the address and the Russian site, and never the error text', () => {
    expect(html).toContain('Try again</button>')
    expect(html).toContain('href="/products"')
    expect(html).toContain(`mailto:${DEFAULT_SITE_SETTINGS.email}`)
    expect(html).toMatch(/lang="ru"[^>]*>Что-то пошло не так/)
    expect(html).toContain('href="/ru"')
    expect(html).not.toContain('boom-root')
  })

  it('"Try again" calls retry() and never reset()', () => {
    const retry = vi.fn()
    const reset = vi.fn()
    const tree = (GlobalError as unknown as (props: object) => ReactNode)({
      error: new Error('boom'),
      retry,
      reset,
    })
    findButton(tree)?.props.onClick?.()
    expect(retry).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
  })
})

describe('the site-wide crash page links no stylesheet of its own (firstPaint.spec’s two)', () => {
  const cssImports = (file: string) =>
    [...readFileSync(join(APP, file), 'utf8').matchAll(/^import '([^']+\.css)'$/gm)].map(
      (match) => match[1],
    )

  // Next links global-error's CSS on EVERY page, and Turbopack chunks by the set imported together:
  // a first version imported five of the eight files and every page linked a third render-blocking
  // stylesheet (Chromium and Firefox, 30 Nov 2026). The root 404 imports the layout's set and adds none.
  it('imports exactly the stylesheets the root 404 imports, in the same order', () => {
    expect(cssImports('global-error.tsx')).toEqual(cssImports('not-found.tsx'))
    expect(cssImports('global-error.tsx')).toHaveLength(8)
  })
})
