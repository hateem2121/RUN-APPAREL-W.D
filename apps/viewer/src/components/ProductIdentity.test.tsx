import type { ViewerApiSuccess, ViewerColourway, ViewerProduct } from '@run-apparel/shared'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProductIdentity } from './ProductIdentity'
import { ProductPanel } from './ProductPanel'
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * ⚠️ WHY THIS FILE EXISTS. On 2026-08-21 the product's chips, <h1>, description and
 * colour note stopped having ONE home. They render in `.stage__aside` when the
 * stage band is two columns and in `.content` when it is not, chosen by
 * `useIdentityInAside()`.
 *
 * That creates one failure mode that did not exist before and that no other gate
 * can see: BOTH renderings at once. Two <h1> elements, two `id="product-heading"`,
 * and `aria-labelledby` resolving to whichever the browser found first. It is
 * invalid HTML that renders fine, so lint, typecheck and axe are all silent — axe
 * has no rule against a duplicated id, and the page looks merely repetitive.
 *
 * The other half is the inverse: NEITHER rendering, which loses the page's only
 * <h1> and its description. `App.tsx` passes `showIdentity={!twoColumn}` beside
 * `{twoColumn && <ProductIdentity/>}`, so the two are one boolean apart, and
 * inverting one of them produces exactly one of these two states.
 *
 * The fallback-description assertion is carried over from the behaviour this
 * component inherited: `shortDescription` was added on 2026-08-17, so every product
 * older than that renders the fallback, and `||` rather than `??` is deliberate —
 * the CMS field is a textarea and the likeliest way it goes missing is a human
 * clearing it to an empty string.
 */

const PRODUCT: ViewerProduct = {
  slug: 'n001',
  productCode: 'N001',
  productName: 'Velocity Performance Tee',
  category: 'athletic',
  shortDescription: 'A race-fit training tee built for long summer mileage.',
  fabricComposition: '88% Nylon / 12% Spandex',
  gsm: '160 - 220 GSM',
  garmentFit: 'Race fit',
  performanceFeatures: ['Moisture management', 'Four-way stretch'],
} as unknown as ViewerProduct

const SELECTED: ViewerColourway = {
  variantId: 'N001-WINE',
  displayName: 'Wine',
  slug: 'wine',
} as unknown as ViewerColourway

const DATA = { product: PRODUCT } as unknown as ViewerApiSuccess

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

// Polish X27 (2026-10-04): a browser's Translate must not rename the garment or its code.
describe('the garment name and code are never machine-translated', () => {
  it('marks the heading and the code translate="no", and leaves the category word to translate', () => {
    act(() =>
      root.render(<ProductIdentity product={PRODUCT} selected={SELECTED} selectedIndex={0} />),
    )
    expect(host.querySelector('h1')?.getAttribute('translate')).toBe('no')
    const marked = [...host.querySelectorAll('[translate="no"]')].map((el) => el.textContent)
    expect(marked).toContain('N001')
    expect(marked.some((text) => text?.includes('ATHLETIC'))).toBe(false)
  })
})

// 25 Dec 2026: ORBX's "NAVY / GREEN / MAGENTA" wrapped and left the closing bracket alone on a line.
describe('the closing bracket of the colour label', () => {
  const label = (garmentType: string) => {
    act(() =>
      root.render(
        <ProductIdentity
          product={{ ...PRODUCT, garmentType }}
          selected={SELECTED}
          selectedIndex={0}
        />,
      ),
    )
    return host.querySelector('.product-info__colour')?.textContent
  }
  it("stays with a ball's last word, and a garment's label is as it was", () => {
    expect(label('Training Soccer Ball')).toBe('[ COLORWAY 01 / WINE\u00a0]')
    expect(label('Soccer Jersey')).toBe('[ COLORWAY 01 / WINE ]')
  })
})

