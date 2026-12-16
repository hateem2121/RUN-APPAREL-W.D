import {
  MOTION_SWITCH_NAMES,
  MOTION_SWITCH_WORDS,
  SITE_MENU_ID,
  SITE_MENU_LINKS,
  SITE_MENU_NAME,
  SITE_NAV_LABEL,
  SITE_NAV_LINKS,
  THEME_SWITCH_NAMES,
  THEME_SWITCH_WORDS,
} from '@run-apparel/shared'
import { act } from 'react'
import { type Root, createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SITE_ORIGIN } from '../lib/siteLinks'
import { Header } from './Header'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The website's bar, in the viewer (since 2026-09-24; owner decisions 2026-09-11, 2026-09-17 and
 * 2026-09-23). The markup is the site's (apps/cms/src/components/site/SiteHeader.tsx);
 * apps/cms/src/auditGuards.test.ts checks both headers carry the same markers, and both
 * browser suites check the rendered accessibility tree against packages/shared.
 */
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
  localStorage.clear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<Header wordmark="RUN APPAREL" />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe("Header — the website's bar", () => {
  it('links the name home to the site (D5), and each page to the site', () => {
    expect(host.querySelector('a.notch__wordmark')?.getAttribute('href')).toBe(SITE_ORIGIN)
    const mobileContact = host.querySelector('a.notch__contact--mobile')
    const menuBtn = host.querySelector('button.notch__menu-btn')
    expect(mobileContact?.textContent).toBe('Contact')
    expect(mobileContact?.getAttribute('href')).toBe(`${SITE_ORIGIN}/contact#inquiry`)
    // Mobile Contact sits inline in the bar before the menu button; desktop Contact sits inside
    // #site-menu immediately after Products and before Guides so desktop DOM/Tab order matches visuals.
    expect(mobileContact?.nextElementSibling).toBe(menuBtn)
    expect(
      [...host.querySelectorAll(`#${SITE_MENU_ID} a.nav-link`)].map((link) => [
        link.textContent,
        link.getAttribute('href'),
      ]),
    ).toEqual(
      [...SITE_NAV_LINKS, ...SITE_MENU_LINKS].map(({ href, label }) => [
        label,
        `${SITE_ORIGIN}${href}`,
      ]),
    )
    expect(host.querySelector(`#${SITE_MENU_ID} a.notch__contact--desktop`)?.textContent).toBe(
      'Contact',
    )
    expect(
      [...host.querySelectorAll(`#${SITE_MENU_ID} a.nav-link:not(.notch__contact--desktop)`)].map(
        (link) => [link.textContent, link.getAttribute('href')],
      ),
    ).toEqual(
      [...SITE_NAV_LINKS.slice(0, -1), ...SITE_MENU_LINKS].map(({ href, label }) => [
        label,
        `${SITE_ORIGIN}${href}`,
      ]),
    )
    expect(host.querySelector('nav')?.getAttribute('aria-label')).toBe(SITE_NAV_LABEL)
  })

  // Until 2026-11-18 the menu ended on «Русский»; the owner took it out of the bar and the menu.
  it('draws no language link, in the bar or the phone menu', () => {
    expect(host.querySelectorAll('header a[hreflang]')).toHaveLength(0)
    expect(host.textContent).not.toContain('Русский')
  })

  it("declares the browser's own popover, the list straight after its button", () => {
    const button = host.querySelector('button.notch__menu-btn')
    const list = host.querySelector(`#${SITE_MENU_ID}`)
    expect(button?.getAttribute('popovertarget')).toBe(SITE_MENU_ID)
    expect(list?.getAttribute('popover')).toBe('auto')
    expect(button?.nextElementSibling).toBe(list)
    // the icon is decoration; the name is the visually hidden word
    expect(button?.querySelector('.notch__icon')?.getAttribute('aria-hidden')).toBe('true')
    expect(button?.querySelectorAll('.notch__icon-line')).toHaveLength(3)
    expect(button?.textContent?.trim()).toBe(SITE_MENU_NAME)
    for (const attribute of ['aria-expanded', 'aria-haspopup', 'aria-controls', 'role']) {
      expect(button?.hasAttribute(attribute), `${attribute} is the browser's to supply`).toBe(false)
    }
  })

  it('puts the motion switch before the theme switch, named by its two faces, with no aria-label', () => {
    const motion = host.querySelector<HTMLButtonElement>(`#${SITE_MENU_ID} button.motion-toggle`)
    const theme = host.querySelector<HTMLButtonElement>(`#${SITE_MENU_ID} button.theme-toggle`)
    expect(motion).not.toBeNull()
    expect(motion?.nextElementSibling).toBe(theme)
    expect(motion?.hasAttribute('aria-label')).toBe(false)
    for (const [way, face] of [
      ['toReduce', '.motion-toggle__face--to-reduce'],
      ['toResume', '.motion-toggle__face--to-resume'],
    ] as const) {
      const shown = motion?.querySelector(face)
      const spoken = [...(shown?.querySelectorAll(':scope > :not([aria-hidden="true"])') ?? [])]
        .map((node) => node.textContent)
        .join('')
      expect(spoken).toBe(MOTION_SWITCH_NAMES[way])
      expect(shown?.querySelector('.motion-toggle__words[aria-hidden="true"]')?.textContent).toBe(
        MOTION_SWITCH_WORDS[way],
      )
    }
    expect(motion?.getAttribute('title')).toBe(MOTION_SWITCH_NAMES.toReduce)
    act(() => motion?.click())
    expect(document.documentElement.getAttribute('data-motion')).toBe('reduced')
    expect(motion?.getAttribute('title')).toBe(MOTION_SWITCH_NAMES.toResume)
    act(() => motion?.click())
    expect(document.documentElement.hasAttribute('data-motion')).toBe(false)
    expect(motion?.getAttribute('title')).toBe(MOTION_SWITCH_NAMES.toReduce)
  })

  it('puts the switch in the menu, named by its two faces, with no aria-label', () => {
    const theSwitch = host.querySelector(`#${SITE_MENU_ID} button.theme-toggle`)
    expect(theSwitch).not.toBeNull()
    expect(theSwitch?.hasAttribute('aria-label')).toBe(false)
    for (const [way, face] of [
      ['toDark', '.theme-toggle__face--to-dark'],
      ['toLight', '.theme-toggle__face--to-light'],
    ] as const) {
      const shown = theSwitch?.querySelector(face)
      // What assistive technology hears: the face minus what is hidden from it.
      const spoken = [...(shown?.querySelectorAll(':scope > :not([aria-hidden="true"])') ?? [])]
        .map((node) => node.textContent)
        .join('')
      expect(spoken).toBe(THEME_SWITCH_NAMES[way])
      // What the phone menu shows beside the icon (VA-52), hidden from assistive technology.
      expect(shown?.querySelector('.theme-toggle__words[aria-hidden="true"]')?.textContent).toBe(
        THEME_SWITCH_WORDS[way],
      )
    }
    // light system, nothing stored: a press would switch to dark
    expect(theSwitch?.getAttribute('title')).toBe(THEME_SWITCH_NAMES.toDark)
  })

  it('carries garment and colour context on both Contact links and updates when colour changes', () => {
    const contactLinks = () =>
      [
        host.querySelector<HTMLAnchorElement>('a.notch__contact--mobile'),
        host.querySelector<HTMLAnchorElement>(`#${SITE_MENU_ID} a.notch__contact--desktop`),
      ].map((link) => link?.getAttribute('href'))

    // Without garment prop, both Contact placements fall back to /contact#inquiry (#891).
    expect(contactLinks()).toEqual([
      `${SITE_ORIGIN}/contact#inquiry`,
      `${SITE_ORIGIN}/contact#inquiry`,
    ])

    act(() =>
      root.render(
        <Header wordmark="RUN APPAREL" garment={{ productSlug: 'n001', colourSlug: 'wine' }} />,
      ),
    )
    expect(contactLinks()).toEqual([
      `${SITE_ORIGIN}/contact?garment=n001&colour=wine#inquiry`,
      `${SITE_ORIGIN}/contact?garment=n001&colour=wine#inquiry`,
    ])

    // Switching colourway updates both Contact links to match the active colour.
    act(() =>
      root.render(
        <Header wordmark="RUN APPAREL" garment={{ productSlug: 'n001', colourSlug: 'navy' }} />,
      ),
    )
    expect(contactLinks()).toEqual([
      `${SITE_ORIGIN}/contact?garment=n001&colour=navy#inquiry`,
      `${SITE_ORIGIN}/contact?garment=n001&colour=navy#inquiry`,
    ])
    // Non-contact links stay untouched.
    const productsLink = [
      ...host.querySelectorAll<HTMLAnchorElement>(`#${SITE_MENU_ID} a.nav-link`),
    ].find((link) => link.textContent === 'Products')
    expect(productsLink?.getAttribute('href')).toBe(`${SITE_ORIGIN}/products`)
  })

  it('opens the Russian contact form with garment and colour context on Russian pages', () => {
    const before = window.location.pathname
    try {
      window.history.pushState({}, '', '/ru/products/n001/wine')
      act(() =>
        root.render(
          <Header wordmark="RUN APPAREL" garment={{ productSlug: 'n001', colourSlug: 'wine' }} />,
        ),
      )
      for (const selector of [
        'a.notch__contact--mobile',
        `#${SITE_MENU_ID} a.notch__contact--desktop`,
      ]) {
        const contact = host.querySelector<HTMLAnchorElement>(selector)
        expect(contact?.getAttribute('href')).toBe(
          `${SITE_ORIGIN}/ru/contact?garment=n001&colour=wine#inquiry`,
        )
      }
    } finally {
      window.history.pushState({}, '', before)
    }
  })
})
