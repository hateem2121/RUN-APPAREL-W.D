import {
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
    // Owner, 18 Dec 2026 ("Everything goes in"): the bar's nav holds the button and its menu only;
    // every link is in the menu, Contact LAST, after Guides.
    expect(
      [...(host.querySelector('nav')?.children ?? [])].map((child) => child.className),
    ).toEqual(['notch__menu-btn', 'notch__menu'])
    const contact = SITE_NAV_LINKS[SITE_NAV_LINKS.length - 1]
    expect(
      [...host.querySelectorAll(`#${SITE_MENU_ID} a`)].map((link) => [
        link.textContent,
        link.getAttribute('href'),
      ]),
    ).toEqual(
      [...SITE_NAV_LINKS.slice(0, -1), ...SITE_MENU_LINKS, ...(contact ? [contact] : [])].map(
        ({ href, label }) => [label, `${SITE_ORIGIN}${href}`],
      ),
    )
    // One look for every link: Contact carries no class of its own any more.
    expect([...host.querySelectorAll(`#${SITE_MENU_ID} a`)].map((link) => link.className)).toEqual([
      'nav-link',
      'nav-link',
      'nav-link',
      'nav-link nav-link--menu',
      'nav-link nav-link--menu',
      'nav-link',
    ])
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

  it("offers no pause button, and leaves the theme switch as the menu's last row (owner, 18 Dec 2026)", () => {
    expect(host.querySelector('.motion-toggle')).toBeNull()
    expect(host.textContent).not.toMatch(/motion/i)
    expect(host.querySelector(`#${SITE_MENU_ID}`)?.lastElementChild?.className).toBe('theme-toggle')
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

  it('carries garment and colour context on the Contact link and updates when colour changes', () => {
    // The one Contact, the menu's last link (owner, 18 Dec 2026).
    const contactLinks = () =>
      [...host.querySelectorAll<HTMLAnchorElement>('header a[href*="/contact"]')].map((link) =>
        link.getAttribute('href'),
      )

    // Without garment prop, Contact falls back to /contact#inquiry (#891).
    expect(contactLinks()).toEqual([`${SITE_ORIGIN}/contact#inquiry`])

    act(() =>
      root.render(
        <Header wordmark="RUN APPAREL" garment={{ productSlug: 'n001', colourSlug: 'wine' }} />,
      ),
    )
    expect(contactLinks()).toEqual([`${SITE_ORIGIN}/contact?garment=n001&colour=wine#inquiry`])

    // Switching colourway updates the Contact link to match the active colour.
    act(() =>
      root.render(
        <Header wordmark="RUN APPAREL" garment={{ productSlug: 'n001', colourSlug: 'navy' }} />,
      ),
    )
    expect(contactLinks()).toEqual([`${SITE_ORIGIN}/contact?garment=n001&colour=navy#inquiry`])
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
      const contact = host.querySelector<HTMLAnchorElement>(`#${SITE_MENU_ID} a:last-of-type`)
      expect(contact?.getAttribute('href')).toBe(
        `${SITE_ORIGIN}/ru/contact?garment=n001&colour=wine#inquiry`,
      )
    } finally {
      window.history.pushState({}, '', before)
    }
  })
})
