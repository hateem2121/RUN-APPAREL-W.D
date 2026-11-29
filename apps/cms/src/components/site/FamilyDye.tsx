'use client'

import { containedBox, type DyeRun, playDye, readDyeTiming } from '@run-apparel/shared'
import { useEffect } from 'react'

/**
 * №02's cards turn colour with the dye (owner, 2026-10-26: one dye everywhere a garment changes
 * colour; packages/shared/src/dyePlayer.ts). A card opens in CSS alone (site.css, D44): from 1440px
 * with a pointer that can hover, a hovered or keyboard-focused card shows its garment's other colour.
 * Until then the two pictures cross-faded, the double image the owner turned down for №03 on
 * 2026-10-19. This lays the picture that is going over the one that is coming and soaks it away from
 * the opened colour's dot: the full dye as a card opens, the short one as it closes. Without
 * scripting, or under reduced motion, the cross-fade is what a visitor sees, as before.
 */
const OPENS = '(min-width: 1440px) and (hover: hover) and (pointer: fine)'

/** The longest the going picture is held over a coming one still loading. */
const HOLD_MS = 1500

/** Settles once `picture` has loaded, or after `HOLD_MS`. */
function loaded(picture: HTMLImageElement): Promise<void> {
  return new Promise((done) => {
    const started = performance.now()
    const look = () => {
      if ((picture.complete && picture.naturalWidth > 0) || performance.now() - started > HOLD_MS) {
        done()
      } else {
        requestAnimationFrame(look)
      }
    }
    look()
  })
}

/** Lays `layer` exactly over the rectangle `picture` is drawn in; false if it has no size yet. */
function layOver(layer: HTMLCanvasElement, picture: HTMLImageElement): boolean {
  const style = getComputedStyle(picture)
  const drawn = containedBox(
    { width: picture.offsetWidth, height: picture.offsetHeight },
    {
      top: Number.parseFloat(style.paddingTop) || 0,
      right: Number.parseFloat(style.paddingRight) || 0,
      bottom: Number.parseFloat(style.paddingBottom) || 0,
      left: Number.parseFloat(style.paddingLeft) || 0,
    },
    { width: picture.naturalWidth, height: picture.naturalHeight },
  )
  if (!drawn) return false
  Object.assign(layer.style, {
    left: `${picture.offsetLeft + drawn.x}px`,
    top: `${picture.offsetTop + drawn.y}px`,
    width: `${drawn.width}px`,
    height: `${drawn.height}px`,
  })
  return true
}

/** A still copy of `picture` as it is drawn now, at its own size, so its `src` can change under the dye. */
function stillOf(picture: HTMLImageElement): HTMLCanvasElement | null {
  if (!picture.complete || !picture.naturalWidth) return null
  const copy = document.createElement('canvas')
  copy.width = picture.naturalWidth
  copy.height = picture.naturalHeight
  const context = copy.getContext('2d')
  if (!context) return null
  context.drawImage(picture, 0, 0)
  return copy
}

/** The centre of `from`, in px from the top-left of `layer`. */
function pointFrom(from: Element, layer: Element): { x: number; y: number } {
  const pressed = from.getBoundingClientRect()
  const box = layer.getBoundingClientRect()
  return {
    x: pressed.left + pressed.width / 2 - box.left,
    y: pressed.top + pressed.height / 2 - box.top,
  }
}

/**
 * ⚠️ A DOT OR AN ARROW KEY TURNS THE OPENED CARD'S GARMENT TO ITS COLOUR (audit of 28 Nov 2026; the
 * owner: visitors "must be able to change the colours of product"). The opened picture is copied as it
 * stands, laid over itself on the dye layer, given the chosen colour's picture underneath, and the
 * copy soaks away from the pressed dot: the dye /products and №03 already use. A render beside a poster
 * changes at once instead (two framings would show both garments mid-dye, as CardGallery.tsx found),
 * and so does every change under reduced motion, where `playDye` draws nothing. The card keeps the
 * chosen colour while the page is open: it closes on its first colour and reopens on the chosen one.
 */
