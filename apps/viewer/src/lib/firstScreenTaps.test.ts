import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CONSENT_STORAGE_KEY } from '@run-apparel/shared'
import { afterEach, describe, expect, it } from 'vitest'

/**
 * index.html's first-screen script notes a tap on the garment's first screen, before the app has
 * arrived, ONLY for a visitor whose stored answer is Accept at the moment of the tap (owner,
 * 18 Dec 2026, "Yes, count them"); the app counts the list when it arrives (ContactClicks.tsx).
 * This runs the script as the page holds it.
 */

const html = readFileSync(join(__dirname, '../../index.html'), 'utf8')
const SCRIPT = [...html.matchAll(/<script\s*>([\s\S]*?)<\/script\s*>/gi)]
  .map((m) => m[1] as string)
  .find((body) => body.includes('runEarlyTaps')) as string

type EarlyWindow = { runEarlyTaps?: unknown[] }

function openFirstScreen(): HTMLAnchorElement {
  document.body.innerHTML =
    '<div data-first-screen=""><a href="https://wa.me/923361777313" data-contact-place="garment-bar">WhatsApp</a></div>'
  new Function(SCRIPT)()
  return document.querySelector('a') as HTMLAnchorElement
}

function tap(link: HTMLAnchorElement) {
  link.addEventListener('click', (event) => event.preventDefault(), { once: true })
  link.click()
}

const noted = () => (window as unknown as EarlyWindow).runEarlyTaps ?? []

afterEach(() => {
  localStorage.clear()
  delete (window as unknown as EarlyWindow).runEarlyTaps
  delete (Navigator.prototype as unknown as { globalPrivacyControl?: boolean }).globalPrivacyControl
  document.body.innerHTML = ''
})

describe('a tap on the first screen before the app arrives', () => {
  it('reads the same stored answer as the app', () => {
    expect(SCRIPT, 'no first-screen tap script in index.html').toBeTruthy()
    expect(SCRIPT).toContain(`'${CONSENT_STORAGE_KEY}'`)
  })

  it('is noted for a visitor who accepted', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, 'accepted')
    const link = openFirstScreen()
    tap(link)
    expect(noted()).toEqual([link])
  })

  it.each([
    ['not answered', null],
    ['declined', 'declined'],
    ['a misspelt answer', 'Accepted'],
  ] as const)('is not noted when %s', (_label, stored) => {
    if (stored) localStorage.setItem(CONSENT_STORAGE_KEY, stored)
    tap(openFirstScreen())
    expect(noted()).toEqual([])
  })

  it('is not noted under Global Privacy Control without a stored Accept', () => {
    Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {
      get: () => true,
      configurable: true,
    })
    tap(openFirstScreen())
    expect(noted()).toEqual([])
  })

  it('reads the answer at the moment of the tap', () => {
    const link = openFirstScreen()
    tap(link)
    localStorage.setItem(CONSENT_STORAGE_KEY, 'accepted')
    expect(noted(), 'a tap before Accept was kept').toEqual([])
    tap(link)
    expect(noted()).toEqual([link])
  })

  it('does nothing on a page without a first screen', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, 'accepted')
    document.body.innerHTML = '<a href="https://wa.me/923361777313">WhatsApp</a>'
    new Function(SCRIPT)()
    tap(document.querySelector('a') as HTMLAnchorElement)
    expect((window as unknown as EarlyWindow).runEarlyTaps).toBeUndefined()
  })
})
