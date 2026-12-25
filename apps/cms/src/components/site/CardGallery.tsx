'use client'

import {
  isBall,
  askAboutGarmentPath,
  containedBox,
  type DyeRun,
  MAX_QUOTE_GARMENTS,
  playDye,
  readDyeTiming,
  ruPath,
} from '@run-apparel/shared'
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import {
  afterScroll,
  colourHref,
  NEAR_MARGIN,
  REST_FRAMES,
  restingTarget,
  slideAt,
  slidesToLoad,
  nearTarget,
  startsFar,
  dotKeyTarget,
  stepColour,
} from '../../lib/cardGallery'
import { cardImage } from '../../lib/cardImage'
import { garmentColour, productPictureAltRu } from '../../lib/i18n/garmentColour'
import { RU_CARD_WORDS } from '../../lib/i18n/islandWords'
import { useLocale } from '../../lib/i18n/uiClient'
import type { CardColour } from '../../lib/projectPublic'
import { toggleQuote, useQuoteList } from '../../lib/quoteList'
import { ProductPoster } from './ProductPoster'
import { ViewerCue } from './ViewerCue'

/**
 * The pressed control's centre, in unscaled CSS px from the top-left of the dye layer, computed
 * from rectangles read BEFORE `layer.style` is mutated. Dividing by `stripRect.width / slideWidth`
 * keeps the origin centred even while `.product-card:active` scales the card to 0.97 during a tap.
 */
export function dyePointFromRects(
  fromRect: { left: number; top: number; width: number; height: number },
  stripRect: { left: number; top: number; width: number },
  drawn: { x: number; y: number },
  width: number,
): { x: number; y: number } {
  const scale = width > 0 && stripRect.width > 0 ? stripRect.width / width : 1
  return {
    x: (fromRect.left + fromRect.width / 2 - stripRect.left) / scale - drawn.x,
    y: (fromRect.top + fromRect.height / 2 - stripRect.top) / scale - drawn.y,
  }
}

/**
 * Watches a strip glide until `REST_FRAMES` consecutive still frames using the cached slide width
 * and starting scroll offset — zero `getComputedStyle` calls per frame and zero post-write layout
 * reads on startup.
 */
export function watchStripRest({
  strip,
  target,
  width,
  from,
  stillHeading,
  onRest,
  frame,
  cancelFrame,
}: {
  strip: () => { scrollLeft: number } | null
  target: number
  width: number
  from: number
  stillHeading: () => boolean
  onRest: () => void
  frame: (callback: () => void) => number
  cancelFrame: (id: number) => void
}): () => void {
  let id = 0
  let last = from
  let still = 0
  const tick = () => {
    const el = strip()
    if (!el || !stillHeading()) return
    const left = el.scrollLeft
    still = left === last ? still + 1 : 0
    last = left
    // A glide the browser has not started yet is not a rest: still counts only once the strip
    // has moved or already stands where it was sent, or after `REST_FRAMES` × 5 without either.
    const settled = left !== from || Math.abs(left - target * width) <= 1
    if (still >= (settled ? REST_FRAMES : REST_FRAMES * 5)) onRest()
    else id = frame(tick)
  }
  id = frame(tick)
  return () => cancelFrame(id)
}

type FollowStripElement = {
  scrollLeft: number
  scrollTo(options: { left: number; behavior: ScrollBehavior }): void
}

/**
 * Handles a strip scroll or rest event: reads `scrollLeft` and `slideWidth` once BEFORE
 * `holdSnap(false)` mutates `scrollSnapType`, then reuses both values for `slideAt`,
 * `restingTarget`, `scrollTo`, and `watchRest`.
 */