describe('the product identity has exactly one home', () => {
  it('renders the chips, heading, description and colour note in the aside', () => {
    act(() =>
      root.render(<ProductIdentity product={PRODUCT} selected={SELECTED} selectedIndex={0} />),
    )
    const section = host.querySelector('[data-testid="product-identity-aside"]')
    expect(section).not.toBeNull()
    expect(section?.getAttribute('aria-labelledby')).toBe('product-heading')

    expect(host.querySelector('h1')?.id).toBe('product-heading')
    expect(host.textContent).toContain('ATHLETIC')
    expect(host.textContent).toContain('COLORWAY 01')
    expect(host.textContent).toContain('long summer mileage')
    expect(host.textContent).toContain('These colorways are examples')
  })

  it('renders the same fields in .content when the layout is one column', () => {
    act(() =>
      root.render(
        <ProductPanel
          data={DATA}
          selected={SELECTED}
          selectedIndex={0}
          showIdentity={true}
          showSpecs={true}
        />,
      ),
    )
    expect(host.querySelector('h1')?.id).toBe('product-heading')
    expect(host.querySelector('.spec-groups')).not.toBeNull()
    // The single-column shape: identity and facts inside ONE section, sharing its
    // 16px gap rather than `.content`'s 32-64px grid gap.
    expect(host.querySelector('.product-info .spec-groups')).not.toBeNull()
  })

  /**
   * THE ASSERTION THIS FILE IS FOR. `showIdentity` is the other side of the same
   * boolean that renders <ProductIdentity>; when it is false the panel must be the
   * facts alone, with no heading to collide with the one in the aside.
   */
  it('renders no heading in .content when the identity has moved to the aside', () => {
    act(() =>
      root.render(
        <ProductPanel
          data={DATA}
          selected={SELECTED}
          selectedIndex={0}
          showIdentity={false}
          showSpecs={true}
        />,
      ),
    )
    expect(host.querySelector('h1')).toBeNull()
    expect(host.querySelector('#product-heading')).toBeNull()
    // No named landmark either: a `.product-info` wrapper here would be a region announcing
    // the product's name and holding only the facts (or, with them in the corners, nothing).
    expect(host.querySelector('.product-info')).toBeNull()
    expect(host.querySelector('.spec-groups')).not.toBeNull()
  })

  it('falls back to the development-reference wording when there is no description', () => {
    const bare = { ...PRODUCT, shortDescription: '' } as unknown as ViewerProduct
    act(() => root.render(<ProductIdentity product={bare} selected={SELECTED} selectedIndex={0} />))
    expect(host.textContent).toContain('development reference, not a finished stock product')
  })

  // The approved Russian description (owner, 2026-11-21), chosen by the page's address.
  it('shows the Russian description on a Russian page and the English everywhere else', () => {
    const both = {
      ...PRODUCT,
      shortDescriptionRu: 'Тренировочная футболка для долгих летних пробежек.',
    } as unknown as ViewerProduct
    const english = 'A race-fit training tee built for long summer mileage.'
    const draw = (p: ViewerProduct) =>
      act(() => root.render(<ProductIdentity product={p} selected={SELECTED} selectedIndex={0} />))
    const before = window.location.pathname
    try {
      window.history.replaceState(null, '', '/ru/products/n001/wine')
      draw(both)
      expect(host.textContent).toContain('Тренировочная футболка')
      expect(host.textContent).not.toContain(english)
      // NEGATIVE CONTROL: no approved Russian → the English, never an empty paragraph.
      draw({ ...both, shortDescriptionRu: '' } as ViewerProduct)
      expect(host.textContent).toContain(english)
      window.history.replaceState(null, '', '/products/n001/wine')
      draw(both)
      expect(host.textContent).toContain(english)
      expect(host.textContent).not.toContain('Тренировочная футболка')
    } finally {
      window.history.replaceState(null, '', before)
    }
  })
})

/**
 * FA-H-17 — rapid colourway switching settles correctly, and one `key` is why.
 *
 * Audited 2026-09-06: tab 2 clicked, tab 4 clicked ~60 ms later; the colour note
 * read `opacity 0.906 → 0.830` — DOWN, i.e. the fade RESTARTED rather than
 * continuing — and settled at `opacity 1 / transform none` carrying the right
 * label. Scored 9, with nothing holding it there.
 *
 * The whole mechanism is `key={selected.slug}` on `.product-info__colour`. React
 * reuses a DOM node across renders when the key does not change, and a CSS
 * entrance animation runs on ELEMENT INSERTION — so without the key the node
 * survives the colourway change, `colour-swap` never re-fires, and the label text
 * simply mutates in place. The text is still correct, which is exactly why this
 * cannot be caught by reading the page: the defect is that a visitor tapping
 * through five colourways gets no acknowledgement that the label changed, on the
 * control that chooses what they are looking at.
 *
 * ⚠️ ASSERTED AS NODE IDENTITY, NOT AS AN ANIMATION. jsdom runs no animations and
 * the e2e suite forces `prefers-reduced-motion: reduce`, under which the fade is
 * collapsed to 0.01ms by `base.css` — so any assertion phrased in terms of
 * opacity would pass vacuously in both places. Insertion is the thing the key
 * controls and the thing an animation needs; it is observable here and nowhere
 * else in the suite.
 */
