'use client'

import { resizedCardImage, SITE_MEDIA_ORIGIN } from '@run-apparel/shared'
import { useAutoplayFilm } from './useAutoplayFilm'

const FILE = `${SITE_MEDIA_ORIGIN}/orbx-2026-12-25-open-light`
/** The files' own codecs (the owner's note of 1 Jan 2027): AV1 10 bit at 1920 x 1080, H.264 at 1280 x 720. */
const SOURCES = [
  { src: `${FILE}-av1.mp4`, type: 'video/mp4; codecs="av01.0.09M.10"' },
  { src: `${FILE}-h264.mp4`, type: 'video/mp4; codecs="avc1.640020"' },
]
const STILL = resizedCardImage(`${FILE}-still.webp`, '(min-width: 900px) 55vw, 90vw')

/**
 * The film under `useAutoplayFilm`'s rules, with a pause: it loops for 14.5 seconds beside other content
 * (WCAG 2.2.2). The button stands under the film, because the company's label is in its upper corner.
 */
export function OpenedBallFilmPlayer({
  alt,
  play,
  pause,
}: {
  alt: string
  play: string
  pause: string
}) {
  const { containerRef, videoRef, mounted, wanted, toggle } = useAutoplayFilm<HTMLDivElement>()
  return (
    <div className="opened-film" ref={containerRef}>
      <div className="opened-film__frame">
        {/* biome-ignore lint/performance/noImgElement: resized at the edge; next/image cannot resize on Workers (PhotoStage.tsx) */}
        <img {...STILL} width={1920} height={1080} alt={alt} loading="lazy" decoding="async" />
        {mounted ? (
          <video
            ref={videoRef}
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden="true"
            tabIndex={-1}
            width={1920}
            height={1080}
          >
            {SOURCES.map((source) => (
              <source key={source.src} {...source} />
            ))}
          </video>
        ) : null}
      </div>
      <button type="button" className="btn btn--ghost opened-film__toggle" onClick={toggle}>
        {wanted ? pause : play}
      </button>
    </div>
  )
}
