import { CONSENT_STORAGE_KEY } from '@run-apparel/shared'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ContactClicks } from './ContactClicks'

/**
 * The tap backstop on the error screens (#838): with `bootIfAccepted`, a contact tap starts the
 * trackers for a visitor who already accepted, for when the cookie question's own start did not
 * run (`FallbackChromeBoundary` in ErrorBoundary.tsx drops a chrome piece that throws, the
 * banner included). Rendered here WITHOUT `ConsentBanner`, which is the case the backstop exists
 * for: every screen that carries the banner starts the trackers on load and hides this path
 * (spec review of the combined batch, 16 Dec 2026).
 */
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type TrackerFlags = { runTrackersStarted?: boolean; runTrackersPending?: unknown }

let host: HTMLDivElement
let root: Root
let webdriverDescriptor: PropertyDescriptor | undefined

function setWebdriver(value: boolean) {
  Object.defineProperty(Navigator.prototype, 'webdriver', {
    get: () => value,
    configurable: true,
  })
}

const started = () => {
  const win = window as unknown as TrackerFlags
  return Boolean(win.runTrackersStarted || win.runTrackersPending)
}

function renderWithLink(bootIfAccepted: boolean) {
  act(() => {
    root.render(
      <div data-contact-place="garment-error">
        <ContactClicks email="hello@example.com" bootIfAccepted={bootIfAccepted} />
        <a href="mailto:hello@example.com">Email</a>
      </div>,
    )
  })
  const link = host.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')
  if (!link) throw new Error('no link rendered')
  return link
}

function tap(link: HTMLAnchorElement) {
  const preventNav = (event: Event) => event.preventDefault()
  host.addEventListener('click', preventNav)
  link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  host.removeEventListener('click', preventNav)
}

beforeEach(() => {
  webdriverDescriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, 'webdriver')
  for (const script of [...document.head.querySelectorAll('script')]) script.remove()
  const win = window as unknown as Record<string, unknown>
  for (const key of [
    'runEarlyTaps',
    'dataLayer',
    'gtag',
    'posthog',
    'trackingFunctions',
    'runTrackersStarted',
    'runTrackersPending',
    'runPostHogQueue',
    'runPostHogFlushBound',
  ]) {
    delete win[key]
  }
  localStorage.clear()
  setWebdriver(false)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  localStorage.clear()
  if (webdriverDescriptor) {
    Object.defineProperty(Navigator.prototype, 'webdriver', webdriverDescriptor)
  } else {
    delete (Navigator.prototype as unknown as { webdriver?: boolean }).webdriver
  }
})

describe('ContactClicks tap backstop (bootIfAccepted)', () => {
  it('starts the trackers on a contact tap when the visitor already accepted', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, 'accepted')
    const link = renderWithLink(true)
    expect(started(), 'nothing starts before the tap without the banner').toBe(false)
    tap(link)
    expect(started()).toBe(true)
  })

  it('control: without bootIfAccepted the same tap starts nothing', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, 'accepted')
    tap(renderWithLink(false))
    expect(started()).toBe(false)
  })

  it.each([
    ['unanswered', null],
    ['declined', 'declined'],
  ] as const)('starts nothing on a tap when %s', (_label, stored) => {
    if (stored) localStorage.setItem(CONSENT_STORAGE_KEY, stored)
    tap(renderWithLink(true))
    expect(started()).toBe(false)
  })

  it('starts nothing under automation (navigator.webdriver)', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, 'accepted')
    setWebdriver(true)
    tap(renderWithLink(true))
    expect(started()).toBe(false)
  })
})

describe('taps on the first screen before the app arrived (index.html runEarlyTaps)', () => {
  const contactClicks = () =>
    ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [])
      .map((entry) => Array.from(entry))
      .filter((args) => args[1] === 'contact_click')

  it('counts each once when the app arrives, and not again when the effect runs again', () => {
    const early = document.createElement('a')
    early.href = 'https://wa.me/923361777313'
    early.setAttribute('data-contact-place', 'garment-bar')
    const win = window as unknown as TrackerFlags & { runEarlyTaps?: unknown[] }
    win.runEarlyTaps = [early]
    win.runTrackersStarted = true
    renderWithLink(false)
    expect(contactClicks()).toEqual([
      ['event', 'contact_click', { method: 'whatsapp', place: 'garment-bar' }],
    ])
    expect(win.runEarlyTaps).toEqual([])
    // A remount (React's StrictMode does this in development) finds the list empty.
    act(() => root.render(<ContactClicks email="hello@example.com" />))
    expect(contactClicks()).toHaveLength(1)
  })
})
