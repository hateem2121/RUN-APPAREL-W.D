'use client'

import { Dialog } from '@base-ui/react/dialog'
import { useCallback, useEffect, useRef, useState } from 'react'
import { REST_FRAMES } from '../../lib/cardGallery'
import {
  afterSlideRest,
  counterText,
  indexFromScroll,
  photosToLoad,
  stepIndex,
  viewerTitle,
} from '../../lib/photoViewer'
import { RU_PHOTO_VIEWER } from '../../lib/i18n/islandWords'
import { useLocale } from '../../lib/i18n/uiClient'

/** One gallery photo as the viewer draws it; the page builds these from `factoryPhotos.ts`. */
export type ViewerPhoto = {
  readonly src: string
  readonly srcSet: string
  readonly width: number
  readonly height: number
  readonly alt: string
}

/**
 * The factory gallery's photo viewer (the about-factory build, 2026-10-09).
 *
 * ⚠️ THE GALLERY WORKS WITHOUT THIS. Each photo is a plain link to its largest file
 * (`a[data-gallery-index]`, FactoryPage.tsx), the site's rule for islands. Once this mounts it
 * listens for a press on those links and opens the same photo here instead. It does not wait
 * for motion: it is a control, not an animation, so it works under reduced motion and under
 * automation alike; only the strip's slide is instant under reduced motion.
 *
 * Built on base-ui's Dialog (docs/DECISION-UI-LIBRARIES.md), as the garment pages' HD picture is:
 * Escape, the focus trap and the page's scroll lock are base-ui's. ⚠️ NOT ALSO `holdPage`: the
 * site's smooth scroll already asks `pageHeld()`, which reads base-ui's own lock
 * (packages/shared/src/pageHold.ts), and a second lock that restores its own "before" can leave the
 * page held after the viewer closes. `e2e/aboutFactory.spec.ts` proves the page behind stays still.
 * ⚠️ base-ui 1.8.0 sets no `aria-modal`; the same spec proves Tab cannot leave the viewer and the
 * page behind is out of the accessibility tree.
 *
 * Swiping is the browser's own: the photos sit in a scroll-snap strip, so a finger moves them
 * before or without any script, and never fights the page's vertical scroll.
 */
