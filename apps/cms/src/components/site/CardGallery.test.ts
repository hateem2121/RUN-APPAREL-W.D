import { type ComponentProps, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CARD_SIZES } from '../../lib/cardImage'
import { REST_FRAMES } from '../../lib/cardGallery'
import type { CardColour } from '../../lib/projectPublic'
import {
  CardGallery,
  dyePointFromRects,
  followStrip,
  runCardDye,
  watchStripRest,
} from './CardGallery'

// The page's language comes from its address (`useLocale`); a test sets it here.
const page = vi.hoisted(() => ({ path: '/products' }))
vi.mock('next/navigation', () => ({ usePathname: () => page.path }))
beforeEach(() => {
  page.path = '/products'
})

const colour = (url: string): CardColour => ({
  slug: 'wine',
  name: 'Wine',
  swatch: '#825353',
  image: { url, alt: 'Studio render: X-MILO PRO BIB in Wine', kind: 'render' },
})

const firstImg = (url: string, index = 0) => {
  const props: ComponentProps<typeof CardGallery> = {
    productSlug: 'r-xmp',
    productName: 'X-MILO PRO BIB',
    garmentPages: '/products',
    colours: [colour(url)],
    index,
    children: 'X-MILO PRO BIB',
  }
  const html = renderToStaticMarkup(createElement(CardGallery, props))
  return html.match(/<img [^>]*>/)?.[0] ?? ''
}

describe('CardGallery: the card draws a card-sized picture (owner, 2026-09-29)', () => {
  // The production URL shape: `onSiteMedia` rewrites every public picture to media.wear-run.com.
  // The browser suite cannot show this — its fixture serves pictures from localhost by design
  // (e2e/serve.mjs) — so the production shape is proven here.
  it('asks Cloudflare for the card size of a media.wear-run.com render, with every width', () => {
    const img = firstImg('https://media.wear-run.com/r-xmp-wine-render.webp')
    expect(img).toContain(
      'src="/cdn-cgi/image/fit=scale-down,width=720,height=900,quality=90,format=auto,onerror=redirect/https://media.wear-run.com/r-xmp-wine-render.webp"',
    )
    expect(img).toMatch(
      /srcSet="[^"]*width=400[^"]* 400w, [^"]*width=720[^"]* 720w, [^"]*width=1080[^"]* 1080w"/,
    )
    // The gallery's own hint (`lib/cardImage.ts`), whose widths `e2e/productsGrid.spec.ts` measures
    // against real cards; here, only that the card carries it (it was a copied literal until polish D1).
    expect(img).toContain(`sizes="${CARD_SIZES}"`)
  })

  it('keeps the first card eager and high priority, and the size it reserves', () => {
    const img = firstImg('https://media.wear-run.com/r-xmp-wine-render.webp')
    expect(img).toContain('loading="eager"')
    expect(img).toMatch(/fetchPriority="high"/i)
    expect(img).toContain('width="1200"')
    expect(img).toContain('height="1500"')
  })

  it('defers card 0 lazily with no fetchPriority when belowHero is set, while still omitting data-far', () => {
    const props: ComponentProps<typeof CardGallery> = {
      productSlug: 'r-xmp',
      productName: 'X-MILO PRO BIB',
      garmentPages: '/products',
      colours: [colour('https://media.wear-run.com/r-xmp-wine-render.webp')],
      index: 0,
      belowHero: true,
      children: 'X-MILO PRO BIB',
    }
    const html = renderToStaticMarkup(createElement(CardGallery, props))
    const figure = html.match(/<figure [^>]*>/)?.[0] ?? ''
    const img = html.match(/<img [^>]*>/)?.[0] ?? ''
    expect(img).toContain('loading="lazy"')
    expect(img).not.toMatch(/fetchpriority=/i)
    expect(figure).not.toContain('data-far')
  })

  // NEGATIVE CONTROL: a picture outside the resizing zone keeps its one file and no srcset.
  it('draws any other address as it is, with no srcset', () => {
    const img = firstImg('/api/media/file/r-xmp-wine-render.webp')
    expect(img).toContain('src="/api/media/file/r-xmp-wine-render.webp"')
    expect(img).not.toMatch(/srcset|sizes=/i)
  })
})

