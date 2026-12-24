'use client'
import type { FactoryPhoto } from '../../lib/factoryPhotos'
import {
  FILM_FRAME,
  type FilmName,
  filmSources,
  filmStillSrc,
  filmStillSrcSet,
} from '../../lib/productsFilm'
import { useAutoplayFilm } from './useAutoplayFilm'

/**
 * A factory page stage's film (owner, 2026-12-09, "Factory page instead"): the embroidery film in
 * place of the embroidery photo, in that photo's own 4:5 frame.
 *
 * ⚠️ THE SAME RULES AS THE /products FILM (`ProductsFilm.tsx`, whose comments give the reasons):
 * the still is the picture until the film can play; no `<video>` exists until the film may play,
 * the page has loaded and the frame is on screen; it pauses off screen or in a hidden tab; never
 * under reduced motion, on Data Saver, on 2G or under automation (`filmMayAutoplay`); a refused
 * play() leaves the still. Both components share `useAutoplayFilm` (`useAutoplayFilm.tsx`) so
 * every playback rule stays in sync.
 *
 * The still carries the photo's alt text: before the film plays it IS the picture. The film over it
 * is decoration, hidden from assistive technology, as on /products. Lazy: it is below the fold.
 */
export function StageFilm({
  name,
  photo,
  sizes,
  aiLabel,
}: {
  name: FilmName
  photo: FactoryPhoto
  sizes: string
  /** The film was made by AI (its file says so); the embroidery photo it stands in for was not. */
  aiLabel: string
}) {
  const { containerRef: frameRef, videoRef, mounted } = useAutoplayFilm<HTMLSpanElement>()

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
      <figcaption className="photo-figure__ai">{aiLabel}</figcaption>
    </figure>
  )
}
