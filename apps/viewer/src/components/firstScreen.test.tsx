import type { ViewerApiSuccess } from '@run-apparel/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { firstScreenMarkup } from '../../worker/firstScreen'
import { registerRussian } from '../lib/locale'
import { RU_PACK } from '../lib/ru'
import { ColourwayTabs } from './ColourwayTabs'
import { MobileActionBar, StageContact } from './Contact'
import { Header } from './Header'
import { ProductIdentityFields } from './ProductIdentity'
import { ProductNameLine } from './ProductNameLine'

/**
 * The garment page's first screen is drawn by the Worker (worker/firstScreen.ts) and replaced by
 * the app's page when its code has run. A copy can drift from what it copies: a link that opens
 * another garment, a button in the wrong language, a name split differently. This renders the
 * app's own components for the same garment and requires the copy to say and link the same.
 * (Where they sit is e2e/firstScreen.spec.ts's job, in real browsers.)
 */

const POSTER = 'https://media.wear-run.com/kaizen-orange-poster.webp'

function payload(over: { glbUrl?: string | null; poster?: string | null } = {}): ViewerApiSuccess {
  const glbUrl = over.glbUrl === undefined ? 'https://media.wear-run.com/kaizen.glb' : over.glbUrl
  const colourways = [
    { slug: 'orange', displayName: 'Ember / Orange', hexSwatch: '#E0592A' },
    { slug: 'navy', displayName: 'Deep Navy', hexSwatch: '#1B2A4A' },
  ].map((each) => ({
    ...each,
    glbUrl: null,
    poster: over.poster === null ? null : { url: POSTER, width: 1076, height: 1400 },
  }))
  return {
    product: {
      slug: 'kaizen',
      productCode: 'R-KZN',
      productName: 'Kaizen <Match> Ball & Co',
      category: 'Sports Accessories',
      // As the live data says it: without it the page did not know it draws a ball (25 Dec 2026).
      garmentType: 'Match Soccer Ball',
      shortDescription: 'A hand-stitched match ball. Sized for training.',
      shortDescriptionRu: 'Сшитый вручную мяч.',
      variantMode: 'single-glb-variants',
      glbUrl,
      posterFallback: null,
    },
    selectedColourway: colourways[0],
    colourways,
    siteSettings: {
      temporaryWordmark: 'RUN APPAREL',
      whatsappNumber: '923001234567',
      email: 'inquiry@example.com',
    },
  } as unknown as ViewerApiSuccess
}

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

/** Every link's address and words, in order. */
function links(root: ParentNode | null | undefined): string[] {
  return [...(root?.querySelectorAll('a') ?? [])].map(
    (a) => `${a.getAttribute('href')} ${a.textContent}`,
  )
}

function appMarkup(data: ViewerApiSuccess) {
  const selected = data.selectedColourway
  const enquiry = {
    productName: data.product.productName,
    productCode: data.product.productCode,
    colourName: selected.displayName,
  }
  const garment = {
    productSlug: data.product.slug,
    colourSlug: selected.slug,
    noun: 'product' as const,
  }
  return parse(
    renderToStaticMarkup(
      <>
        <Header wordmark={data.siteSettings.temporaryWordmark} garment={garment} />
        <ProductNameLine product={data.product} />
        <section className="product-info product-info--aside">
          <ProductIdentityFields product={data.product} selected={selected} selectedIndex={0} />
        </section>
        <ColourwayTabs
          colourways={data.colourways}
          selected={selected}
          onSelect={() => {}}
          onPreview={() => {}}
        />
        <StageContact settings={data.siteSettings} enquiry={enquiry} garment={garment} />
        <MobileActionBar settings={data.siteSettings} enquiry={enquiry} garment={garment} />
      </>,
    ),
  )
}

