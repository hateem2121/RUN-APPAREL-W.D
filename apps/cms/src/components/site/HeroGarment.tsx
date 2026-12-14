'use client'

import { lazy, Suspense, useEffect, useState } from 'react'
import { useLocale } from '../../lib/i18n/uiClient'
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
export const WAKE_EVENTS = [
  'pointermove',
  'pointerdown',
  'wheel',
  'scroll',
  'keydown',
  'touchstart',
] as const

export function HeroGarment({ model, label }: { model: LiveModel; label: string }) {
  const ru = useLocale() === 'ru'
  const [awake, setAwake] = useState(false)
  const [coarseMobile, setCoarseMobile] = useState(false)

  useEffect(() => {
    if (window.matchMedia('(pointer: coarse)').matches) {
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
    <div className="hero-garment" data-hero-garment={awake ? 'awake' : 'waiting'}>
      {awake ? (
        <Suspense fallback={null}>
          <LiveGarment model={model} label={label} autoStartOnMount={coarseMobile} />
        </Suspense>
      ) : coarseMobile ? (
        <button
          type="button"
          className="btn btn--ghost live-garment__offer"
          onClick={() => setAwake(true)}
        >
          {ru ? 'Покрутить в 3D' : 'Turn it in 3D'}
        </button>
      ) : null}
    </div>
  )
}