describe('CardGallery: the dots are the colours, and arrows step through them (VA-30)', () => {
  const render = (colours: CardColour[]) => {
    const props: ComponentProps<typeof CardGallery> = {
      productSlug: 'r-xmp',
      productName: 'X-MILO PRO BIB',
      garmentPages: '/products',
      colours,
      index: 3,
      children: 'X-MILO PRO BIB',
    }
    return renderToStaticMarkup(createElement(CardGallery, props))
  }
  const wine = colour('https://media.example/wine.webp')
  const blush: CardColour = { ...wine, slug: 'blush', name: 'Blush', swatch: null }

  it('paints each dot with its swatch, and leaves a colour without one an empty ring', () => {
    const dots = render([wine, blush]).match(/<button[^>]*class="card-gallery__dot"[^>]*>/g) ?? []
    expect(dots).toHaveLength(2)
    expect(dots[0]).toContain('style="--swatch:#825353"')
    expect(dots[1]).not.toContain('style=')
  })

  it('draws a previous and a next button, named for the garment, only when there is a colour to move to', () => {
    const html = render([wine, blush])
    expect(html).toContain('aria-label="Previous colour of X-MILO PRO BIB"')
    expect(html).toContain('aria-label="Next colour of X-MILO PRO BIB"')
    expect(render([wine])).not.toContain('card-gallery__arrow')
  })
})

describe('CardGallery: a card far down the page starts marked far (site.css, `[data-far]`)', () => {
  const figureOf = (index: number, colours: number) => {
    const props: ComponentProps<typeof CardGallery> = {
      productSlug: 'r-xmp',
      productName: 'X-MILO PRO BIB',
      garmentPages: '/products',
      colours: Array.from({ length: colours }, (_, n) => ({
        ...colour('https://media.wear-run.com/r-xmp-wine-render.webp'),
        slug: `c${n}`,
      })),
      index,
      children: 'X-MILO PRO BIB',
    }
    return (
      renderToStaticMarkup(createElement(CardGallery, props)).match(/<figure [^>]*>/)?.[0] ?? ''
    )
  }

  it('marks the fifth card on and leaves the first four whole, in the server’s markup', () => {
    expect(figureOf(3, 5)).not.toContain('data-far')
    expect(figureOf(4, 5)).toContain('data-far=""')
    expect(figureOf(40, 2)).toContain('data-far=""')
  })

  // Since 2026-11-30 the whole card waits, not only its other colours, so a card of one colour far
  // down the page waits too; until then it was never marked, having no other colour to hold back.
  it('marks a far card of one colour too, and still leaves a near one whole', () => {
    expect(figureOf(40, 1)).toContain('data-far=""')
    expect(figureOf(0, 1)).not.toContain('data-far')
  })
})

