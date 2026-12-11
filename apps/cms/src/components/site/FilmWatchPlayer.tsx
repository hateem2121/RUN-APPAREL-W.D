'use client'
import { PRODUCT_FILM_SIZE, PRODUCT_FILM_TYPES, type ProductFilm } from '@run-apparel/shared'
import { useEffect, useRef } from 'react'
import { filmMayAutoplay } from '../../lib/productsFilm'

/**
 * The film on its watch page (`FilmWatchPage.tsx`, owner, 11 Dec 2026).
 *
 * ⚠️ THE SOURCES ARE IN THE SERVER'S HTML, WITH preload="metadata". On the ball's 3D page the film
 * attaches its sources only near the screen, because the 3D model comes first there. Here the film
 * IS the page: a crawler reading the HTML must find a file it can fetch, and a visitor's browser
 * reads the first bytes at once. `filmWatch.test.ts` renders this and fails without both sources.
 *
 * ⚠️ THE BROWSER'S OWN CONTROLS, SO PAUSE NEVER NEEDS A SCRIPT. The film moves by itself for ten
 * seconds and loops, beside other content: WCAG 2.2 SC 2.2.2 asks for a way to pause it, and the
 * controls are there with scripting off too.
 *
 * ⚠️ IT STARTS BY ITSELF ONLY WHERE THE SITE'S OTHER FILMS DO (`filmMayAutoplay`, lib/productsFilm.ts):
 * never under reduced motion, on Data Saver, on a 2G connection, or under automation. No `autoplay`
 * attribute, which would start it before that rule could say no. Reduced motion switched on during
 * the visit stops it, as the /products film does. A refused play() leaves the poster and the controls.
 */
export function FilmWatchPlayer({ film, label }: { film: ProductFilm; label: string }) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    // React writes `muted` as a property, never into the server's HTML; set it before any play().
    video.muted = true
    const connection = (
      navigator as { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const mayPlay = filmMayAutoplay({
      reducedMotion: reduced.matches,
      saveData: connection?.saveData === true,
      effectiveType: connection?.effectiveType,
      webdriver: navigator.webdriver === true,
    })
    // Promise.resolve: a browser whose play() returns nothing (the class of Sentry VIEWER-N, #432).
    if (mayPlay) Promise.resolve(video.play()).catch(() => undefined)
    const onMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) video.pause()
    }
    reduced.addEventListener('change', onMotionChange)
    return () => reduced.removeEventListener('change', onMotionChange)
  }, [])

  return (
    <video
      ref={videoRef}
      className="film-watch__video"
      width={PRODUCT_FILM_SIZE}
      height={PRODUCT_FILM_SIZE}
      poster={film.still}
      controls
      muted
      loop
      playsInline
      preload="metadata"
      aria-label={label}
    >
      <source src={film.av1} type={PRODUCT_FILM_TYPES.av1} />
      <source src={film.h264} type={PRODUCT_FILM_TYPES.h264} />
    </video>
  )
}