export function FactoryPhotoViewer({ photos }: { photos: readonly ViewerPhoto[] }) {
  // Russian section (2026-11-15): the page's language from its address, no words as props.
  const locale = useLocale()
  const ru = locale === 'ru'
  const count = photos.length
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const opener = useRef<HTMLElement | null>(null)
  // State, not a ref: base-ui's Portal mounts the strip a render later (HdImageDialog.tsx says why).
  const [strip, setStrip] = useState<HTMLDivElement | null>(null)
  const startAt = useRef(0)

  useEffect(() => {
    const onPress = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(
        'a[data-gallery-index]',
      )
      if (!link) return
      const at = Number(link.dataset.galleryIndex)
      if (!Number.isInteger(at) || at < 0 || at >= count) return
      event.preventDefault()
      opener.current = link
      startAt.current = at
      setIndex(at)
      setOpen(true)
    }
    document.addEventListener('click', onPress)
    return () => document.removeEventListener('click', onPress)
  }, [count])

  /*
   * ⚠️ THE PHOTO A SLIDE IS GOING TO. A key or button slides the strip smoothly, and the slide's
   * own scroll events read the photo it is passing: for half the slide the counter said the photo
   * being left ("3 / 8", "4 / 8", "3 / 8"), a second press in that moment stepped from the wrong
   * photo, and a screen reader heard the count bounce (PR #154's WebKit job, 2026-10-09). So the
   * scroll is ignored until the strip arrives — or until the visitor takes over with a finger, a
   * wheel or a pointer. Not `scrollend`: Baseline only since December 2025 (MDN), older iPhones lack it.
   */
  const heading = useRef<number | null>(null)

  /*
   * ⚠️ AND THE SLIDE CAN BE CANCELLED. Waiting for the strip to arrive trusted it to arrive: Firefox
   * 157 put it back on the photo it was leaving mid-slide (`afterSlideRest` says why), and the
   * counter said the next photo for good. So the viewer watches each slide it starts until the
   * strip stands still for `REST_FRAMES` frames (the products strip's rest signal, CardGallery.tsx:
   * frames, not a timer, and not `scrollend`, as above), then lets `afterSlideRest` decide. It stops
   * once the slide is no longer ours: arrived (`onScroll` cleared `heading`), another press, or the
   * visitor taking over.
   */
  const watcher = useRef(0)
  useEffect(() => () => cancelAnimationFrame(watcher.current), [])
  // Opened on a photo: put the strip there at once, without a slide. And a strip that closes or
  // opens is a new strip, so no slide of the old one carries over: a watcher that outlived an
  // Escape came to rest on the closed strip and set the counter of the viewer opened next (review,
  // 12 Oct 2026), and a stale `heading` made that opening ignore its own strip.
  useEffect(() => {
    cancelAnimationFrame(watcher.current)
    heading.current = null
    if (!strip) return
    strip.scrollTo({ left: startAt.current * strip.clientWidth, behavior: 'instant' })
  }, [strip])

  const slide = useCallback(
    (next: number, retried: boolean) => {
      if (!strip) return
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
      const left = next * strip.clientWidth
      heading.current = Math.abs(strip.scrollLeft - left) < 2 ? null : next
      strip.scrollTo({ left, behavior: reduce ? 'instant' : 'smooth' })
      cancelAnimationFrame(watcher.current)
      if (heading.current === null) return
      const from = strip.scrollLeft
      let last = from
      let moved = false
      let still = 0
      const tick = () => {
        if (heading.current !== next) return
        moved ||= strip.scrollLeft !== from
        still = strip.scrollLeft === last ? still + 1 : 0
        last = strip.scrollLeft
        // A slide the browser has not started yet is not a rest: wait longer until it has moved.
        if (still < (moved ? REST_FRAMES : REST_FRAMES * 5)) {
          watcher.current = requestAnimationFrame(tick)
          return
        }
        const rest = afterSlideRest(next, strip.scrollLeft, strip.clientWidth, count, retried)
        if (rest.retry) {
          slide(next, true)
          return
        }
        heading.current = null
        setIndex(rest.index)
        // Given up, the strip can still rest off the photo it shows: Chromium 156 left it 8px off
        // after a cancelled slide (2026-10-12), as it strands the products strip (cardGallery.ts,
        // `restingTarget`). An instant move onto that photo, which no slide can cancel.
        const onPhoto = rest.index * strip.clientWidth
        if (Math.abs(strip.scrollLeft - onPhoto) > 1) {
          strip.scrollTo({ left: onPhoto, behavior: 'instant' })
        }
      }
      watcher.current = requestAnimationFrame(tick)
    },
    [strip, count],
  )

  // The photo the viewer shows or is going to, for a key heard between renders.
  const indexNow = useRef(index)
  indexNow.current = index

  const goTo = useCallback(
    (next: number) => {
      if (!strip) return
      slide(next, false)
      indexNow.current = next
      setIndex(next)
    },
    [slide, strip],
  )

  /*
   * ⚠️ THE ARROWS ARE HEARD ON THE DOCUMENT, NOT ONLY IN THE VIEWER (2026-10-26). base-ui moves focus
   * into the viewer a moment after it opens (`initialFocus` says where, not when), and a key pressed
   * in that moment went to the photo link behind, so the viewer never heard it: main's run
   * 40319113023 (WebKit, "3 / 8" where "4 / 8" was due, on both tries), and in 2 of 6 recorded runs in
   * CI's image the key's target was the gallery link, not the viewer. While the viewer is open nothing
   * else on the page takes the arrows, so it listens for them wherever they land.
   * ⚠️ ON THE WAY DOWN (capture), NOT ON THE WAY UP: a key pressed inside the viewer never bubbles
   * back to the document (recorded in CI's WebKit: the window's capture listener heard it, its bubble
   * listener did not), so a bubbling listener stepped nothing once focus had arrived.
   */
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
      if (step === 0) return
      event.preventDefault()
      goTo(stepIndex(indexNow.current, step, count))
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open, goTo, count])

  const onScroll = () => {
    if (!strip) return
    if (heading.current !== null) {
      if (Math.abs(strip.scrollLeft - heading.current * strip.clientWidth) >= 2) return
      heading.current = null
    }
    setIndex(indexFromScroll(strip.scrollLeft, strip.clientWidth, count))
  }

  const takeOver = () => {
    heading.current = null
  }

  if (count === 0) return null
  const load = photosToLoad(index, count)

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Backdrop className="photo-viewer__backdrop" />
        <Dialog.Popup className="photo-viewer" finalFocus={() => opener.current}>
          <div className="photo-viewer__bar">
            <Dialog.Title className="visually-hidden">
              {viewerTitle(index, count, locale)}
            </Dialog.Title>
            <p className="photo-viewer__count" aria-live="polite">
              {counterText(index, count)}
            </p>
            <Dialog.Close
              className="photo-viewer__button"
              aria-label={ru ? RU_PHOTO_VIEWER.close : 'Close the photo'}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path
                  d="M3 3l10 10M13 3L3 13"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </svg>
            </Dialog.Close>
          </div>
          <Dialog.Description className="visually-hidden">
            {ru
              ? RU_PHOTO_VIEWER.description
              : 'Swipe, or use the left and right arrow keys or the buttons, to see the other photos.'}
          </Dialog.Description>
          {/* A scroll area a keyboard can reach and a screen reader can name (axe:
              scrollable-region-focusable, found with the viewer open, 2026-10-09). */}
          <div
            className="photo-viewer__strip"
            ref={setStrip}
            onScroll={onScroll}
            onPointerDown={takeOver}
            onTouchStart={takeOver}
            onWheel={takeOver}
            role="group"
            aria-label={ru ? RU_PHOTO_VIEWER.photos : 'Factory photos'}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll area must take focus so a keyboard can scroll it (WCAG 2.1.1)
            tabIndex={0}
          >
            {photos.map((photo, at) => (
              <div className="photo-viewer__slide" key={photo.src}>
                {load.has(at) ? (
                  // biome-ignore lint/performance/noImgElement: pre-built files picked by srcSet, as every factory photo (FactoryFigure.tsx says why)
                  <img
                    className="photo-viewer__img"
                    src={photo.src}
                    srcSet={photo.srcSet}
                    sizes="100vw"
                    width={photo.width}
                    height={photo.height}
                    alt={photo.alt}
                    decoding="async"
                  />
                ) : null}
              </div>
            ))}
          </div>
          <div className="photo-viewer__steps">
            <button
              type="button"
              className="photo-viewer__button"
              aria-label={ru ? RU_PHOTO_VIEWER.previous : 'Previous photo'}
              onClick={() => goTo(stepIndex(index, -1, count))}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
            <button
              type="button"
              className="photo-viewer__button"
              aria-label={ru ? RU_PHOTO_VIEWER.next : 'Next photo'}
              onClick={() => goTo(stepIndex(index, 1, count))}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