describe('the colour note re-announces itself on every switch', () => {
  const OTHER: ViewerColourway = {
    variantId: 'N001-BUTTER',
    displayName: 'Butter',
    slug: 'butter',
  } as unknown as ViewerColourway

  it('replaces the colour-note element rather than mutating it in place', () => {
    act(() =>
      root.render(<ProductIdentity product={PRODUCT} selected={SELECTED} selectedIndex={0} />),
    )
    const first = host.querySelector('.product-info__colour')
    expect(first, 'no .product-info__colour rendered').not.toBeNull()
    expect(first?.textContent).toContain('WINE')

    act(() => root.render(<ProductIdentity product={PRODUCT} selected={OTHER} selectedIndex={2} />))
    const second = host.querySelector('.product-info__colour')

    expect(second?.textContent).toContain('BUTTER')
    expect(
      second === first,
      'the colour note kept its DOM node across a colourway change, so its ' +
        'entrance animation cannot re-fire — the label changes with no ' +
        'acknowledgement. Restore key={selected.slug} in ProductIdentity.tsx. ' +
        'See audit FA-H-17.',
    ).toBe(false)
    expect(first?.isConnected, 'the old colour note is still in the document').toBe(false)
  })

  it('keeps the node when nothing changed, so the check above is about the key', () => {
    /*
     * The negative control. Without it, a component that recreated its whole
     * subtree on every render — or a test rendering into a fresh root each time —
     * would satisfy the assertion above while proving nothing about the key.
     */
    act(() =>
      root.render(<ProductIdentity product={PRODUCT} selected={SELECTED} selectedIndex={0} />),
    )
    const first = host.querySelector('.product-info__colour')

    act(() =>
      root.render(<ProductIdentity product={PRODUCT} selected={SELECTED} selectedIndex={0} />),
    )

    expect(host.querySelector('.product-info__colour')).toBe(first)
  })
})

/**
 * Polish D8 (2026-10-04): beside the garment the description stops at three lines with "Read
 * more". jsdom lays nothing out, so the paragraph's overflow is stated here (its scrollHeight
 * against its clientHeight); e2e/motion-and-layout.spec.ts measures it in real browsers.
 */