export function followStrip<E extends FollowStripElement>({
  el,
  coloursCount,
  rested,
  restsReported,
  heading,
  settling,
  readWidth,
  holdSnap,
  glide,
  watchRest,
}: {
  el: E
  coloursCount: number
  rested: boolean
  restsReported: boolean
  heading: number | null
  settling: boolean
  readWidth: (el: E) => number
  holdSnap: (hold: boolean) => void
  glide: () => ScrollBehavior
  watchRest: (target: number, width: number, from: number) => void
}): { heading: number | null; settling: boolean; show: number | null } {
  const left = el.scrollLeft
  const width = readWidth(el)
  // At rest the snap is back on (`holdSnap`): a glide of ours rests on a snap point.
  if (rested) holdSnap(false)
  const at = slideAt(left, width, coloursCount)
  const next = afterScroll(heading, at, { rested, restsReported })
  let nextHeading = next.heading
  let nextSettling = settling
  if (rested) {
    const settle = settling ? null : restingTarget(left, width, coloursCount)
    nextSettling = settle !== null
    if (settle !== null) {
      // Settling onto the picture it shows: a glide of our own, so none of its passing is shown.
      nextHeading = settle
      el.scrollTo({ left: settle * width, behavior: glide() })
      watchRest(settle, width, left)
    }
  }
  return { heading: nextHeading, settling: nextSettling, show: next.show }
}

type RectLike = { left: number; top: number; width: number; height: number }
type DyeImageLike = {
  complete: boolean
  naturalWidth: number
  naturalHeight: number
  offsetWidth: number
  offsetHeight: number
}
type DyeSlideLike = {
  dataset: { kind?: string }
  querySelector(selector: 'img'): DyeImageLike | null
}
type DyeStripLike = {
  offsetLeft: number
  offsetTop: number
  getBoundingClientRect(): RectLike
  querySelectorAll(selector: '.card-gallery__slide'): ArrayLike<DyeSlideLike>
}
type DyeCanvasLike = {
  width: number
  height: number
  style: { left: string; top: string; width: string; height: string }
  hasAttribute(name: string): boolean
  getBoundingClientRect(): RectLike
  getContext: Parameters<typeof playDye>[0]['layer']['getContext']
  setAttribute(name: string, value: string): void
  removeAttribute(name: string): void
}
type ComputedStyleLike = {
  paddingTop: string
  paddingRight: string
  paddingBottom: string
  paddingLeft: string
  getPropertyValue(name: string): string
}

/**
 * Starts the card dye with all layout and computed-style reads batched BEFORE `layer.style` is
 * mutated, passing the pre-measured `box` to `playDye` so it does not force a post-write reflow.
 */
export function runCardDye({
  el,
  layer,
  from,
  target,
  width,
  scrollLeft,
  colours,
  readStyle,
  after,
  play = playDye,
}: {
  el: DyeStripLike
  layer: DyeCanvasLike
  from: { getBoundingClientRect(): RectLike }
  target: number
  width: number
  scrollLeft: number
  colours: readonly CardColour[]
  readStyle: (node: unknown) => ComputedStyleLike
  after: (slide: DyeSlideLike) => Promise<void>
  play?: typeof playDye
}): DyeRun | null {
  const slides = el.querySelectorAll('.card-gallery__slide')
  const now = slides[slideAt(scrollLeft, width, colours.length)]
  const next = slides[target]
  const old = now?.querySelector('img')
  if (!now || !next || now === next || now.dataset.kind !== next.dataset.kind) return null
  if (!old?.complete || !old.naturalWidth) {
    // A press during a dye still holding for its picture: the new dye takes over from what is on
    // screen, where the layer already lies (whole-branch review, 2026-10-26: it glided over a
    // blank slide).
    if (!layer.hasAttribute('data-running')) return null
    const fromRect = from.getBoundingClientRect()
    const layerRect = layer.getBoundingClientRect()
    const layerStyle = readStyle(layer)
    return play({
      layer,
      old: null,
      point: {
        x: fromRect.left + fromRect.width / 2 - layerRect.left,
        y: fromRect.top + fromRect.height / 2 - layerRect.top,
      },
      box: { width: layerRect.width, height: layerRect.height },
      swatch: colours[target]?.swatch || null,
      kind: 'full',
      timing: readDyeTiming((token) => layerStyle.getPropertyValue(token)),
      after: after(next),
    })
  }
  const oldStyle = readStyle(old)
  const drawn = containedBox(
    { width: old.offsetWidth, height: old.offsetHeight },
    {
      top: Number.parseFloat(oldStyle.paddingTop) || 0,
      right: Number.parseFloat(oldStyle.paddingRight) || 0,
      bottom: Number.parseFloat(oldStyle.paddingBottom) || 0,
      left: Number.parseFloat(oldStyle.paddingLeft) || 0,
    },
    { width: old.naturalWidth, height: old.naturalHeight },
  )
  if (!drawn) return null
  // Batch every layout and style read before mutating `layer.style`.
  const offsetLeft = el.offsetLeft
  const offsetTop = el.offsetTop
  const stripRect = el.getBoundingClientRect()
  const fromRect = from.getBoundingClientRect()
  const layerStyle = readStyle(layer)
  const timing = readDyeTiming((token) => layerStyle.getPropertyValue(token))
  const point = dyePointFromRects(fromRect, stripRect, drawn, width)

  Object.assign(layer.style, {
    left: `${offsetLeft + drawn.x}px`,
    top: `${offsetTop + drawn.y}px`,
    width: `${drawn.width}px`,
    height: `${drawn.height}px`,
  })
  return play({
    layer,
    old,
    point,
    box: { width: drawn.width, height: drawn.height },
    swatch: colours[target]?.swatch || null,
    kind: 'full',
    timing,
    after: after(next),
  })
}

