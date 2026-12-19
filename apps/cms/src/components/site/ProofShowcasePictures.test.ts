import { type ComponentProps, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PROOF_SIZES, proofImage } from '../../lib/cardImage'
import { hintAt, pickedWidth } from '../../sizesAt'
import { loadStill, ProofShowcase, type ProofProduct } from './ProofShowcase'

vi.mock('next/navigation', () => ({ usePathname: () => '/' }))

const POSTER = 'https://media.wear-run.com/r-cch-olive-poster.webp'
const RENDER = 'https://media.wear-run.com/r-cch-mint-render.webp'

const product: ProofProduct = {
  slug: 'r-cch',
  productName: 'CAPSULE CORE HOODIE',
  productCode: 'R-CCH',
  posterUrl: POSTER,
  posterAlt: '',
  colours: [
    { slug: 'olive', name: 'Bay Leaf / Matcha', swatch: '#6b6b3a', image: null },
    {
      slug: 'mint',
      name: 'Spearmint',
      swatch: '#a8d5c2',
      image: { url: RENDER, alt: '', kind: 'render' },
    },
  ] as never,
  model: null,
}

/*
 * №03'S PICTURES ARE CARD COPIES (visual audit theme F, 18 Dec 2026). Until then №03 drew the media
 * file itself: the poster is 1,200 x 1,500 (47 KiB) and each colour's studio render 1,896 x 2,337,
 * 0.83–1.32 MB, and the first reach for the colours fetched all five renders, 5,649 KiB (measured live,
 * phone and computer, three runs each), for a frame 371–704 px wide.
 */
describe('№03 draws and fetches card copies of its pictures', () => {
  it('draws the poster as the resized copies with №03’s own size hint', () => {
    const html = renderToStaticMarkup(
      createElement(
        ProofShowcase,
        {
          product,
          details: null,
          garmentPages: '/products',
          actions: null,
          cue: null,
        } as ComponentProps<typeof ProofShowcase>,
        null,
      ),
    )
    const img = html.match(/<img [^>]*class="product-card__img"[^>]*>/)?.[0] ?? ''
    expect(img).toContain(
      'src="/cdn-cgi/image/fit=scale-down,width=720,height=900,quality=90,format=auto,onerror=redirect/https://media.wear-run.com/r-cch-olive-poster.webp"',
    )
    expect(img).toMatch(
      /srcSet="[^"]*width=400[^"]* 400w, [^"]*width=720[^"]* 720w, [^"]*width=1080[^"]* 1080w, https:\/\/media\.wear-run\.com\/r-cch-olive-poster\.webp 1200w"/,
    )
    expect(img).toContain(`sizes="${PROOF_SIZES}"`)
  })

  afterEach(() => vi.unstubAllGlobals())

  // The pre-fetch must ask for the copy the <img> will ask for, or each pick fetches twice; and the
  // hint before `src`, or the browser starts on `src` (the 720 copy) before it reads the choices.
  it('pre-fetches with the same choices, the hint and choices set before src', () => {
    const order: string[] = []
    class FakeImage {
      set sizes(value: string) {
        order.push(`sizes=${value}`)
      }
      set srcset(value: string) {
        order.push(`srcset=${value}`)
      }
      set src(value: string) {
        order.push(`src=${value}`)
      }
    }
    vi.stubGlobal('Image', FakeImage)
    loadStill(RENDER)
    const { src, srcSet, sizes } = proofImage(RENDER)
    expect(order).toEqual([`sizes=${sizes}`, `srcset=${srcSet}`, `src=${src}`])
  })
})

/*
 * THE BYTE BUDGET, AS THE BROWSER CHOOSES (`sizesAt.ts` follows Chromium's and WebKit's own choice).
 * A phone, a 1x tablet, a 2x tablet on its side and a 1x laptop take a copy of at most 1,080 px (a render's copy is 30–150 KB);
 * only a screen whose frame needs more than 1,080 device pixels (a 2x laptop past 1,280 px, an upright 2x
 * tablet, a 430 px phone at 3x) keeps the media file, as before. And never a file narrower than the frame draws it (no stretching).
 */
describe('№03’s size hint: never stretched, and the media file only where 1,080 would stretch', () => {
  const frame = (width: number) => hintAt(PROOF_SIZES, width)
  const takes = (width: number, density: number) =>
    pickedWidth(proofImage(RENDER).srcSet ?? '', frame(width), density)

  it('gives phones, 1x screens and a 2x tablet on its side a copy', () => {
    for (const [width, density] of [
      [360, 3],
      [390, 3],
      [393, 3],
      [412, 2.625],
      [768, 1],
      [1024, 2],
      [1280, 1],
      [1366, 1],
      [1440, 1],
      [1536, 1.25],
      [1920, 1],
    ] as const) {
      const picked = takes(width, density)
      expect(picked, `${width}@${density}x`).toBeLessThanOrEqual(1080)
      expect(picked, `${width}@${density}x is stretched`).toBeGreaterThanOrEqual(
        Math.min(1080, frame(width) * density),
      )
    }
  })

  // 430 px at 3x (the largest iPhones): 387 px x 3 = 1,161; an upright tablet's frame is the page's
  // width, 691 px at 768, so 1,382 at 2x. The 1,080 copy would be stretched on each.
  it('keeps the media file where the frame needs more than 1,080 pixels: 2x laptops and tablets, the largest phones', () => {
    for (const [width, density] of [
      [1440, 2],
      [1512, 2],
      [430, 3],
      [768, 2],
      [820, 2],
    ] as const) {
      expect(frame(width) * density, `${width}@${density}x`).toBeGreaterThan(1080)
      expect(takes(width, density), `${width}@${density}x`).toBe(1200)
    }
  })
})
