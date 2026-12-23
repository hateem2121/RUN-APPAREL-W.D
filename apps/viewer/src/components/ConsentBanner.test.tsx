import { CONSENT_OPEN_EVENT, CONSENT_STORAGE_KEY } from '@run-apparel/shared'
import { act } from 'react'
import { type Root, createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConsentBanner } from './ConsentBanner'
import { registerRussian } from '../lib/locale'
import { RU_PACK } from '../lib/ru'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
let webdriverDescriptor: PropertyDescriptor | undefined

const render = (node: React.ReactNode) => act(() => root.render(node))

const button = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find((el) => el.textContent === label)

function createLandmark(tag: 'main' | 'div', id: string) {
  const el = document.createElement(tag)
  el.id = id
  el.tabIndex = -1
  document.body.appendChild(el)
  return el
}

beforeEach(() => {
  localStorage.clear()
  webdriverDescriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, 'webdriver')
  Object.defineProperty(Navigator.prototype, 'webdriver', {
    get: () => false,
    configurable: true,
  })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  document.getElementById('main-content')?.remove()
  document.getElementById('viewer-top')?.remove()
  for (const script of [...document.head.querySelectorAll('script')]) script.remove()
  const win = window as unknown as Record<string, unknown>
  delete win.dataLayer
  delete win.gtag
  delete win.posthog
  delete win.fbq
  delete win._fbq
  delete win.trackingFunctions
  localStorage.clear()
  if (webdriverDescriptor) {
    Object.defineProperty(Navigator.prototype, 'webdriver', webdriverDescriptor)
  } else {
    delete (Navigator.prototype as unknown as { webdriver?: boolean }).webdriver
  }
  vi.restoreAllMocks()
})