describe('Read more beside the garment (D8)', () => {
  function overflowing(scroll: number, client: number): () => void {
    const scrollSpy = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(scroll)
    const clientSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(client)
    return () => {
      scrollSpy.mockRestore()
      clientSpy.mockRestore()
    }
  }

  it('offers it when the text runs past three lines, and opens and closes', () => {
    const restore = overflowing(200, 72)
    try {
      act(() =>
        root.render(
          <ProductIdentity
            product={PRODUCT}
            selected={SELECTED}
            selectedIndex={0}
            clampDescription
          />,
        ),
      )
      const paragraph = host.querySelector('.product-info__statement') as HTMLElement
      const button = host.querySelector('.product-info__more') as HTMLButtonElement
      expect(paragraph.hasAttribute('data-clamped')).toBe(true)
      expect(button.textContent).toBe('Read more')
      expect(button.getAttribute('aria-expanded')).toBe('false')
      expect(button.getAttribute('aria-controls')).toBe(paragraph.id)

      act(() => button.click())
      expect(paragraph.hasAttribute('data-clamped')).toBe(false)
      expect(button.textContent).toBe('Read less')
      expect(button.getAttribute('aria-expanded')).toBe('true')

      act(() => button.click())
      expect(paragraph.hasAttribute('data-clamped')).toBe(true)
      expect(button.textContent).toBe('Read more')
    } finally {
      restore()
    }
  })

  it('offers nothing when the text fits in three lines (the control)', () => {
    const restore = overflowing(72, 72)
    try {
      act(() =>
        root.render(
          <ProductIdentity
            product={PRODUCT}
            selected={SELECTED}
            selectedIndex={0}
            clampDescription
          />,
        ),
      )
      expect(host.querySelector('.product-info__statement')?.hasAttribute('data-clamped')).toBe(
        true,
      )
      expect(host.querySelector('.product-info__more')).toBeNull()
    } finally {
      restore()
    }
  })

  /**
   * Owner, 2026-10-26 (site check): the three lines end at a full stop, not inside a word
   * ("…a chamois pad in sever…"). jsdom lays nothing out, so a paragraph's height is stated from
   * its text: `charsPerLine` characters to a 24px line, the clamp three lines (72px). The copy is
   * invented in the live description's shape.
   */
  describe('the summary ends at a sentence (owner, 2026-10-26)', () => {
    const FIRST = 'A women’s race skinsuit in a nylon knit that stretches four ways.'
    const REST =
      ' Compression spandex, a chamois pad in several densities and breathable mesh bib straps ' +
      'all sit under a full digital print. Silicone leg grippers and flatlock stitching hold ' +
      'you in an aero race position over long distances.'
    const LONG = { ...PRODUCT, shortDescription: FIRST + REST } as unknown as ViewerProduct

    function laidOut(charsPerLine: number): () => void {
      const scrollSpy = vi
        .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
        .mockImplementation(function (this: HTMLElement) {
          return Math.ceil((this.textContent?.length ?? 0) / charsPerLine) * 24
        })
      const clientSpy = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(72)
      return () => {
        scrollSpy.mockRestore()
        clientSpy.mockRestore()
      }
    }

    const mount = () =>
      act(() =>
        root.render(
          <ProductIdentity product={LONG} selected={SELECTED} selectedIndex={0} clampDescription />,
        ),
      )

    it('shows whole sentences, keeps every word in the page, and opens to all of them', () => {
      const restore = laidOut(45)
      try {
        mount()
        const paragraph = host.querySelector('.product-info__statement') as HTMLElement
        const button = host.querySelector('.product-info__more') as HTMLButtonElement
        // What a visitor sees is the text outside the visually-hidden span.
        expect(paragraph.firstChild?.textContent).toBe(FIRST)
        expect(paragraph.querySelector('.visually-hidden')?.textContent).toBe(REST)
        // A screen reader and a search robot still get every word.
        expect(paragraph.textContent).toBe(FIRST + REST)
        expect(button.textContent).toBe('Read more')

        act(() => button.click())
        expect(paragraph.querySelector('.visually-hidden')).toBeNull()
        expect(paragraph.textContent).toBe(FIRST + REST)
        expect(paragraph.hasAttribute('data-clamped')).toBe(false)

        act(() => button.click())
        expect(paragraph.firstChild?.textContent).toBe(FIRST)
        expect(paragraph.querySelector('.visually-hidden')?.textContent).toBe(REST)
      } finally {
        restore()
      }
    })

    it('leaves the browser’s own cut when not even the first sentence fits in three lines', () => {
      const restore = laidOut(15)
      try {
        mount()
        const paragraph = host.querySelector('.product-info__statement') as HTMLElement
        expect(paragraph.querySelector('.visually-hidden')).toBeNull()
        expect(paragraph.textContent).toBe(FIRST + REST)
        expect(paragraph.hasAttribute('data-clamped')).toBe(true)
        expect(host.querySelector('.product-info__more')?.textContent).toBe('Read more')
      } finally {
        restore()
      }
    })

    it('adds nothing when the whole text fits (the control)', () => {
      const restore = laidOut(400)
      try {
        mount()
        const paragraph = host.querySelector('.product-info__statement') as HTMLElement
        expect(paragraph.querySelector('.visually-hidden')).toBeNull()
        expect(paragraph.textContent).toBe(FIRST + REST)
        expect(host.querySelector('.product-info__more')).toBeNull()
      } finally {
        restore()
      }
    })

    it('leaves no measuring copy behind in the page', () => {
      const restore = laidOut(45)
      try {
        mount()
        expect(host.querySelectorAll('.product-info__statement')).toHaveLength(1)
      } finally {
        restore()
      }
    })
  })

  it('never clamps the description under the garment', () => {
    const restore = overflowing(200, 72)
    try {
      act(() =>
        root.render(
          <ProductPanel data={DATA} selected={SELECTED} selectedIndex={0} showIdentity showSpecs />,
        ),
      )
      expect(host.querySelector('[data-clamped]')).toBeNull()
      expect(host.querySelector('.product-info__more')).toBeNull()
    } finally {
      restore()
    }
  })
})