// 29 Nov 2026 mutation audit: these tests read what a visitor (and a screen reader) gets from a
// card shaped like the real catalogue: a studio render first, a poster second, a bare 3D reference
// third. fallow's mutation run found the card's names, links, labels and Russian words unasserted.
describe('CardGallery: what a visitor and a screen reader get from a card (29 Nov 2026 mutation audit)', () => {
  const render = (colours: CardColour[], ru = false, productName = 'X-MILO PRO BIB') => {
    page.path = ru ? '/ru/products' : '/products'
    const props: ComponentProps<typeof CardGallery> = {
      productSlug: 'r-xmp',
      productName,
      garmentPages: ru ? '/ru/products' : '/products',
      colours,
      index: 0,
      children: createElement('span', { className: 'card-name' }, productName),
    }
    return renderToStaticMarkup(createElement(CardGallery, props))
  }
  const wine: CardColour = {
    slug: 'wine',
    name: 'Wine',
    swatch: '#825353',
    image: {
      url: 'https://media.wear-run.com/r-xmp-wine-render.webp',
      alt: 'Studio render: X-MILO PRO BIB in Wine',
      kind: 'render',
    },
  }
  const olive: CardColour = {
    slug: 'olive',
    name: 'Olive',
    swatch: '#5b6144',
    image: {
      url: 'https://media.wear-run.com/r-xmp-olive-poster.webp',
      alt: 'X-MILO PRO BIB in Olive',
      kind: 'poster',
    },
  }
  const black: CardColour = { slug: 'black', name: 'Black', swatch: null, image: null }
  const slidesOf = (html: string) =>
    html
      .split('<a class="card-gallery__slide"')
      .slice(1)
      .map((chunk) => chunk.split('</a>')[0] ?? '')

  // A visitor who taps a picture must land on THAT colour's page, in the CMS's row order
  // (row order decides the default colour), even before scripts run.
  it('draws one link per colour, to that colour, in the catalogue order', () => {
    const slides = slidesOf(render([wine, olive, black]))
    expect(slides).toHaveLength(3)
    expect(slides[0]).toContain('href="/products/r-xmp/wine"')
    expect(slides[1]).toContain('href="/products/r-xmp/olive"')
    expect(slides[2]).toContain('href="/products/r-xmp/black"')
  })

  // The card's name link is where a keyboard or screen-reader visitor goes; without a colour in
  // its address it opens the garment's list page, not the garment.
  it('points the name link at the first colour, and draws the card name inside it', () => {
    const html = render([wine, olive, black])
    expect(html).toContain(
      '<a class="product-card__link" href="/products/r-xmp/wine"><span class="card-name">X-MILO PRO BIB</span></a>',
    )
  })

  it('draws a contextual garment inquiry link outside product-card__link in both languages', () => {
    const enHtml = render([wine, olive, black])
    expect(enHtml).toContain(
      '<a class="product-card__ask" href="/contact?garment=r-xmp&amp;colour=wine#inquiry"><span>Ask about this garment</span><span aria-hidden="true">→</span></a>',
    )
    expect(enHtml.indexOf('</a>')).toBeLessThan(enHtml.indexOf('class="product-card__ask"'))
    const ruHtml = render([wine, olive, black], true)
    expect(ruHtml).toContain(
      '<a class="product-card__ask" href="/ru/contact?garment=r-xmp&amp;colour=wine#inquiry"><span>Запросить это изделие</span><span aria-hidden="true">→</span></a>',
    )
  })

  // Only the showing picture is a Tab stop: otherwise /products took five stops a card.
  it('puts only the first colour in the tab order', () => {
    const slides = slidesOf(render([wine, olive, black]))
    expect(slides[0]).toContain('tabindex="0"')
    expect(slides[1]).toContain('tabindex="-1"')
    expect(slides[2]).toContain('tabindex="-1"')
  })

  // The slide's kind keeps a render from being dyed against a poster (two framings), and its
  // colour shows behind the picture while it loads. A bare 3D reference has no colour to show.
  it('tells render, poster and 3D reference apart, and gives a colour with a swatch its dye', () => {
    const slides = slidesOf(render([wine, olive, black]))
    expect(slides[0]).toContain('data-kind="render"')
    expect(slides[1]).toContain('data-kind="poster"')
    expect(slides[2]).toContain('data-kind="none"')
    expect(slides[0]).toContain('style="--dye:#825353"')
    expect(slides[1]).toContain('style="--dye:#5b6144"')
    expect(slides[2]).not.toContain('style=')
  })

  // Only the first picture loads at once (the other colours would cost every render on screen);
  // a screen reader still meets the other colours by name, plus the viewer caption.
  it('loads only the first picture and names the others, in English', () => {
    const slides = slidesOf(render([wine, olive, black]))
    expect(slides[0]).toContain('alt="Studio render: X-MILO PRO BIB in Wine"')
    expect(slides[1]).not.toContain('<img')
    expect(slides[1]).toContain('<span class="visually-hidden">X-MILO PRO BIB in Olive</span>')
    expect(slides[2]).not.toContain('<img')
    expect(slides[2]).toContain('<span class="visually-hidden">X-MILO PRO BIB in Black</span>')
    for (const slide of slides) {
      expect(slide).toContain('Opens the 3D viewer')
      expect(slide).not.toContain('Открывает')
    }
  })

  // A Russian page must read in Russian: the names a screen reader hears while a picture waits,
  // the viewer caption and the picture's description (109 Russian cards read English before).
  it('says the same in Russian on a Russian page', () => {
    const slides = slidesOf(render([wine, olive, black], true))
    expect(slides[0]).toContain('alt="X-MILO PRO BIB, расцветка Wine: студийный рендер"')
    expect(slides[0]).not.toContain('Studio render')
    expect(slides[1]).toContain(
      '<span class="visually-hidden">X-MILO PRO BIB, расцветка Olive</span>',
    )
    for (const slide of slides) {
      expect(slide).toContain('Открывает 3D-просмотр')
      expect(slide).not.toContain('Opens the 3D viewer')
    }
    expect(slides[0]).toContain('href="/ru/products/r-xmp/wine"')
  })

  // A Russian poster's description is the garment and colour, not the CMS's English words.
  it('describes a poster in Russian as the garment and its colour', () => {
    const html = render([olive, wine], true)
    expect(html).toContain('alt="X-MILO PRO BIB, расцветка Olive"')
    expect(html).not.toContain('alt="X-MILO PRO BIB in Olive"')
  })

  // A colour with no picture shows the designed placeholder, in the page's language.
  it('draws the placeholder for a colour with no picture, in English and in Russian', () => {
    const en = render([black])
    expect(en).toContain('<span class="product-card__placeholder">[ 3D reference ]</span>')
    expect(en).not.toContain('<img')
    expect(render([black], true)).toContain(
      '<span class="product-card__placeholder">[ 3D-модель ]</span>',
    )
  })

  // The dots: which colour shows, what a screen reader hears for each, and the one Tab stop.
  it('names the dots group and each dot, marks the showing colour and leaves one tab stop', () => {
    const html = render([wine, olive, black])
    expect(html).toContain('role="group" aria-label="X-MILO PRO BIB colours"')
    expect(html).toContain('<span class="card-gallery__colour" aria-live="polite">Wine</span>')
    const dots = html.match(/<button[^>]*class="card-gallery__dot"[^>]*>/g) ?? []
    expect(dots).toHaveLength(3)
    expect(dots[0]).toContain('aria-label="Show Wine"')
    expect(dots[1]).toContain('aria-label="Show Olive"')
    expect(dots[2]).toContain('aria-label="Show Black"')
    expect(dots[0]).toContain('aria-pressed="true"')
    expect(dots[1]).toContain('aria-pressed="false"')
    expect(dots[2]).toContain('aria-pressed="false"')
    expect(dots[0]).toContain('tabindex="0"')
    expect(dots[1]).toContain('tabindex="-1"')
    expect(dots[2]).toContain('tabindex="-1"')
  })

  it('reads the dots and the arrows in Russian on a Russian page', () => {
    const html = render([wine, olive], true)
    expect(html).toContain('aria-label="Расцветки X-MILO PRO BIB"')
    expect(html).toContain('aria-label="Показать расцветку Wine"')
    expect(html).toContain('aria-label="Показать расцветку Olive"')
    expect(html).toContain('aria-label="Предыдущая расцветка: X-MILO PRO BIB"')
    expect(html).toContain('aria-label="Следующая расцветка: X-MILO PRO BIB"')
    expect(html).not.toContain('Show Wine')
    expect(html).not.toContain('Previous colour')
    expect(html).not.toContain('X-MILO PRO BIB colours')
  })

  // The arrows are for a mouse; the keyboard has the dots, so a card costs three Tab stops, not nine.
  it('keeps both arrows out of the tab order', () => {
    const arrows = render([wine, olive]).match(/<button[^>]*card-gallery__arrow[^>]*>/g) ?? []
    expect(arrows).toHaveLength(2)
    for (const arrow of arrows) expect(arrow).toContain('tabindex="-1"')
  })

  // One colour has nothing to swap to: no arrows, dots or dye canvas to confuse a visitor.
  // (A garment with no colour never gets a card at all: `toProductCard` returns null for it, so
  // no test here renders one.)
  it('draws no controls for a card with one colour', () => {
    const html = render([wine])
    expect(html).not.toContain('card-gallery__arrow')
    expect(html).not.toContain('card-gallery__dots')
    expect(html).not.toContain('dye-layer')
  })

  it('draws the silent dye canvas, hidden from a screen reader, when there is a colour to change to', () => {
    expect(render([wine, olive])).toContain('<canvas class="dye-layer" aria-hidden="true">')
  })
})