/** The longest the old picture is held over a new one still loading (CardGallery's header). */
const HOLD_MS = 1500

/**
 * Settles once `slide`'s picture has loaded, or after `HOLD_MS`: the slide may not even have its
 * picture yet (`slidesToLoad` adds it on the press), and a lazy one is asked for at once.
 */
function arrived(slide: HTMLElement): Promise<void> {
  return new Promise((done) => {
    const started = performance.now()
    const look = () => {
      const picture = slide.querySelector('img')
      if (picture?.complete && picture.naturalWidth > 0) return done()
      if (picture?.loading === 'lazy') picture.loading = 'eager'
      if (performance.now() - started > HOLD_MS) return done()
      requestAnimationFrame(look)
    }
    look()
  })
}

/**
 * A gallery card's pictures, one per colour, that a visitor swipes between (owner's call,
 * 2026-09-28: the studio render where a colour has one, else its 3D poster; swipe plus
 * dots; tapping the card opens the colour that is showing).
 *
 * ⚠️ THE SWIPE IS THE BROWSER'S OWN, NOT A GESTURE HANDLER. The strip is a CSS scroll-snap
 * row (`.card-gallery` in site.css), so a finger, a trackpad and a keyboard all move it
 * natively, it works before hydration and with scripting off, and nothing here can fight
 * the page's vertical scroll — a touch handler that calls `preventDefault` to own the
 * swipe is exactly what makes a phone page feel stuck. JavaScript only reads where the
 * row landed (`slideAt`) and moves it when a dot is pressed.
 *
 * ⚠️ EVERY SLIDE IS ITS OWN LINK TO ITS OWN COLOUR, so tapping the picture opens the colour
 * it shows even before hydration. The card's text link follows the showing colour once
 * scripting runs; without it, that link keeps the default colour, which is where it
 * pointed before this existed. Only the SHOWING slide is in the tab order (a roving
 * `tabIndex`): one stop per card, not five, and once it has focus the arrow keys scroll the
 * strip — the keyboard's swipe. With every slide at -1, axe failed the strip
 * (`scrollable-region-focusable`): a keyboard could not reach a region that scrolls.
 * A screen reader still meets every slide, each named by its CONTENT — the picture's alt,
 * or its name while the picture waits, plus the caption below — never an `aria-label`,
 * which replaced the caption's words (`e2e/viewerCue.spec.ts` read only "Studio render: …
 * in Wine"). Hiding the off-screen ones with `aria-hidden` would hide a working link,
 * which Biome's `useAnchorContent` rightly refuses.
 *
 * ⚠️ EACH PICTURE LINK SAYS IT OPENS THE 3D VIEWER, TO A SCREEN READER (XS-09). The owner's
 * rule is that every link to the viewer says so. A sighted visitor reads the caption just
 * below the picture, on the same card; a screen reader meets each picture link on its own,
 * so the same words ride inside it, visually hidden. `e2e/viewerCue.spec.ts` counts one
 * caption per viewer link and would fail a picture link without one.
 *
 * ⚠️ `loading="lazy"` DOES NOT KEEP THE OTHER COLOURS FROM LOADING — MEASURED, SO THE
 * PICTURES ARE HELD BACK HERE. On 2026-09-28 a card with two renders and two posters, lazy
 * on every slide but the first, fetched ALL FOUR the moment the card scrolled into view in
 * Chromium, and three of four in Firefox and WebKit: the engines' lazy-load margin ignores
 * the strip's own clipping, so a slide hidden beside the frame counts as "near". With the
 * renders at 0.5–0.7 MB each, that is every render of every card on screen. So a slide
 * gets its image only once `slidesToLoad` says so — the first on arrival, and the showing
 * colour's neighbours as soon as the visitor touches, points at or focuses the card.
 * Without scripting only the first picture loads; the other slides stay blank.
 *
 * THE DOTS ARE PAINTED IN THE GARMENT'S COLOURS SINCE 2026-10-02 (visual audit VA-30,
 * owner-approved): each carries its colour's `hexSwatch`, the value the garment page paints
 * its swatches with, and the chosen one wears a ring. They were grey until then, held back by
 * a field description ("Buyers never see it") the garment pages had already made untrue. The
 * colour's NAME stays printed beside them: a dot alone says which, not what.
 *
 * PREVIOUS / NEXT ARROWS over the picture (VA-30; the W3C carousel pattern's slide buttons):
 * a mouse could change colour only through the small dots. They appear on hover and whenever
 * the card holds keyboard focus, and wrap from the last colour to the first. A touch screen has
 * the swipe, so they are hidden there (site.css).
 *
 * ⚠️ THREE TAB STOPS A CARD, NOT NINE (audit of 28 Nov 2026, owner's yes the same day): the showing
 * picture, the name, and the dots as ONE stop whose arrow keys move and choose (`dotKeyTarget`).
 * The arrows are out of the Tab order (`tabIndex={-1}`): the dots do the same job for the keyboard,
 * and /products took 476 Tab presses with them in. `e2e/cardKeys.spec.ts` counts the stops.
 *
 * ⚠️ A DOT OR AN ARROW CHANGES THE COLOUR WITH THE DYE, NOT THE GLIDE (owner, 2026-10-26: one dye
 * everywhere a garment changes colour; packages/shared/src/dyePlayer.ts). The strip jumps to the new
 * colour at once, as it does under reduced motion, and the old picture is laid over it on the
 * rectangle it is drawn in and soaks away from the pressed control. A finger, the wheel and the
 * keyboard still glide the strip: a swipe is a slide. And a press still glides where the dye cannot
 * start cleanly: a render beside a poster (two framings would show both garments), the showing
 * picture not loaded, or a visitor who asked for less motion.
 *
 * ⚠️ THE NEW PICTURE IS OFTEN NOT THERE YET, SO THE OLD ONE IS HELD OVER IT UNTIL IT IS (2026-10-26).
 * A neighbouring slide's picture is lazy and clipped by the strip, and Chromium had not fetched it
 * 10 s after the card was engaged (e2e/cardDye.spec.ts, local run). The press asks for it at once
 * (`loading` turned eager) and the dye starts once it has loaded, or after `HOLD_MS` whatever came.
 */
