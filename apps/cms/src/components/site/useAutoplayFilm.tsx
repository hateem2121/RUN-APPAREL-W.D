'use client'
import { isMotionReduced, subscribeMotion } from '@run-apparel/shared'
import { useEffect, useRef, useState } from 'react'
import { filmMayAutoplay } from '../../lib/productsFilm'

type Want = 'play' | 'pause'

/**
 * Shared autoplay controller for silent background films (`ProductsFilm.tsx`, `StageFilm.tsx`).
 *
 * Keeps `<video>` unmounted until the film is wanted (`filmMayAutoplay`), the page has finished
 * loading, the container is intersecting the viewport, and the tab is visible. Pauses off screen,
 * in a hidden tab, or the moment reduced motion is switched on; ignores `AbortError` from rapid
 * scroll transitions and falls back to the still on any other `play()` rejection.
 */
export function useAutoplayFilm<T extends HTMLElement>() {
  const containerRef = useRef<T>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  // null until the script has run: then there is no video, exactly as with scripting off.
  const [want, setWant] = useState<Want | null>(null)
  const [mounted, setMounted] = useState(false)
  const [tick, setTick] = useState(0)
  const seen = useRef({ loaded: false, onScreen: false })

  useEffect(() => {
    const connection = (
      navigator as { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection
    const computeWant = (reducedMotion: boolean): Want =>
      filmMayAutoplay({
        reducedMotion,
        saveData: connection?.saveData === true,
        effectiveType: connection?.effectiveType,
        webdriver: navigator.webdriver === true,
      })
        ? 'play'
        : 'pause'
    setWant(computeWant(isMotionReduced()))
    return subscribeMotion((reducedMotion) => {
      setWant(computeWant(reducedMotion))
    })
  }, [])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const recheck = () => setTick((count) => count + 1)
    const onLoad = () => {
      seen.current.loaded = true
      recheck()
    }
    if (document.readyState === 'complete') seen.current.loaded = true
    else window.addEventListener('load', onLoad, { once: true })
    const observer = new IntersectionObserver(([entry]) => {
      seen.current.onScreen = entry?.isIntersecting === true
      recheck()
    })
    observer.observe(container)
    document.addEventListener('visibilitychange', recheck)
    return () => {
      window.removeEventListener('load', onLoad)
      observer.disconnect()
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [])

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tick` is the signal that the page loaded, scrolled or was hidden; the values it stands for live in `seen`.
  useEffect(() => {
    const { loaded, onScreen } = seen.current
    const playing = want === 'play' && loaded && onScreen && document.visibilityState === 'visible'
    if (playing && !mounted) {
      setMounted(true)
      return
    }
    const video = videoRef.current
    if (!video) return
    if (!playing) {
      video.pause()
      return
    }
    // Muted is what lets a browser start a film by itself; set as a property, before play().
    video.muted = true
    // Promise.resolve: a browser whose play() returns nothing (the class of Sentry VIEWER-N, #432)
    // would throw on `.catch` here, inside an effect.
    Promise.resolve(video.play()).catch((error: unknown) => {
      if ((error as { name?: string } | null)?.name !== 'AbortError') setWant('pause')
    })
  }, [want, mounted, tick])

  /** The visitor's own button, for a film that is content: it may also start one the rules left still. */
  const toggle = () => setWant((now) => (now === 'play' ? 'pause' : 'play'))

  return { containerRef, videoRef, mounted, wanted: want === 'play', toggle }
}
