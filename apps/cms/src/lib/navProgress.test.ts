import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  arrived,
  type ClickLike,
  clientNavigationTarget,
  garmentNavigationTarget,
  MOTION_REST_AFTER_MS,
  NAV_PROGRESS_DELAY_MS,
  satinOrder,
  weavePicks,
  weaveSpread,
} from './navProgress'

describe('NAV_PROGRESS_DELAY_MS', () => {
  it('waits 0.4 s, so a tap that arrives sooner shows no line (faster-taps spec, Part 4)', () => {
    expect(NAV_PROGRESS_DELAY_MS).toBe(400)
  })
})

const here = new URL('https://wear-run.com/faq')
const click = (over: Partial<ClickLike> = {}): ClickLike => ({
  defaultPrevented: true,
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  anchor: { href: 'https://wear-run.com/', target: '', hasDownload: false },
  ...over,
})

describe('clientNavigationTarget (which taps start the loading line)', () => {
  it('a link Next took over, to another page of the site, starts it', () => {
    expect(clientNavigationTarget(click(), here)?.pathname).toBe('/')
  })

  it('a link nobody prevented is the browser’s own load, which shows its own progress', () => {
    expect(clientNavigationTarget(click({ defaultPrevented: false }), here)).toBeNull()
  })

  it('a click outside any link starts nothing', () => {
    expect(clientNavigationTarget(click({ anchor: null }), here)).toBeNull()
  })

  it('a new tab, a download, another button or a modifier key starts nothing', () => {
    const anchor = { href: 'https://wear-run.com/', target: '', hasDownload: false }
    expect(
      clientNavigationTarget(click({ anchor: { ...anchor, target: '_blank' } }), here),
    ).toBeNull()
    expect(
      clientNavigationTarget(click({ anchor: { ...anchor, hasDownload: true } }), here),
    ).toBeNull()
    expect(clientNavigationTarget(click({ button: 1 }), here)).toBeNull()
    for (const key of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey'] as const)
      expect(clientNavigationTarget(click({ [key]: true }), here)).toBeNull()
  })

  it('another site, the same page or only its #fragment starts nothing', () => {
    const to = (href: string) =>
      clientNavigationTarget(click({ anchor: { href, target: '', hasDownload: false } }), here)
    expect(to('https://example.com/')).toBeNull()
    expect(to('https://wear-run.com/faq')).toBeNull()
    expect(to('https://wear-run.com/faq#shipping')).toBeNull()
  })

  it('a change of query alone is a navigation (the products filter)', () => {
    const anchor = { href: 'https://wear-run.com/faq?family=x', target: '', hasDownload: false }
    expect(clientNavigationTarget(click({ anchor }), here)?.search).toBe('?family=x')
  })

  it('an explicit _self target is the same tab', () => {
    const anchor = { href: 'https://wear-run.com/', target: '_self', hasDownload: false }
    expect(clientNavigationTarget(click({ anchor }), here)).not.toBeNull()
  })
})

describe('garmentNavigationTarget (which garment card taps start the top loading line)', () => {
  const cardClick = (over: Partial<ClickLike> = {}): ClickLike => ({
    defaultPrevented: false,
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    anchor: {
      href: 'https://wear-run.com/products/rxps/wine',
      target: '',
      hasDownload: false,
      inProductCard: true,
    },
    ...over,
  })

  it('accepts an unmodified primary click on a link inside .product-card', () => {
    expect(garmentNavigationTarget(cardClick(), here)?.pathname).toBe('/products/rxps/wine')
  })

  it('accepts cross-origin garment viewer links inside .product-card', () => {
    const anchor = {
      href: 'https://viewer.wear-run.help/products/rxps/wine',
      target: '',
      hasDownload: false,
      inProductCard: true,
    }
    expect(garmentNavigationTarget(cardClick({ anchor }), here)?.href).toBe(
      'https://viewer.wear-run.help/products/rxps/wine',
    )
  })

  it('ignores plain links outside .product-card and clicks with no anchor', () => {
    const anchor = {
      href: 'https://wear-run.com/privacy',
      target: '',
      hasDownload: false,
      inProductCard: false,
    }
    expect(garmentNavigationTarget(cardClick({ anchor }), here)).toBeNull()
    expect(garmentNavigationTarget(cardClick({ anchor: null }), here)).toBeNull()
  })

  it('ignores clicks already prevented by client routing', () => {
    expect(garmentNavigationTarget(cardClick({ defaultPrevented: true }), here)).toBeNull()
  })

  it('ignores modifier keys, non-primary buttons, new tabs, and downloads', () => {
    const anchor = {
      href: 'https://wear-run.com/products/rxps/wine',
      target: '',
      hasDownload: false,
      inProductCard: true,
    }
    expect(
      garmentNavigationTarget(cardClick({ anchor: { ...anchor, target: '_blank' } }), here),
    ).toBeNull()
    expect(
      garmentNavigationTarget(cardClick({ anchor: { ...anchor, hasDownload: true } }), here),
    ).toBeNull()
    expect(garmentNavigationTarget(cardClick({ button: 1 }), here)).toBeNull()
    for (const key of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey'] as const)
      expect(garmentNavigationTarget(cardClick({ [key]: true }), here)).toBeNull()
  })

  it('ignores same-page links, fragments, and non-http protocols, and accepts explicit _self', () => {
    const to = (href: string, target = '') =>
      garmentNavigationTarget(
        cardClick({ anchor: { href, target, hasDownload: false, inProductCard: true } }),
        here,
      )
    expect(to('https://wear-run.com/faq')).toBeNull()
    expect(to('https://wear-run.com/faq#top')).toBeNull()
    expect(to('mailto:hello@wear-run.com')).toBeNull()
    expect(to('')).toBeNull()
    expect(to('https://wear-run.com/products/rxps/wine', '_self')?.pathname).toBe(
      '/products/rxps/wine',
    )
  })
})

describe('arrived', () => {
  it('counts path and query, not the fragment', () => {
    const to = new URL('https://wear-run.com/products?family=x')
    expect(arrived(to, new URL('https://wear-run.com/products?family=x#top'))).toBe(true)
    expect(arrived(to, new URL('https://wear-run.com/products'))).toBe(false)
    expect(arrived(to, new URL('https://wear-run.com/faq'))).toBe(false)
  })
})

describe('the woven tap', () => {
  it('has one pick per 24 px, on any screen', () => {
    expect(weavePicks(844)).toBe(35)
    expect(weavePicks(320)).toBe(13)
    expect(weavePicks(2160)).toBe(90)
    expect(weavePicks(20)).toBe(3)
  })
  it('is laid within two --ui on every screen, so a tall screen waits no longer', () => {
    for (const h of [320, 844, 2160])
      expect(weaveSpread(weavePicks(h)).total).toBeLessThanOrEqual(440)
  })
  it('gives every pick its own turn', () => {
    for (const n of [3, 13, 35, 90]) {
      expect(new Set(satinOrder(n)).size).toBe(n)
      expect(Math.max(...satinOrder(n))).toBe(n - 1)
    }
  })
})

describe('the waiting mark in the weave rests after five seconds (12 Nov 2026, C1)', () => {
  it('rests after the same five seconds as the garment page mark (WCAG 2.2 SC 2.2.2)', () => {
    expect(MOTION_REST_AFTER_MS).toBe(5000)
  })

  it('site.css stops the mark once the weave carries data-rest', () => {
    const css = readFileSync(
      join(import.meta.dirname, '..', 'app', '(frontend)', 'site.css'),
      'utf8',
    )
    const rule = /\.nav-weave\[data-rest\] \.loom-mark__pick \{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rule, 'the resting rule was not found').toMatch(/animation:\s*none/)
  })
})