function pick(
  card: HTMLElement,
  dot: HTMLButtonElement,
  runs: Map<HTMLElement, DyeRun>,
  row: boolean,
) {
  if (dot.disabled || dot.getAttribute('aria-pressed') === 'true' || !dot.dataset.src) return
  // The row's opened card shows its second picture; a phone's sideways card, its first.
  const picture = card.querySelector<HTMLImageElement>(
    row ? '.family-card__img--open' : '.family-card__img:not(.family-card__img--open)',
  )
  const layer = card.querySelector<HTMLCanvasElement>('.family-card__media > .dye-layer')
  if (!picture) return
  const was = card.querySelector<HTMLButtonElement>('.family-card__dot[aria-pressed="true"]')
  runs.get(card)?.cancel()
  runs.delete(card)
  const still = was?.dataset.kind === dot.dataset.kind ? stillOf(picture) : null
  const laid = Boolean(layer && still && layOver(layer, picture))
  for (const each of card.querySelectorAll('.family-card__dot')) {
    each.setAttribute('aria-pressed', String(each === dot))
  }
  const name = card.querySelector('.family-card__colour-name')
  if (name && dot.dataset.name) name.textContent = dot.dataset.name
  picture.srcset = dot.dataset.srcset ?? ''
  picture.src = dot.dataset.src
  picture.loading = 'eager'
  if (!layer || !still || !laid) return
  runs.set(
    card,
    playDye({
      layer,
      old: still,
      point: pointFrom(dot, layer),
      swatch: dot.style.getPropertyValue('--swatch') || null,
      kind: 'full',
      timing: readDyeTiming((token) => getComputedStyle(layer).getPropertyValue(token)),
      after: loaded(picture),
    }),
  )
}

/**
 * ⚠️ WHICH DOT IS PRESSED DEPENDS ON THE LAYOUT (owner, 28 Nov 2026: "Phones get tappable dots"). The
 * row's opened card shows the colour the server marked (`FAMILY_OPEN_COLOUR`); a phone's sideways
 * card shows the garment's FIRST colour, so there the first dot is pressed. Each card is put back to
 * the server's pictures and the layout's own colour whenever the layout changes (a window resized
 * past 1440px), and `data-dots` on the grid lets site.css show the dots on a sideways card only once
 * this has run: without scripting a phone's card stays the one it was, with no dot that does nothing.
 */
function syncToLayout(row: boolean) {
  for (const card of document.querySelectorAll<HTMLElement>('.family-card')) {
    const dots = [...card.querySelectorAll<HTMLButtonElement>('.family-card__dot')]
    if (dots.length === 0) continue
    card.dataset.rowColour ??= String(
      Math.max(
        0,
        dots.findIndex((dot) => dot.getAttribute('aria-pressed') === 'true'),
      ),
    )
    for (const picture of card.querySelectorAll<HTMLImageElement>('.family-card__img')) {
      picture.dataset.serverSrc ??= picture.getAttribute('src') ?? ''
      picture.dataset.serverSrcset ??= picture.getAttribute('srcset') ?? ''
      if (picture.getAttribute('src') !== picture.dataset.serverSrc) {
        picture.srcset = picture.dataset.serverSrcset
        picture.src = picture.dataset.serverSrc
      }
    }
    const shown = row ? Number(card.dataset.rowColour) : 0
    dots.forEach((dot, at) => {
      dot.setAttribute('aria-pressed', String(at === shown))
    })
    const name = card.querySelector('.family-card__colour-name')
    const named = dots[shown]?.dataset.name
    if (name && named) name.textContent = named
  }
  for (const grid of document.querySelectorAll<HTMLElement>('.family-grid')) grid.dataset.dots = ''
}