export function CardGallery({
  productSlug,
  productName,
  garmentType,
  garmentPages,
  colours,
  index,
  belowHero,
  quotable,
  children,
}: {
  productSlug: string
  productName: string
  garmentType?: string
  garmentPages: string
  colours: CardColour[]
  /** The card's position in the gallery, for `startsFar` and (above the fold) loading priority. */
  index: number
  /** Cards sit below a full-bleed hero, so even card 0 loads lazily behind the hero still. */
  belowHero?: boolean
  /** On /products the last row collects the colour showing into one quote (`lib/quoteList.ts`). */
  quotable?: boolean
  children: ReactNode
}) {
  const [active, setActive] = useState(0)
  // Russian section (2026-11-15): the page's language from its address; the names stay the CMS's.
  const ru = useLocale() === 'ru'
  const [engaged, setEngaged] = useState(false)
  const strip = useRef<HTMLDivElement>(null)
  const [loaded, setLoaded] = useState<ReadonlySet<number>>(() => new Set([0]))
  const want = (around: number) => {
    setLoaded((previous) => {
      const next = slidesToLoad(previous, around, colours.length)
      return next.size === previous.size ? previous : next
    })
  }
  const engage = () => {
    if (engaged) return
    setEngaged(true)
    want(active)
  }
  const showing = colours[active] ?? colours[0]
  const href = colourHref(garmentPages, productSlug, showing?.slug ?? '')
  const askPath = showing ? askAboutGarmentPath(productSlug, showing.slug) : '/contact#inquiry'
  const askHref = ru ? ruPath(askPath) : askPath
  const quote = useQuoteList()
  const pair = `${productSlug}:${showing?.slug}`
  const picked = quote?.includes(pair) ?? false
  const full = !picked && (quote?.length ?? 0) >= MAX_QUOTE_GARMENTS

  /**
   * A card far down the page waits to be drawn (`data-far`, site.css has why). Once it comes within
   * four screens the mark goes for good, so a card a visitor can touch is whole, its picture has
   * started loading as early as before, and its next colour loads ahead of a swipe in every engine.
   * Without scripting the mark stays, and the browser draws the card as it nears the screen.
   *
   * ⚠️ THE OBSERVER WATCHES THE CARD, NEVER THIS FIGURE (2026-11-30). The whole card waits since then,
   * and a box inside an undrawn card has no position: watched from in here, the mark went only once
   * the browser drew the card on its own, and every far card's picture started 23-312px ON the
   * screen instead of about 2,300px ahead (live /products, phone, measured that day). The card keeps
   * a stand-in size while it waits, so it is always where the observer can see it.
   */
  const figure = useRef<HTMLElement>(null)
  const [far, setFar] = useState(() => startsFar(index))
  useEffect(() => {
    const el = nearTarget(figure.current)
    if (!far || !el) return
    const near = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setFar(false)
      },
      { rootMargin: NEAR_MARGIN },
    )
    near.observe(el)
    return () => near.disconnect()
  }, [far])

  /**
   * The colour a dot or an arrow is gliding the strip to, until the strip comes to rest.
   *
   * ⚠️ WITHOUT IT, TWO QUICK ARROW PRESSES LOST THEIR PLACE (VA-30, caught by the browser test
   * 2026-10-02). A smooth scroll reports every slide it crosses, so mid-glide `active` read the
   * colour passing by, and the second press counted from that: "previous" twice from the
   * second colour landed on the first instead of wrapping to the last. So while a glide is on
   * its way the passing slides are not shown, and a press counts from the destination. A
   * finger, the wheel or a key takes over at once (`handOver`): the glide is no longer ours.
   *
   * ⚠️ AND IT LASTS UNTIL THE STRIP RESTS (`onScrollEnd`), NOT UNTIL IT FIRST READS ITS COLOUR
   * (11 Oct 2026, CI run 38142934506): a glide sent somewhere new keeps its speed, so it can read
   * its destination on the way OUT. `afterScroll` in `lib/cardGallery.ts` has the measurements.
   */
  const heading = useRef<number | null>(null)
  /**
   * ⚠️ THE SNAP IS OFF WHILE A GLIDE OF OUR OWN IS ON ITS WAY (29 Nov 2026, PR #510's CI). Firefox
   * sometimes re-snapped the mandatory snap strip in the first frames of a dot's glide, to the snap
   * point it was nearest: where the glide began. A probe logged our one `scrollTo`, the strip at 1px,
   * then 0px moved by the browser and `scrollend` 6 ms later; the rest showed the old colour (the
   * dots follow the picture, `afterScroll`), so the press came to nothing. What starts the re-snap
   * was not found (a picture held back and let go mid-glide did not do it, 0 of 10). With no snap
   * there is nothing to re-snap to: `e2e/cardDye.spec.ts` at 360px in Firefox failed 5 of 90 before
   * and 0 of 90 after. A glide is sent to a snap point exactly, so the snap comes back at its rest, or
   * the moment a visitor takes the strip, with nothing to move.
   */
  const holdSnap = (hold: boolean) => {
    const el = strip.current
    if (el) el.style.scrollSnapType = hold ? 'none' : ''
  }
  /** Hand the strip back to the visitor — only for input ON the strip, never an arrow's press. */
  const handOver = (event: { target: EventTarget }) => {
    if (!strip.current?.contains(event.target as Node)) return
    heading.current = null
    holdSnap(false)
  }

  /**
   * Whether the strip's last move was the gallery settling it onto a picture (`restingTarget`):
   * the rest after it is never corrected again, so a strip the browser will not snap where it is
   * asked can never start a loop of corrections.
   */
  const settling = useRef(false)

  /**
   * One slide's width, fractions included. `clientWidth` rounds: a card 365.6px wide reports 366,
   * and reading positions in one width while `restingTarget` reads them in the other left the fifth
   * picture 1.6px "off", so a press on it waited the long rest instead of 12 frames (review, 11 Oct
   * 2026). Every read here uses this one.
   *
   * THE LAYOUT WIDTH, NOT `getBoundingClientRect()`: that one follows transforms, and a press on the
   * card's words scales the whole card to 0.97 (`.product-card:active`, site.css), so a rest read
   * mid-press saw the strip 3% narrow and asked for a scroll 11px short of the second picture
   * (second review, 12 Oct 2026). Measured the same day, the mandatory snap pulled that request back
   * onto the picture in all three engines, so nothing showed; this reads the width the snap points
   * are laid out in. The strip has no padding or border, so its computed width is the slide.
   */
  const slideWidth = (el: HTMLElement) => Number.parseFloat(getComputedStyle(el).width)

  /**
   * The gallery's own rest signal for a glide it started: `REST_FRAMES` frames in a row with the
   * strip still, beside `scrollend`.
   *
   * ⚠️ `scrollend` DOES NOT ALWAYS COME (11 Oct 2026). "Next" then "previous" 8ms apart stopped
   * Chromium 153's strip 2px into the second picture, and no `scrollend` followed, in 6 of 6
   * tries, though the strip had moved; Firefox 155 left it 7–14px in WITH one. A frame count, not a
   * timer: a busy page that pauses the strip pauses the frames too, so a stalled glide never reads
   * as a rest. It stops as soon as the glide is no longer ours (`heading` changed: a finger, the
   * wheel, a key or another press).
   */
  const cancelWatcher = useRef<() => void>(() => {})
  const watchRest = (target: number, width: number, from: number) => {
    cancelWatcher.current()
    cancelWatcher.current = watchStripRest({
      strip: () => strip.current,
      target,
      width,
      from,
      stillHeading: () => heading.current === target,
      onRest: () => follow(true),
      frame: (callback) => requestAnimationFrame(callback),
      cancelFrame: (id) => cancelAnimationFrame(id),
    })
  }
  useEffect(() => () => cancelWatcher.current(), [])

  /** The strip moved; `rested` once it has come to rest (`scrollend`, or `watchRest`). */
  const follow = (rested: boolean) => {
    const el = strip.current
    if (!el) return
    const next = followStrip({
      el,
      coloursCount: colours.length,
      rested,
      restsReported: 'onscrollend' in window,
      heading: heading.current,
      settling: settling.current,
      readWidth: slideWidth,
      holdSnap,
      glide,
      watchRest,
    })
    heading.current = next.heading
    settling.current = next.settling
    if (next.show === null) return
    setActive(next.show)
    want(next.show)
    // Keep keyboard focus on the showing slide (as the dots' arrow keys do below): pressing
    // ArrowRight scrolls the strip natively, which would otherwise clip the focused slide off
    // screen, hide its `:focus-visible` ring, and make Enter open the previous colourway.
    // `preventScroll: true` avoids interrupting native scroll-snap glides or vertical page scroll.
    if (el.contains(document.activeElement)) {
      const targetSlide = el.querySelectorAll('.card-gallery__slide')[next.show]
      if (targetSlide instanceof HTMLElement && targetSlide !== document.activeElement) {
        targetSlide.focus({ preventScroll: true })
      }
    }
  }

  /** The dye a press plays over the picture (see the header), and the canvas it is drawn on. */
  const dyeLayer = useRef<HTMLCanvasElement>(null)
  const dyeRun = useRef<DyeRun | null>(null)
  useEffect(() => () => dyeRun.current?.cancel(), [])
  /** Starts the dye from the showing picture to `target`'s, from `from`'s centre; false if it cannot. */
  const dyeTo = (target: number, from: Element, width: number, scrollLeft: number): boolean => {
    dyeRun.current?.cancel()
    dyeRun.current = null
    const el = strip.current
    const layer = dyeLayer.current
    if (!el || !layer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
    dyeRun.current = runCardDye({
      el,
      layer,
      from,
      target,
      width,
      scrollLeft,
      colours,
      readStyle: (node) => getComputedStyle(node as Element),
      after: (slide) => arrived(slide as HTMLElement),
    })
    return dyeRun.current !== null
  }

  /** A smooth glide, or an instant move when the visitor asks for reduced motion. */
  const glide = (): ScrollBehavior =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'

  /** Shows `target`; `from` is the dot or arrow pressed, whose press plays the dye (the header). */
  const show = (target: number, from?: Element) => {
    const el = strip.current
    if (!el) return
    // Read layout geometry once before `dyeTo` or `holdSnap` mutates any inline style.
    const width = slideWidth(el)
    const startLeft = el.scrollLeft
    // Before the strip moves: the dye starts from the picture showing now.
    const dyed = from ? dyeTo(target, from, width, startLeft) : false
    heading.current = target
    // A press is a new glide, not the settling one: its own rest may be corrected again (review,
    // 11 Oct 2026: a dot pressed while a correction ran skipped the correction it needed).
    settling.current = false
    const behavior = dyed ? 'auto' : glide()
    // A glide holds the snap off until it rests (`holdSnap`); a jump has nothing to cut short.
    holdSnap(behavior === 'smooth')
    el.scrollTo({ left: target * width, behavior })
    watchRest(target, width, startLeft)
    setActive(target)
    want(target)
  }
  /** One colour on, either way, round from the last to the first, counted from where it is going. */
  const step = (by: number, from: Element) =>
    show(stepColour(heading.current, active, by, colours.length), from)

  return (
    <>
      <figure
        className="product-card__figure"
        ref={figure}
        data-far={far ? '' : undefined}
        onPointerEnter={engage}
        onPointerDown={(event) => {
          engage()
          handOver(event)
        }}
        onTouchStart={(event) => {
          engage()
          handOver(event)
        }}
        onWheel={handOver}
        onKeyDown={handOver}
        onFocus={engage}
      >
        <div
          className="card-gallery"
          ref={strip}
          onScroll={() => follow(false)}
          onScrollEnd={() => follow(true)}
        >
          {colours.map((colour, slide) => (
            <a
              key={colour.slug}
              className="card-gallery__slide"
              href={colourHref(garmentPages, productSlug, colour.slug)}
              tabIndex={slide === active ? 0 : -1}
              data-kind={colour.image?.kind ?? 'none'}
              // R1, dye first (D51): the colour shows at once, behind the transparent picture, and
              // passes off in picks when the picture has landed. A cached picture never fires load.
              style={colour.swatch ? ({ '--dye': colour.swatch } as CSSProperties) : undefined}
              ref={(el) => {
                if (el?.querySelector('img')?.complete) el.dataset.landed = 'true'
              }}
              onLoadCapture={(event) => {
                event.currentTarget.dataset.landed = 'true'
              }}
            >
              {!loaded.has(slide) ? (
                // Its name, until its picture (whose alt says the same) is allowed to load.
                <span className="visually-hidden">
                  {garmentColour(productName, colour.name, ru, garmentType)}
                </span>
              ) : colour.image ? (
                <ProductPoster
                  {...cardImage(colour.image.url)}
                  // The CMS types each picture's alt in English; a Russian page says it in Russian
                  // (29 Nov 2026: 109 Russian cards read "Studio render: … in …").
                  alt={
                    ru
                      ? productPictureAltRu(
                          productName,
                          colour.name,
                          colour.image.kind,
                          garmentType,
                        )
                      : colour.image.alt
                  }
                  // Only the first picture competes for the first screen (unless the gallery sits
                  // below a full-bleed hero, where the hero still owns the first screen); the rest
                  // are lazy, so a colour loads when a visitor swipes to it.
                  index={slide === 0 && !belowHero ? index : undefined}
                />
              ) : (
                <span className="product-card__placeholder">
                  {ru ? '[ 3D-модель ]' : '[ 3D reference ]'}
                </span>
              )}
              <span className="visually-hidden">
                <ViewerCue locale={ru ? 'ru' : 'en'} />
              </span>
            </a>
          ))}
        </div>
        {colours.length > 1 ? (
          // The old colour soaking away after a press (dyeTo): a copy of what is on screen, so silent.
          // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas has no tabindex and takes no focus (as LiveGarment.tsx's).
          <canvas className="dye-layer" ref={dyeLayer} aria-hidden="true" />
        ) : null}
        {colours.length > 1 ? (
          <>
            <button
              type="button"
              className="card-gallery__arrow card-gallery__arrow--prev"
              // The mouse's way to step; the keyboard has the dots (one stop, the arrow keys).
              tabIndex={-1}
              aria-label={
                ru ? RU_CARD_WORDS.previous(productName) : `Previous colour of ${productName}`
              }
              onClick={(event) => step(-1, event.currentTarget)}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                <path
                  d="m15 5-7 7 7 7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className="card-gallery__arrow card-gallery__arrow--next"
              tabIndex={-1}
              aria-label={ru ? RU_CARD_WORDS.next(productName) : `Next colour of ${productName}`}
              onClick={(event) => step(1, event.currentTarget)}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                <path
                  d="m9 5 7 7-7 7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </>
        ) : null}
      </figure>
      {/* The name before the dots (polish D3b): the ticket's stub reads name, then colours, on a
          phone's sideways card as on a computer's, and the Tab key meets them in that order. */}
      <a className="product-card__link" href={href}>
        {children}
      </a>
      {colours.length > 1 ? (
        <div
          className="card-gallery__dots"
          role="group"
          aria-label={ru ? RU_CARD_WORDS.colours(productName) : `${productName} colours`}
          onPointerEnter={engage}
          onFocus={engage}
        >
          <span className="card-gallery__colour" aria-live="polite">
            {showing?.name}
          </span>
          {/* One unbreakable group, so a long colour name moves ALL the dots down together
              rather than stranding the last one on a row of its own (site.css). */}
          <span className="card-gallery__pick">
            {colours.map((colour, slide) => (
              <button
                key={colour.slug}
                type="button"
                className="card-gallery__dot"
                aria-label={ru ? RU_CARD_WORDS.show(colour.name) : `Show ${colour.name}`}
                aria-pressed={slide === active}
                // One Tab stop for all the dots: the chosen one (dotKeyTarget, lib/cardGallery.ts).
                tabIndex={slide === active ? 0 : -1}
                onClick={(event) => show(slide, event.currentTarget)}
                onKeyDown={(event) => {
                  const to = dotKeyTarget(event.key, slide, colours.length)
                  if (to === null) return
                  event.preventDefault()
                  const dot = event.currentTarget.parentElement?.children[to]
                  show(to, dot ?? event.currentTarget)
                  if (dot instanceof HTMLElement) dot.focus()
                }}
                // The colour itself, read by `.card-gallery__dot::before`; none, an empty ring.
                style={colour.swatch ? ({ '--swatch': colour.swatch } as CSSProperties) : undefined}
              />
            ))}
          </span>
        </div>
      ) : null}
      {quotable && quote && showing ? (
        <button
          type="button"
          className="product-card__ask"
          disabled={full}
          onClick={() => toggleQuote(pair)}
        >
          <span>
            {picked
              ? ru
                ? RU_CARD_WORDS.picked
                : 'In your quote'
              : full
                ? ru
                  ? RU_CARD_WORDS.full(MAX_QUOTE_GARMENTS)
                  : `Your quote is full (${MAX_QUOTE_GARMENTS})`
                : ru
                  ? RU_CARD_WORDS.pick
                  : 'Add to quote'}
            <span className="visually-hidden">
              : {garmentColour(productName, showing.name, ru, garmentType)}
            </span>
          </span>
          <span aria-hidden="true">{picked ? '✓' : full ? '' : '+'}</span>
        </button>
      ) : (
        // Also what /products shows until its scripts run, and without them.
        <a className="product-card__ask" href={askHref}>
          <span>
            {ru
              ? RU_CARD_WORDS.ask
              : isBall(garmentType)
                ? 'Ask about this product'
                : 'Ask about this garment'}
          </span>
          <span aria-hidden="true">&rarr;</span>
        </a>
      )}
    </>
  )
}
