import { ALLOWED_PLACES, DEFAULT_SITE_SETTINGS, type ViewerSiteSettings } from '@run-apparel/shared'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chrome, registerRussian } from '../lib/locale'
import { RU_PACK } from '../lib/ru'
import { ContactSection, MobileActionBar, StageContact } from './Contact'
import { Footer } from './Footer'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  registerRussian(null)
  window.history.pushState({}, '', '/products/n001/wine')
})

const SETTINGS: ViewerSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  email: 'sales@example.com',
  whatsappNumber: '+44 1234 567890',
}

const GARMENT = {
  productName: 'Training Top',
  productSlug: 'n001',
  colourName: 'Wine',
  colourSlug: 'wine',
}

const ENQUIRY = {
  productName: 'Training Top',
  productCode: 'N001',
  colourName: 'Wine',
  pageUrl: 'https://wear-run.com/products/n001/wine',
}

function assertViewerExternalLinks(label: string) {
  const anchors = [...host.querySelectorAll<HTMLAnchorElement>('a[href]')].filter((a) => {
    const href = a.getAttribute('href') ?? ''
    return (
      /^https?:\/\/wa\.me(?:[/?#]|$)/i.test(href) ||
      /^https?:\/\/wear-run\.com\/meeting\/?(?:[?#]|$)/i.test(href)
    )
  })
  expect(anchors.length, `${label} rendered no external contact anchor`).toBeGreaterThan(0)
  const expectedHint = chrome().footer.newTab
  for (const anchor of anchors) {
    expect(anchor.getAttribute('target'), `${label} missing target="_blank"`).toBe('_blank')
    expect(anchor.getAttribute('rel'), `${label} missing rel noopener`).toContain('noopener')
    const place =
      anchor.getAttribute('data-contact-place') ??
      anchor.closest('[data-contact-place]')?.getAttribute('data-contact-place')
    expect(place, `${label} missing data-contact-place`).toBeTruthy()
    expect(ALLOWED_PLACES.has(place ?? ''), `${label} place "${place}" not in ALLOWED_PLACES`).toBe(
      true,
    )
    const srHint = anchor.querySelector('.visually-hidden')?.textContent?.trim()
    expect(srHint, `${label} missing localized .visually-hidden new-tab hint`).toBe(expectedHint)
  }
}

describe('viewer external contact link regression guard', () => {
  for (const locale of ['en', 'ru'] as const) {
    it(`enforces new-tab, rel, allow-listed place, and SR hint across Footer and Contact (${locale})`, () => {
      if (locale === 'ru') {
        registerRussian(RU_PACK)
        window.history.pushState({}, '', '/ru/products/n001/wine')
      } else {
        window.history.pushState({}, '', '/products/n001/wine')
      }

      act(() => root.render(<Footer settings={SETTINGS} />))
      assertViewerExternalLinks(`Footer (${locale})`)

      act(() =>
        root.render(<StageContact settings={SETTINGS} garment={GARMENT} enquiry={ENQUIRY} />),
      )
      assertViewerExternalLinks(`StageContact (${locale})`)

      act(() =>
        root.render(<MobileActionBar settings={SETTINGS} garment={GARMENT} enquiry={ENQUIRY} />),
      )
      assertViewerExternalLinks(`MobileActionBar (${locale})`)

      act(() =>
        root.render(<ContactSection settings={SETTINGS} garment={GARMENT} enquiry={ENQUIRY} />),
      )
      assertViewerExternalLinks(`ContactSection (${locale})`)
    })
  }
})
