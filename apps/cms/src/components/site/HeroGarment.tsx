'use client'

import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { RU_PROOF_WORDS } from '../../lib/i18n/islandWords'
import { useLocale } from '../../lib/i18n/uiClient'
import type { OpenedModel } from '../../lib/openedBallViews'
import type { LiveModel } from '../../lib/projectPublic'

/** The home page's live garment, fetched only once the visitor has moved (see below). */
const LiveGarment = lazy(() =>
  import('./LiveGarment').then((module) => ({ default: module.LiveGarment })),
)

/**
 * What counts as the visitor's first movement on desktop: a pointer moving or pressing, a wheel,
 * a scroll, a key, a touch. Read on `window`, passive, once. On coarse-pointer mobile viewports,
 * `HeroGarment` does NOT attach these listeners so first touch/scroll never triggers
 * `import('@google/model-viewer')`; instead it renders an explicit tap control.
 */
const WAKE_EVENTS = [
  'pointermove',
  'pointerdown',
  'wheel',
  'scroll',
  'keydown',
  'touchstart',
] as const

/**
 * A buyer page's garment, turning in 3D in the hero (the look-and-feel audit of 28 November 2026;
 * the owner: "it must feel like the garment lives in the hero section").
 *
 * ⚠️ THE STILL IS THE PAGE, AND THIS IS LAID OVER IT. The server draws the family's picture as
 * before (`FamilyHeroPicture`), the page's largest paint; this layer is absolutely placed over that
 * picture's frame (`.hero-garment` in site.css), so nothing on the page moves when the 3D arrives,
 * and every way the 3D can fail (no WebGL, a 404, no JavaScript, automation) leaves the still.
 *
 * ⚠️ THE 3D STARTS AT THE VISITOR'S FIRST MOVEMENT ON DESKTOP, AND ON AN EXPLICIT TAP ON MOBILE.
 * Until a desktop pointer moves, a wheel turns, the page scrolls, or a key is pressed — or a
 * coarse-pointer visitor taps "Turn it in 3D" — not one byte of the 3D is fetched: neither
 * `LiveGarment`'s own script (it is loaded with `lazy`) nor model-viewer, nor the model.
 */
export function HeroGarment({
  model,
  label,
  opened,
}: {
  model: LiveModel
  label: string
  /** A model that opens into its layers instead of turning (`OpenedBallStage.tsx`). */
  opened?: OpenedModel
}) {
  const ru = useLocale() === 'ru'
  const [awake, setAwake] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  const [coarseMobile, setCoarseMobile] = useState(false)

  useEffect(() => {
    const coarse =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
    if (coarse) {
      setCoarseMobile(true)
      return
    }
    const wake = () => {
      setAwake(true)
      for (const name of WAKE_EVENTS) window.removeEventListener(name, wake)
    }
    for (const name of WAKE_EVENTS) window.addEventListener(name, wake, { passive: true })
    return () => {
      for (const name of WAKE_EVENTS) window.removeEventListener(name, wake)
    }
  }, [])

  return (
    <div
      className="hero-garment"
      data-hero-garment={awake ? 'awake' : 'waiting'}
      ref={frame}
      tabIndex={-1}
    >
      {awake ? (
        <Suspense
          fallback={
            coarseMobile ? (
              // No `role="status"`: LiveGarment reads the same words out as it arrives.
              <div className="live-garment__status">
                <span>{ru ? RU_PROOF_WORDS.loading3d : 'Loading 3D…'}</span>
              </div>
            ) : null
          }
        >
          <LiveGarment
            model={model}
            label={label}
            opened={opened}
            autoStartOnMount={coarseMobile}
          />
        </Suspense>
      ) : coarseMobile ? (
        <button
          type="button"
          className="btn btn--ghost live-garment__offer"
          onClick={() => {
            // The button goes; the keyboard's place stays on the frame (as in LiveGarment).
            frame.current?.focus({ preventScroll: true })
            setAwake(true)
          }}
        >
          {ru ? RU_PROOF_WORDS.turnIn3d : 'Turn it in 3D'}
        </button>
      ) : null}
    </div>
  )
}