function compare(lang: 'en' | 'ru') {
  const data = payload()
  const copy = parse(firstScreenMarkup(data, lang))
  const app = appMarkup(data)
  const html = (doc: Document, selector: string) => doc.querySelector(selector)?.outerHTML
  // The phone's bar, not its hidden copy, which holds the bar's room and must wrap as the bar does.
  const BAR = '.action-bar:not([aria-hidden])'
  expect(copy.querySelector('.first-screen__bar-room')?.innerHTML).toBe(
    copy.querySelector(BAR)?.innerHTML,
  )
  expect(html(copy, '.stage-block__title')).toBe(html(app, '.stage-block__title'))
  expect(html(copy, '.product-info--aside .product-info__labels')).toBe(
    html(app, '.product-info--aside .product-info__labels'),
  )
  expect(copy.querySelector('.product-info--aside h1')?.innerHTML).toBe(
    app.querySelector('.product-info--aside h1')?.innerHTML,
  )
  for (const selector of [
    '.product-info__statement',
    '.product-info__colour-note',
    '.colourways__name',
  ]) {
    expect(copy.querySelector(selector)?.textContent, selector).toBe(
      app.querySelector(selector)?.textContent,
    )
  }
  expect(
    [...copy.querySelectorAll('.colourway-tab__label')].map((label) => label.innerHTML),
  ).toEqual([...app.querySelectorAll('.colourway-tab__label')].map((label) => label.innerHTML))
  expect(links(copy.querySelector(BAR))).toEqual(links(app.querySelector('.action-bar')))
  expect(links(copy.querySelector('.stage__contact'))).toEqual(
    links(app.querySelector('.stage__contact')),
  )
  expect(links(copy.querySelector('.notch'))).toEqual(links(app.querySelector('.notch')))
  expect(copy.querySelector(BAR)?.getAttribute('aria-label')).toBe(
    app.querySelector('.action-bar')?.getAttribute('aria-label'),
  )
}

describe("the first screen drawn by the Worker says and links what the app's page does", () => {
  afterEach(() => {
    registerRussian(null)
    window.history.replaceState({}, '', '/')
    vi.unstubAllGlobals()
  })

  it('in English', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }))
    window.history.replaceState({}, '', '/products/kaizen/orange')
    compare('en')
  })

  it('in Russian', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }))
    registerRussian(RU_PACK)
    window.history.replaceState({}, '', '/ru/products/kaizen/orange')
    compare('ru')
  })

  it('a Russian page with no Russian description yet says its English one is English, as the app does', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }))
    registerRussian(RU_PACK)
    window.history.replaceState({}, '', '/ru/products/kaizen/orange')
    const statements = (data: ViewerApiSuccess) =>
      [...parse(firstScreenMarkup(data, 'ru')).querySelectorAll('.product-info__statement')].map(
        (p) => p.getAttribute('lang'),
      )
    expect(statements(payload())).toEqual([null, null])
    const english = payload()
    english.product.shortDescriptionRu = ''
    expect(statements(english)).toEqual(['en', 'en'])
    const app = parse(
      renderToStaticMarkup(
        <ProductIdentityFields
          product={english.product}
          selected={english.selectedColourway}
          selectedIndex={0}
        />,
      ),
    )
    expect(app.querySelector('.product-info__statement')?.getAttribute('lang')).toBe('en')
  })

  it('draws the poster the head preloads, escaped, and nothing where the stage would not', () => {
    const copy = parse(firstScreenMarkup(payload(), 'en'))
    const img = copy.querySelector('img.stage__placeholder')
    expect(img?.getAttribute('src')).toBe(`${POSTER}?seam=1`)
    expect(img?.getAttribute('crossorigin')).toBe('anonymous')
    expect(copy.querySelector('h1')?.textContent).toBe('kaizen <Match> Ball & Co')
    expect(copy.querySelectorAll('script')).toHaveLength(0)
    expect(firstScreenMarkup(payload({ glbUrl: null }), 'en')).toBe('')
    expect(firstScreenMarkup(payload({ poster: null }), 'en')).toBe('')
  })
})
