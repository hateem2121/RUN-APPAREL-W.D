'use client'

import { CONSENT_ANSWERED_EVENT, effectiveConsent, safeStorage } from '@run-apparel/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BALL_FILM_COVER,
  BALL_FILM_STEPS,
  type BallFilmWords,
  filmTime,
  YOUTUBE_ORIGIN,
  youtubeEmbed,
} from '../../lib/ballFilm'
import { useLocale } from '../../lib/i18n/uiClient'

/** YouTube's own numbers for a player that somebody has started: playing, paused, buffering. */
const STARTED = [1, 2, 3]

type Loaded = { readonly src: string; readonly by: 'press' | 'consent' }

/**
 * The film and its 12 steps (owner, 2 Jan 2027).
 *
 * ⚠️ NOTHING GOES TO YOUTUBE BEFORE THE VISITOR LOADS THE FILM OR HAS ACCEPTED THE COOKIE QUESTION. Until then
 * the frame holds our own picture. A player that came with an Accept goes again with a Decline; one the
 * visitor asked for by pressing stays theirs.
 * ⚠️ WE NEVER START IT, AND THIS PAGE LAYS NOTHING OVER IT. YouTube counts a view only from its own play
 * button, and its rules refuse anything in front of the player. So a step jumps only once the film was
 * started, and the phone's contact bar steps aside (`MobileContactBar.tsx`).
 * ⚠️ `referrerPolicy`: the site's own policy sends no address to others, and without one YouTube shows
 * "error 153" in place of the film.
 */
export function BallFilmPlayer({
  youtubeId,
  words,
}: {
  youtubeId: string
  words: Pick<
    BallFilmWords,
    'title' | 'cover' | 'load' | 'note' | 'jump' | 'stepsHeading' | 'steps'
  >
}) {
  const locale = useLocale()
  const frame = useRef<HTMLIFrameElement>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [started, setStarted] = useState(false)

  const load = useCallback(
    (by: Loaded['by']) => {
      if (!youtubeId) return
      // A search result for one step opens the page at `?t=24` (the Clips, `ballFilmJsonLd`).
      const start = Number.parseInt(new URLSearchParams(window.location.search).get('t') ?? '', 10)
      const src = youtubeEmbed(youtubeId, locale, window.location.origin, start || 0)
      setLoaded((now) => now ?? { src, by })
    },
    [youtubeId, locale],
  )

  useEffect(() => {
    const follow = () => {
      if (
        effectiveConsent(
          safeStorage(() => window.localStorage),
          navigator,
        ) === 'accepted'
      ) {
        load('consent')
      } else {
        setLoaded((now) => (now?.by === 'consent' ? null : now))
      }
    }
    follow()
    document.addEventListener(CONSENT_ANSWERED_EVENT, follow)
    // An answer given in another tab.
    window.addEventListener('storage', follow)
    // Back to this page after an answer on another one: the browser may bring it back as it was left.
    window.addEventListener('pageshow', follow)
    return () => {
      document.removeEventListener(CONSENT_ANSWERED_EVENT, follow)
      window.removeEventListener('storage', follow)
      window.removeEventListener('pageshow', follow)
    }
  }, [load])

  useEffect(() => {
    if (!loaded) setStarted(false)
  }, [loaded])

  const tell = useCallback((message: object) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify(message), YOUTUBE_ORIGIN)
  }, [])

  useEffect(() => {
    const hear = (event: MessageEvent) => {
      if (event.origin !== YOUTUBE_ORIGIN || event.source !== frame.current?.contentWindow) return
      try {
        const { info } = JSON.parse(String(event.data)) as {
          info?: number | { playerState?: number }
        }
        const state = typeof info === 'number' ? info : info?.playerState
        if (state !== undefined && STARTED.includes(state)) setStarted(true)
      } catch {
        // Not one of the player's messages.
      }
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [])

  return (
    <div className="ball-film">
      <div>
        <div className="ball-film__screen">
          {loaded ? (
            <iframe
              ref={frame}
              src={loaded.src}
              title={words.title}
              allow="encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              // Our own pointer hears nothing inside the frame and would rest over the film: it leaves here.
              onPointerEnter={() => document.dispatchEvent(new Event('mouseleave'))}
              // The player answers only a page that has said it listens.
              onLoad={() => tell({ event: 'listening' })}
            />
          ) : (
            // biome-ignore lint/performance/noImgElement: a pre-built file; next/image cannot resize on Workers (PhotoStage.tsx)
            <img src={BALL_FILM_COVER[locale]} width={1280} height={720} alt={words.cover} />
          )}
        </div>
        {!loaded && youtubeId ? (
          <button
            type="button"
            className="btn btn--primary ball-film__load"
            onClick={() => load('press')}
          >
            {words.load}
          </button>
        ) : null}
        <p className="ball-film__note">{loaded ? words.jump : words.note}</p>
      </div>
      <div>
        <h2 className="mono ball-film__steps-heading">{words.stepsHeading}</h2>
        <ol className="ball-film__steps">
          {words.steps.map(({ name, text }, index) => {
            const at = BALL_FILM_STEPS[index] ?? 0
            const step = (
              <>
                <span className="ball-film__time">{filmTime(at)}</span>
                <span>
                  <strong>{name}</strong>
                  <span className="ball-film__text">{text}</span>
                </span>
              </>
            )
            return (
              <li key={name}>
                {started ? (
                  <button
                    type="button"
                    className="ball-film__step"
                    onClick={() => tell({ event: 'command', func: 'seekTo', args: [at, true] })}
                  >
                    {step}
                  </button>
                ) : (
                  <div className="ball-film__step">{step}</div>
                )}
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