export function FamilyDye() {
  useEffect(() => {
    const opens = matchMedia(OPENS)
    const runs = new Map<HTMLElement, DyeRun>()
    const done = new AbortController()
    syncToLayout(opens.matches)
    opens.addEventListener(
      'change',
      () => {
        for (const run of runs.values()) run.cancel()
        runs.clear()
        syncToLayout(opens.matches)
      },
      { signal: done.signal },
    )

    const play = (card: HTMLElement, opening: boolean) => {
      runs.get(card)?.cancel()
      runs.delete(card)
      if (!opens.matches || card.hasAttribute('data-dismissed')) return
      const first = card.querySelector<HTMLImageElement>(
        '.family-card__img:not(.family-card__img--open)',
      )
      const second = card.querySelector<HTMLImageElement>('.family-card__img--open')
      const layer = card.querySelector<HTMLCanvasElement>('.family-card__media > .dye-layer')
      const going = opening ? first : second
      const coming = opening ? second : first
      if (!layer || !going || !coming || !going.complete || !going.naturalWidth) return
      if (!layOver(layer, going)) return
      // The opened colour's dot: where the dye starts, and its colour for the wet edge.
      const dot = card.querySelector<HTMLElement>('.family-card__dot[aria-pressed="true"]')
      const at = dot?.getBoundingClientRect()
      const box = layer.getBoundingClientRect()
      const point =
        at && at.width > 0
          ? { x: at.left + at.width / 2 - box.left, y: at.top + at.height / 2 - box.top }
          : null
      runs.set(
        card,
        playDye({
          layer,
          old: going,
          point,
          swatch: opening ? dot?.style.getPropertyValue('--swatch') || null : null,
          kind: opening ? 'full' : 'short',
          timing: readDyeTiming((token) => getComputedStyle(layer).getPropertyValue(token)),
          after: loaded(coming),
        }),
      )
    }

    /*
     * ⚠️ THE PICTURES' OWN CROSS-FADE IS SWITCHED OFF WHERE THE DYE RUNS (whole-branch review,
     * 2026-10-26). site.css fades the two pictures over --settle as a card opens, and under a dye of
     * about 400 ms the soaked region showed both garments at once: the double image the dye replaces.
     * Inline, so a page without this script keeps the cross-fade.
     */
    const pictures = [...document.querySelectorAll<HTMLElement>('.family-card .family-card__img')]
    for (const picture of pictures) picture.style.transition = 'none'
    for (const card of document.querySelectorAll<HTMLElement>('.family-card')) {
      const options = { signal: done.signal }
      card.addEventListener('pointerenter', () => play(card, true), options)
      card.addEventListener('pointerleave', () => play(card, false), options)
      card.addEventListener(
        'focusin',
        (event) => {
          if ((event.target as Element).matches('.family-card__link:focus-visible'))
            play(card, true)
        },
        options,
      )
      // A dot's press changes the colour, and never reaches the card's link under it.
      card.addEventListener(
        'click',
        (event) => {
          const dot = (event.target as Element).closest<HTMLButtonElement>('.family-card__dot')
          if (!dot) return
          event.preventDefault()
          pick(card, dot, runs, opens.matches)
        },
        options,
      )
      // The arrow keys from the card's link: the next or previous colour with a picture, round.
      card.addEventListener(
        'keydown',
        (event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
          if (!(event.target as Element).matches('.family-card__link')) return
          const box = card.querySelector<HTMLElement>('.family-card__colour')
          if (!box || getComputedStyle(box).display === 'none') return
          const dots = [...card.querySelectorAll<HTMLButtonElement>('.family-card__dot')].filter(
            (dot) => !dot.disabled,
          )
          if (dots.length < 2) return
          event.preventDefault()
          const now = dots.findIndex((dot) => dot.getAttribute('aria-pressed') === 'true')
          const by = event.key === 'ArrowRight' ? 1 : -1
          const next = dots[(Math.max(now, 0) + by + dots.length) % dots.length]
          if (next) pick(card, next, runs, opens.matches)
        },
        options,
      )
      card.addEventListener(
        'focusout',
        (event) => {
          if ((event.target as Element).matches('.family-card__link')) play(card, false)
        },
        options,
      )
    }
    return () => {
      done.abort()
      for (const grid of document.querySelectorAll<HTMLElement>('.family-grid')) {
        delete grid.dataset.dots
      }
      for (const picture of pictures) picture.style.transition = ''
      for (const run of runs.values()) run.cancel()
    }
  }, [])
  return null
}
