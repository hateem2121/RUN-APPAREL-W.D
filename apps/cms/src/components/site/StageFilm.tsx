'use client'
import { useEffect, useRef, useState } from 'react'
import type { FactoryPhoto } from '../../lib/factoryPhotos'
import {
  FILM_FRAME,
  type FilmName,
  filmMayAutoplay,
  filmSources,
  filmStillSrc,
  filmStillSrcSet,
} from '../../lib/productsFilm'

/**
 * A factory page stage's film (owner, 2026-12-09, "Factory page instead"): the embroidery film in
 * place of the embroidery photo, in that photo's own 4:5 frame.
 *
 * ⚠️ THE SAME RULES AS THE /products FILM (`ProductsFilm.tsx`, whose comments give the reasons):
 * the still is the picture until the film can play; no `<video>` exists until the film may play,
 * the page has loaded and the frame is on screen; it pauses off screen or in a hidden tab; never
 * under reduced motion, on Data Saver, on 2G or under automation (`filmMayAutoplay`); a refused
 * play() leaves the still. The logic is a copy, not shared, so the /products page's code (and the
 * date `pageDates.ts` keeps for its words) did not move for a page nobody sees change. Change one,
 * change both.
 *
 * The still carries the photo's alt text: before the film plays it IS the picture. The film over it
 * is decoration, hidden from assistive technology, as on /products. Lazy: it is below the fold.
 */
type Want = 'play' | 'pause'

export function StageFilm({
  name,
  photo,
  sizes,
}: {
  name: FilmName
  photo: FactoryPhoto
  sizes: string
}) {
  const frameRef = useRef<HTMLSpanElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [want, setWant] = useState<Want | null>(null)
  const [mounted, setMounted] = useState(false)
  const [tick, setTick] = useState(0)
  const seen = useRef({ loaded: false, onScreen: false })

  useEffect(() => {
    const connection = (
      navigator as { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    setWant(
      filmMayAutoplay({
        reducedMotion: reduced.matches,
        saveData: connection?.saveData === true,
        effectiveType: connection?.effectiveType,
        webdriver: navigator.webdriver === true,
      })
        ? 'play'
        : 'pause',
    )
    const onMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) setWant('pause')
    }
    reduced.addEventListener('change', onMotionChange)
    return () => reduced.removeEventListener('change', onMotionChange)
  }, [])

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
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
    observer.observe(frame)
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
    video.muted = true
    Promise.resolve(video.play()).catch((error: unknown) => {
      if ((error as { name?: string } | null)?.name !== 'AbortError') setWant('pause')
    })
  }, [want, mounted, tick])

  return (
    <figure className="photo-figure">
      <span
        className="photo-figure__frame photo-figure__frame--single photo-figure__frame--film"
        ref={frameRef}
      >
        <picture>
          <source type="image/avif" srcSet={filmStillSrcSet('avif', name)} sizes={sizes} />
          <img
            className="photo-figure__img"
            src={filmStillSrc(720, 'webp', name)}
            srcSet={filmStillSrcSet('webp', name)}
            sizes={sizes}
            width={FILM_FRAME.width}
            height={FILM_FRAME.height}
            alt={photo.alt}
            loading="lazy"
            decoding="async"
          />
        </picture>
        {mounted ? (
          <video
            ref={videoRef}
            className="photo-figure__img photo-figure__film"
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden="true"
            tabIndex={-1}
            width={FILM_FRAME.width}
            height={FILM_FRAME.height}
          >
            {filmSources(name).map((source) => (
              <source key={source.src} src={source.src} type={source.type} />
            ))}
          </video>
        ) : null}
      </span>
    </figure>
  )
}
