import type { ViewerMediaAsset } from '@run-apparel/shared'
import { useState } from 'react'
import { russian } from '../lib/locale'
import { words } from '../lib/words'
import { StatusLiveRegion } from './StatusLiveRegion'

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
  const [retrying, setRetrying] = useState(false)
  const candidates = pictures
    .filter((picture): picture is ViewerMediaAsset => Boolean(picture))
    .filter((picture, index, all) => all.findIndex((other) => other.url === picture.url) === index)
    .slice(0, 2)
  const picture = candidates.find((candidate) => !failed.has(candidate.url))
  const showRecovery = !picture || retrying
  if (!candidates.length) return null
  return (
    <>
      {/* Mounted before anything fails, and emptied by a retry, so every failure is announced (ARIA22). */}
      <StatusLiveRegion message={picture ? '' : words().pictureFailed} />
      {picture && (
        <img
          key={`${picture.url}:${attempt}`}
          className={className}
          src={picture.url}
          hidden={retrying}
          style={retrying ? { display: 'none' } : undefined}
          // The CMS types the alt in English; a Russian page reads `description`, from the word table.
          alt={(!russian() && picture.alt) || description}
          decoding="async"
          fetchPriority="high"
          draggable={false}
          onLoad={() => setRetrying(false)}
          onError={() => {
            const next = new Set(failed)
            next.add(picture.url)
            setFailed(next)
            if (candidates.every((candidate) => next.has(candidate.url))) {
              setRetrying(false)
            }
          }}
          {...(picture.width && picture.height
            ? { width: picture.width, height: picture.height }
            : {})}
        />
      )}
      {showRecovery && (
        <div className="stage__picture-recovery">
          <p>{words().pictureFailed}</p>
          <button
            type="button"
            className="stage__retry"
            disabled={retrying}
            onClick={(event) => {
              if (retrying) return
              const stage = event.currentTarget.closest<HTMLElement>('.stage__canvas')
              if (stage) {
                stage.tabIndex = -1
                stage.focus({ preventScroll: true })
                stage.addEventListener('blur', () => stage.removeAttribute('tabindex'), {
                  once: true,
                })
              }
              setRetrying(true)
              setFailed(new Set())
              setAttempt((previous) => previous + 1)
            }}
          >
            {retrying ? words().tryingPicture : words().tryPictureAgain}
          </button>
        </div>
      )}
    </>
  )
}
