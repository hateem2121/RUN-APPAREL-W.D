import type { ViewerMediaAsset } from '@run-apparel/shared'
import { useState } from 'react'
import { russian } from '../lib/locale'
import { words } from '../lib/words'

/** At most one distinct small alternative; never fetch a full render automatically on a bad line. */
export function RecoverablePicture({
  pictures,
  description,
  className,
}: {
  pictures: (ViewerMediaAsset | null)[]
  description: string
  className: string
}) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const [attempt, setAttempt] = useState(0)
  const candidates = pictures
    .filter((picture): picture is ViewerMediaAsset => Boolean(picture))
    .filter((picture, index, all) => all.findIndex((other) => other.url === picture.url) === index)
    .slice(0, 2)
  const picture = candidates.find((candidate) => !failed.has(candidate.url))
  if (!picture)
    return candidates.length ? (
      <div className="stage__picture-recovery">
        <p role="status">{words().pictureFailed}</p>
        <button
          type="button"
          className="stage__retry"
          onClick={(event) => {
            const stage = event.currentTarget.closest<HTMLElement>('.stage__canvas')
            if (stage) {
              stage.tabIndex = -1
              stage.focus({ preventScroll: true })
              stage.addEventListener('blur', () => stage.removeAttribute('tabindex'), {
                once: true,
              })
            }
            setFailed(new Set())
            setAttempt((previous) => previous + 1)
          }}
        >
          {words().tryPictureAgain}
        </button>
      </div>
    ) : null
  return (
    <img
      key={`${picture.url}:${attempt}`}
      className={className}
      src={picture.url}
      // The CMS types the alt in English; a Russian page reads `description`, from the word table.
      alt={(!russian() && picture.alt) || description}
      decoding="async"
      fetchPriority="high"
      draggable={false}
      onError={() => setFailed((previous) => new Set(previous).add(picture.url))}
      {...(picture.width && picture.height ? { width: picture.width, height: picture.height } : {})}
    />
  )
}
