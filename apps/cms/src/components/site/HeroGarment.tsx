'use client'

import { lazy, Suspense, useEffect, useState } from 'react'
import type { LiveModel } from '../../lib/projectPublic'

/** The home page's live garment, fetched only once the visitor has moved (see below). */
const LiveGarment = lazy(() =>
  import('./LiveGarment').then((module) => ({ default: module.LiveGarment })),
)

/**
 * What counts as the visitor's first movement: a pointer moving or pressing, a wheel, a scroll, a
 * key, a touch. Read on `window`, passive, once.
 */
export const WAKE_EVENTS = [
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
 * ⚠️ THE 3D STARTS AT THE VISITOR'S FIRST MOVEMENT, NOT AT LOAD (the owner's choice, 28 Nov 2026).
 * These pages scored 100 in Lighthouse and the garment page with live 3D scores 67; the cost is the
 * model and its decoding (fix-garment-pages, same day: blocking the GLB alone took that page from
 * 67 to 90). Until a pointer moves, a wheel turns, the page scrolls, a key is pressed or a finger
 * touches, not one byte of the 3D is fetched: neither `LiveGarment`'s own script (it is loaded
 * with `lazy`, so a phone that never moves pays nothing for it) nor model-viewer, nor the model.
 * On a computer a mouse moves within the first second, so the garment turns almost at once.
 * Lighthouse never moves, so it measures the page a reader gets, not the 3D; the report of
 * 28 Nov 2026 says so in plain words.
 *
 * Everything else is `LiveGarment`'s, unchanged: a data-saving or 2G connection gets a "Turn it in
 * 3D" button instead of a download, reduced motion never turns it by itself, the first touch stops
 * the turning, a click switches zoom on.
 */
/**
 * Coarse-pointer settle window before scheduling an idle 3D boot (ms). Keeps `setAwake(true)` and
 * the `@google/model-viewer` import out of active `touchstart`/`pointerdown`/`click` frames and
 * waits for momentum scroll to settle before booting WebGL.
 */
const COARSE_SETTLE_MS = 200

export function HeroGarment({ model, label }: { model: LiveModel; label: string }) {
  const [awake, setAwake] = useState(false)
  useEffect(() => {
    const coarse =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
    if (!coarse) {
      const wake = () => {
        setAwake(true)
        for (const name of WAKE_EVENTS) window.removeEventListener(name, wake)
      }
      for (const name of WAKE_EVENTS) window.addEventListener(name, wake, { passive: true })
      return () => {
        for (const name of WAKE_EVENTS) window.removeEventListener(name, wake)
      }
    }

    let settleTimer: ReturnType<typeof setTimeout> | null = null
    let idleId: number | null = null
    let settled = false

    const clearScheduled = () => {
      if (settleTimer !== null) {
        clearTimeout(settleTimer)
        settleTimer = null
      }
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId)
        idleId = null
      }
    }

    const cleanup = () => {
      clearScheduled()
      for (const name of WAKE_EVENTS) window.removeEventListener(name, onActivity)
    }

    const scheduleIdleWake = () => {
      if (settled) return
      clearScheduled()
      settleTimer = setTimeout(() => {
        settleTimer = null
        const run = () => {
          idleId = null
          if (settled) return
          settled = true
          cleanup()
          setAwake(true)
        }
        if (typeof window.requestIdleCallback === 'function') {
          idleId = window.requestIdleCallback(run, { timeout: 1000 })
        } else {
          run()
        }
      }, COARSE_SETTLE_MS)
    }

    const onActivity = (event: Event) => {
      // Remove non-scroll listeners after the first touch/input so we only debounce further scroll.
      if (event.type !== 'scroll') {
        for (const name of WAKE_EVENTS) {
          if (name !== 'scroll') window.removeEventListener(name, onActivity)
        }
      }
      scheduleIdleWake()
    }

    for (const name of WAKE_EVENTS) window.addEventListener(name, onActivity, { passive: true })
    return () => {
      settled = true
      cleanup()
    }
  }, [])
  return (
    <div className="hero-garment" data-hero-garment={awake ? 'awake' : 'waiting'}>
      {awake ? (
        <Suspense fallback={null}>
          <LiveGarment model={model} label={label} />
        </Suspense>
      ) : null}
    </div>
  )
}
