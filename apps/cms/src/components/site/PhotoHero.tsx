import type { CSSProperties, ReactNode } from 'react'

/** One `<source>` of the hero's `<picture>`: a phone cut, or an AVIF twin. */
export type PhotoHeroSource = {
  type?: 'image/avif'
  media?: string
  srcSet: string
  width: number
  height: number
}

/** The hero's `<img>`: the fallback file, every width, and the photo's own words. */
export type PhotoHeroImage = {
  src: string
  srcSet: string
  width: number
  height: number
  alt: string
  /** Which part of the photo stays in view when the hero cuts it (`object-position`, in %). */
  focus?: readonly [x: number, y: number]
}

/**
 * A page that opens the way home, contact and about do: the photo behind the whole hero, under
 * the ink wash, and the words over it (`.site-hero--photo` in site.css, which also sets the hero in
 * the dark scheme in both themes and says why its wash is at least 80% ink).
 *
 * The look-and-feel audit of 28 November 2026 measured /inside-the-factory's photo as a 590 x 737
 * card covering 31% of its hero. The owner: "the image must always be in the full background like
 * at homepage"; the same day he chose that /careers, /press and /community follow. So the four share
 * this, and the card (`.split-hero`) is gone.
 *
 * ⚠️ THE HERO'S HEIGHT IS STILL ITS WORDS. The photo is absolutely placed (`.site-hero__photo`), so
 * it fills the hero without sizing it and nothing moves when it lands; the width and height on the
 * `<img>` and each `<source>` are only its shape.
 *
 * ⚠️ THE PAGE'S LARGEST PAINT: eager, `fetchPriority="high"` on the `<img>`, inside `<picture>`, so
 * React adds no `<link rel=preload>` (`e2e/perfBudgets.spec.ts` allows one hint per page).
 * A server component: complete with scripting off.
 */
export function PhotoHero({
  sources,
  image,
  children,
}: {
  sources: readonly PhotoHeroSource[]
  image: PhotoHeroImage
  children: ReactNode
}) {
  const position = image.focus
    ? ({ objectPosition: `${image.focus[0]}% ${image.focus[1]}%` } as CSSProperties)
    : undefined
  return (
    <section className="site-hero site-hero--photo">
      <picture className="site-hero__photo">
        {sources.map((source) => (
          <source
            key={`${source.media ?? 'all'} ${source.type ?? 'webp'}`}
            type={source.type}
            media={source.media}
            srcSet={source.srcSet}
            sizes="100vw"
            width={source.width}
            height={source.height}
          />
        ))}
        {/* A plain <img>: no `sharp` on Workers, so next/image cannot resize; the files are pre-built, picked by srcSet. */}
        <img
          className="site-hero__img"
          src={image.src}
          srcSet={image.srcSet}
          sizes="100vw"
          width={image.width}
          height={image.height}
          alt={image.alt}
          style={position}
          loading="eager"
          fetchPriority="high"
          decoding="async"
        />
      </picture>
      <div className="blueprint site-hero__grid" aria-hidden="true" />
      <div className="site-container">{children}</div>
    </section>
  )
}