describe('ConsentBanner focus restoration', () => {
  it('moves focus to #main-content without scrolling on first-visit keyboard Decline', () => {
    const main = createLandmark('main', 'main-content')
    const focusSpy = vi.spyOn(main, 'focus')

    render(<ConsentBanner />)

    const decline = button('Decline')
    expect(decline).toBeDefined()
    decline?.focus()
    expect(document.activeElement).toBe(decline)

    act(() => {
      decline?.click()
    })

    expect(host.querySelector('.consent')).toBeNull()
    expect(document.activeElement).toBe(main)
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('moves focus to #main-content without scrolling on first-visit keyboard Accept', () => {
    const main = createLandmark('main', 'main-content')
    const focusSpy = vi.spyOn(main, 'focus')

    render(<ConsentBanner />)

    const accept = button('Accept')
    expect(accept).toBeDefined()
    accept?.focus()
    expect(document.activeElement).toBe(accept)

    act(() => {
      accept?.click()
    })

    expect(host.querySelector('.consent')).toBeNull()
    expect(document.activeElement).toBe(main)
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('falls back to #viewer-top without scrolling when #main-content is absent', () => {
    const top = createLandmark('div', 'viewer-top')
    const focusSpy = vi.spyOn(top, 'focus')

    render(<ConsentBanner />)

    const decline = button('Decline')
    decline?.focus()

    act(() => {
      decline?.click()
    })

    expect(host.querySelector('.consent')).toBeNull()
    expect(document.activeElement).toBe(top)
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('returns focus to the footer trigger when reopened via CONSENT_OPEN_EVENT', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, 'declined')
    createLandmark('main', 'main-content')
    const trigger = document.createElement('a')
    trigger.href = '#cookies'
    trigger.textContent = 'Cookies'
    document.body.appendChild(trigger)

    try {
      render(<ConsentBanner />)
      expect(host.querySelector('.consent')).toBeNull()

      trigger.focus()
      act(() => {
        document.dispatchEvent(new Event(CONSENT_OPEN_EVENT, { cancelable: true }))
      })

      expect(host.querySelector('.consent')).not.toBeNull()
      const decline = button('Decline')
      decline?.focus()

      act(() => {
        decline?.click()
      })

      expect(host.querySelector('.consent')).toBeNull()
      expect(document.activeElement).toBe(trigger)
    } finally {
      trigger.remove()
    }
  })

  it('moves focus into the card when CONSENT_OPEN_EVENT fires while already open', () => {
    createLandmark('main', 'main-content')
    const trigger = document.createElement('a')
    trigger.href = '#cookies'
    trigger.textContent = 'Cookies'
    document.body.appendChild(trigger)

    try {
      render(<ConsentBanner />)
      expect(host.querySelector('.consent')).not.toBeNull()

      trigger.focus()
      const event = new Event(CONSENT_OPEN_EVENT, { cancelable: true })
      act(() => {
        document.dispatchEvent(event)
      })

      expect(event.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(host.querySelector('.consent__card'))

      act(() => {
        button('Decline')?.click()
      })

      expect(host.querySelector('.consent')).toBeNull()
      expect(document.activeElement).toBe(trigger)
    } finally {
      trigger.remove()
    }
  })

  it('falls back to #main-content when a reopened trigger is detached before dismissal', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, 'declined')
    const main = createLandmark('main', 'main-content')
    const focusSpy = vi.spyOn(main, 'focus')
    const trigger = document.createElement('a')
    trigger.href = '#cookies'
    trigger.textContent = 'Cookies'
    document.body.appendChild(trigger)

    render(<ConsentBanner />)

    trigger.focus()
    act(() => {
      document.dispatchEvent(new Event(CONSENT_OPEN_EVENT, { cancelable: true }))
    })
    trigger.remove()

    const decline = button('Decline')
    decline?.focus()
    act(() => {
      decline?.click()
    })

    expect(host.querySelector('.consent')).toBeNull()
    expect(document.activeElement).toBe(main)
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('leaves focus untouched when activeElement is outside the banner card', () => {
    createLandmark('main', 'main-content')
    const outside = document.createElement('button')
    outside.type = 'button'
    outside.textContent = 'Outside'
    document.body.appendChild(outside)

    try {
      render(<ConsentBanner />)
      outside.focus()
      expect(document.activeElement).toBe(outside)

      act(() => {
        button('Decline')?.click()
      })

      expect(host.querySelector('.consent')).toBeNull()
      expect(document.activeElement).toBe(outside)
    } finally {
      outside.remove()
    }
  })

  it('restores focus to #main-content on storage dismissal only when focus is inside the card', () => {
    const main = createLandmark('main', 'main-content')
    const focusSpy = vi.spyOn(main, 'focus')

    render(<ConsentBanner />)
    const decline = button('Decline')
    decline?.focus()

    localStorage.setItem(CONSENT_STORAGE_KEY, 'declined')
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: CONSENT_STORAGE_KEY,
          newValue: 'declined',
          storageArea: window.localStorage,
        }),
      )
    })

    expect(host.querySelector('.consent')).toBeNull()
    expect(document.activeElement).toBe(main)
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('does not steal focus on storage dismissal when focus is outside the card', () => {
    createLandmark('main', 'main-content')
    const outside = document.createElement('button')
    outside.type = 'button'
    document.body.appendChild(outside)

    try {
      render(<ConsentBanner />)
      outside.focus()

      localStorage.setItem(CONSENT_STORAGE_KEY, 'declined')
      act(() => {
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: CONSENT_STORAGE_KEY,
            newValue: 'declined',
            storageArea: window.localStorage,
          }),
        )
      })

      expect(host.querySelector('.consent')).toBeNull()
      expect(document.activeElement).toBe(outside)
    } finally {
      outside.remove()
    }
  })

  it('restores focus to #main-content on persisted pageshow dismissal when focus is inside the card', () => {
    const main = createLandmark('main', 'main-content')
    const focusSpy = vi.spyOn(main, 'focus')

    render(<ConsentBanner />)
    const decline = button('Decline')
    decline?.focus()

    localStorage.setItem(CONSENT_STORAGE_KEY, 'declined')
    act(() => {
      const event = new Event('pageshow')
      Object.defineProperty(event, 'persisted', { value: true })
      window.dispatchEvent(event)
    })

    expect(host.querySelector('.consent')).toBeNull()
    expect(document.activeElement).toBe(main)
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true })
  })

  it('uses localized landmark aria-label on English and Russian routes', () => {
    registerRussian(RU_PACK)
    try {
      window.history.replaceState({}, '', '/products/rxps/wine')
      render(<ConsentBanner />)
      expect(host.querySelector('section.consent')?.getAttribute('aria-label')).toBe(
        'Cookie choice',
      )

      act(() => root.unmount())
      root = createRoot(host)
      window.history.replaceState({}, '', '/ru/products/rxps/wine')
      render(<ConsentBanner />)
      expect(host.querySelector('section.consent')?.getAttribute('aria-label')).toBe(
        'Выбор файлов cookie',
      )
    } finally {
      window.history.replaceState({}, '', '/')
    }
  })

  it('does not scroll when focus enters .action-bar seated below the cookie card', () => {
    const scrollSpy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const actionBar = document.createElement('aside')
    actionBar.className = 'action-bar'
    const askLink = document.createElement('a')
    askLink.href = '/contact?garment=rxps&colour=wine'
    askLink.textContent = 'Ask about this garment'
    actionBar.appendChild(askLink)
    document.body.appendChild(actionBar)

    const inFlowButton = document.createElement('button')
    inFlowButton.type = 'button'
    inFlowButton.textContent = 'Spec control'
    document.body.appendChild(inFlowButton)

    try {
      render(<ConsentBanner />)
      const card = host.querySelector('.consent__card') as HTMLElement
      vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({
        top: 627,
        bottom: 771,
        left: 8,
        right: 382,
        width: 374,
        height: 144,
        x: 8,
        y: 627,
        toJSON: () => ({}),
      })
      vi.spyOn(askLink, 'getBoundingClientRect').mockReturnValue({
        top: 787,
        bottom: 835,
        left: 16,
        right: 190,
        width: 174,
        height: 48,
        x: 16,
        y: 787,
        toJSON: () => ({}),
      })
      vi.spyOn(inFlowButton, 'getBoundingClientRect').mockReturnValue({
        top: 680,
        bottom: 724,
        left: 16,
        right: 160,
        width: 144,
        height: 44,
        x: 16,
        y: 680,
        toJSON: () => ({}),
      })

      act(() => {
        askLink.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
      })
      expect(scrollSpy).not.toHaveBeenCalled()

      act(() => {
        inFlowButton.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
      })
      expect(scrollSpy).toHaveBeenCalledWith({ top: 113, behavior: 'instant' })
    } finally {
      actionBar.remove()
      inFlowButton.remove()
    }
  })
})