describe('CardGallery: batched DOM reads before writes (no forced synchronous reflows)', () => {
  it('computes the dye origin centered under both unscaled and .product-card:active scaled cards', () => {
    // Unscaled strip (width 300, stripRect.width 300): drawn box inset by (30, 10).
    const unscaled = dyePointFromRects(
      { left: 150, top: 410, width: 20, height: 20 },
      { left: 10, top: 20, width: 300 },
      { x: 30, y: 10 },
      300,
    )
    expect(unscaled).toEqual({ x: 120, y: 390 })

    // Scaled by 0.97 during `.product-card:active`: a dot at the horizontal centre of the strip
    // still maps to the exact horizontal centre of `drawn` (width 240, x 30 -> centre 120).
    const scale = 0.97
    const stripLeft = 14.5
    const stripWidth = 300 * scale
    const scaled = dyePointFromRects(
      {
        left: stripLeft + stripWidth / 2 - 10 * scale,
        top: 20 + 400 * scale,
        width: 20 * scale,
        height: 20 * scale,
      },
      { left: stripLeft, top: 20, width: stripWidth },
      { x: 30, y: 10 },
      300,
    )
    expect(scaled.x).toBeCloseTo(120, 6)
    expect(scaled.y).toBeCloseTo(400, 6)
  })

  it('runCardDye performs zero layout reads after mutating layer.style and passes pre-measured box to playDye', () => {
    const ops: string[] = []
    let wroteStyle = false
    const recordRead = (name: string) => {
      ops.push(`read:${name}`)
      if (wroteStyle) throw new Error(`post-write layout read: ${name}`)
    }

    const oldImg = {
      complete: true,
      naturalWidth: 1200,
      naturalHeight: 1500,
      get offsetWidth() {
        recordRead('old.offsetWidth')
        return 300
      },
      get offsetHeight() {
        recordRead('old.offsetHeight')
        return 375
      },
    }
    const slides = [
      { dataset: { kind: 'render' }, querySelector: () => oldImg },
      { dataset: { kind: 'render' }, querySelector: () => null },
    ]
    const el = {
      get offsetLeft() {
        recordRead('el.offsetLeft')
        return 0
      },
      get offsetTop() {
        recordRead('el.offsetTop')
        return 0
      },
      getBoundingClientRect: () => {
        recordRead('el.getBoundingClientRect')
        return { left: 20, top: 40, width: 300, height: 375 }
      },
      querySelectorAll: () => slides,
    }
    const styleState = { left: '', top: '', width: '', height: '' }
    const layerStyleProxy = new Proxy(styleState, {
      set(target, prop, value) {
        wroteStyle = true
        ops.push(`write:layer.style.${String(prop)}`)
        target[prop as keyof typeof styleState] = value
        return true
      },
    })
    const layer = {
      width: 0,
      height: 0,
      style: layerStyleProxy,
      hasAttribute: () => false,
      getBoundingClientRect: () => {
        recordRead('layer.getBoundingClientRect')
        return { left: 20, top: 40, width: 300, height: 375 }
      },
      getContext: () => null,
      setAttribute: () => {},
      removeAttribute: () => {},
    }
    const from = {
      getBoundingClientRect: () => {
        recordRead('from.getBoundingClientRect')
        return { left: 160, top: 430, width: 20, height: 20 }
      },
    }
    const play = vi.fn((options) => ({
      finished: Promise.resolve(),
      firstFrame: Promise.resolve(),
      cancel: () => {},
      _options: options,
    }))
    const colours: CardColour[] = [
      colour('https://media.example/wine.webp'),
      {
        ...colour('https://media.example/olive.webp'),
        slug: 'olive',
        name: 'Olive',
        swatch: '#5b6144',
      },
    ]

    const run = runCardDye({
      el,
      layer,
      from,
      target: 1,
      width: 300,
      scrollLeft: 0,
      colours,
      readStyle: (node) => {
        recordRead(node === layer ? 'getComputedStyle(layer)' : 'getComputedStyle(old)')
        return {
          paddingTop: '0px',
          paddingRight: '0px',
          paddingBottom: '0px',
          paddingLeft: '0px',
          getPropertyValue: (token: string) =>
            ({ '--dye-min': '320ms', '--dye-max': '640ms', '--dye-short': '240ms' })[token] ?? '',
        }
      },
      after: () => Promise.resolve(),
      play,
    })

    expect(run).not.toBeNull()
    expect(play).toHaveBeenCalledTimes(1)
    const passed = play.mock.calls[0]?.[0]
    expect(passed?.box).toEqual({ width: 300, height: 375 })
    expect(passed?.point).toEqual({ x: 150, y: 400 })
    const firstWrite = ops.findIndex((op) => op.startsWith('write:'))
    const lastRead = ops.reduce((last, op, i) => (op.startsWith('read:') ? i : last), -1)
    expect(firstWrite).toBeGreaterThan(0)
    expect(lastRead).toBeLessThan(firstWrite)
  })

  it('followStrip reads scrollLeft and slideWidth once before holdSnap(false)', () => {
    const ops: string[] = []
    let snapRestored = false
    const scrollTo = vi.fn(() => ops.push('write:scrollTo'))
    const watchRest = vi.fn(() => ops.push('watchRest'))
    const el = {
      get scrollLeft() {
        ops.push('read:scrollLeft')
        if (snapRestored) throw new Error('post-write scrollLeft read after holdSnap(false)')
        return 308
      },
      scrollTo,
    }
    const readWidth = vi.fn(() => {
      ops.push('read:slideWidth')
      if (snapRestored) throw new Error('post-write slideWidth read after holdSnap(false)')
      return 300
    })
    const holdSnap = vi.fn((hold: boolean) => {
      ops.push(`write:holdSnap(${hold})`)
      if (!hold) snapRestored = true
    })

    const next = followStrip({
      el,
      coloursCount: 5,
      rested: true,
      restsReported: true,
      heading: 1,
      settling: false,
      readWidth,
      holdSnap,
      glide: () => 'smooth',
      watchRest,
    })

    expect(readWidth).toHaveBeenCalledTimes(1)
    expect(holdSnap).toHaveBeenCalledWith(false)
    expect(scrollTo).toHaveBeenCalledWith({ left: 300, behavior: 'smooth' })
    expect(watchRest).toHaveBeenCalledWith(1, 300, 308)
    expect(next).toEqual({ heading: 1, settling: true, show: 1 })
    expect(ops.indexOf('read:scrollLeft')).toBeLessThan(ops.indexOf('write:holdSnap(false)'))
    expect(ops.indexOf('read:slideWidth')).toBeLessThan(ops.indexOf('write:holdSnap(false)'))
  })

  it('watchStripRest settles using cached width without calling getComputedStyle on any frame', () => {
    const getComputedStyleSpy = vi.fn(() => {
      throw new Error('watchStripRest must not call getComputedStyle')
    })
    vi.stubGlobal('getComputedStyle', getComputedStyleSpy)
    try {
      const callbacks: (() => void)[] = []
      const onRest = vi.fn()
      const scrollLeft = 300
      const cancel = watchStripRest({
        strip: () => ({ scrollLeft }),
        target: 1,
        width: 300,
        from: 0,
        stillHeading: () => true,
        onRest,
        frame: (cb) => {
          callbacks.push(cb)
          return callbacks.length
        },
        cancelFrame: () => {},
      })

      // Frame 1 observes the move from 0 -> 300; REST_FRAMES subsequent still frames confirm rest.
      for (let i = 0; i < REST_FRAMES; i++) {
        callbacks.shift()?.()
      }
      expect(onRest).not.toHaveBeenCalled()
      callbacks.shift()?.()
      expect(onRest).toHaveBeenCalledTimes(1)
      expect(getComputedStyleSpy).not.toHaveBeenCalled()
      cancel()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
