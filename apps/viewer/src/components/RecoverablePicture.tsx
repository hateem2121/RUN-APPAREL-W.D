import type { ViewerMediaAsset } from '@run-apparel/shared'
import { useEffect, useRef, useState } from 'react'
import { russian } from '../lib/locale'
import { words } from '../lib/words'

/** Silent automatic retry rounds before surfacing the manual TRY PICTURE AGAIN control. */
export const MAX_AUTO_RETRIES = 2
export const AUTO_RETRY_BASE_MS = 250
export const AUTO_RETRY_JITTER_MS = 150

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
  const [autoRetries, setAutoRetries] = useState(0)
  const [autoRetrying, setAutoRetrying] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(
    () => () => {
      if (retryTimerRef.current !== undefined) clearTimeout(retryTimerRef.current)
    },
    [],
  )

  const candidates = pictures
    .filter((picture): picture is ViewerMediaAsset => Boolean(picture))
    .filter((picture, index, all) => all.findIndex((other) => other.url === picture.url) === index)
    .slice(0, 2)
  const picture = candidates.find((candidate) => !failed.has(candidate.url))
  const showRecovery = (!picture && !autoRetrying) || retrying
  if (!candidates.length) return null
  return (
    <>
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
          onLoad={() => {
            if (retryTimerRef.current !== undefined) {
              clearTimeout(retryTimerRef.current)
              retryTimerRef.current = undefined
            }
            setRetrying(false)
            setAutoRetrying(false)
            setAutoRetries(0)
          }}
          onError={() => {
            const next = new Set(failed)
            next.add(picture.url)
            setFailed(next)
            if (candidates.every((candidate) => next.has(candidate.url))) {
              if (!retrying && autoRetries < MAX_AUTO_RETRIES) {
                const delay =
                  AUTO_RETRY_BASE_MS * 2 ** autoRetries +
                  Math.floor(Math.random() * AUTO_RETRY_JITTER_MS)
                setAutoRetrying(true)
                if (retryTimerRef.current !== undefined) clearTimeout(retryTimerRef.current)
                retryTimerRef.current = setTimeout(() => {
                  retryTimerRef.current = undefined
                  setAutoRetries((previous) => previous + 1)
                  setFailed(new Set())
                  setAttempt((previous) => previous + 1)
                }, delay)
                return
              }
              setAutoRetrying(false)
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
          <p role="status">{words().pictureFailed}</p>
          <button
            type="button"
            className="stage__retry"
            disabled={retrying}
            onClick={(event) => {
              if (retrying) return
              if (retryTimerRef.current !== undefined) {
                clearTimeout(retryTimerRef.current)
                retryTimerRef.current = undefined
              }
              const stage = event.currentTarget.closest<HTMLElement>('.stage__canvas')
              if (stage) {
                stage.tabIndex = -1
                stage.focus({ preventScroll: true })
                stage.addEventListener('blur', () => stage.removeAttribute('tabindex'), {
                  once: true,
                })
              }
              setAutoRetrying(false)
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
