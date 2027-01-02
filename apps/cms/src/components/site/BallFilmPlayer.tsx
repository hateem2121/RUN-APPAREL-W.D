'use client'

import { CONSENT_ANSWERED_EVENT, effectiveConsent, safeStorage } from '@run-apparel/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BALL_FILM_PICTURE,
  BALL_FILM_SECONDS,
  BALL_FILM_STEPS,
  BALL_FILM_STEPS_END,
  type BallFilmWords,
  filmTime,
  stepAt,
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
  /** The whole second the film is at, or null until the player has told us. */
  const [second, setSecond] = useState<number | null>(null)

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
    if (loaded) return
    setStarted(false)
    setSecond(null)
  }, [loaded])

  const tell = useCallback((message: object) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify(message), YOUTUBE_ORIGIN)
  }, [])

  useEffect(() => {
    const hear = (event: MessageEvent) => {
      if (event.origin !== YOUTUBE_ORIGIN || event.source !== frame.current?.contentWindow) return
      try {
        const { info } = JSON.parse(String(event.data)) as {
          info?: number | { playerState?: number; currentTime?: number } | null
        }
        const state = typeof info === 'number' ? info : info?.playerState
        if (state !== undefined && STARTED.includes(state)) setStarted(true)
        const time = typeof info === 'number' ? undefined : info?.currentTime
        if (time !== undefined) setSecond(Math.floor(time))
      } catch {
        // Not one of the player's messages.
      }
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [])

  const jump = (at: number) => tell({ event: 'command', func: 'seekTo', args: [at, true] })
  const now = stepAt(second ?? -1)

  return (
    <div className="ball-film">
      <div>
        {loaded ? (
          <div className="ball-film__card">
            <div className="ball-film__screen">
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
            </div>
            <div className="ball-film__now">
              <p>{now < 0 ? words.stepsHeading : `${now + 1}. ${words.steps[now]?.name}`}</p>
              {second === null ? null : (
                <span className="ball-film__time">
                  {`${filmTime(Math.min(second, BALL_FILM_SECONDS))} / ${filmTime(BALL_FILM_SECONDS)}`}
                </span>
              )}
            </div>
            {/* The list beside it holds the same 12 steps, with their names, for the keyboard and for a
                screen reader; this bar is the same thing again for a pointer. */}
            <div className="ball-film__bar" aria-hidden="true">
              {BALL_FILM_STEPS.map((at, index) => (
                <button
                  key={at}
                  type="button"
                  tabIndex={-1}
                  disabled={!started}
                  title={`${index + 1}. ${words.steps[index]?.name}`}
                  data-done={index <= now || undefined}
                  style={{ flexGrow: (BALL_FILM_STEPS[index + 1] ?? BALL_FILM_STEPS_END) - at }}
                  onClick={() => jump(at)}
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="ball-film__screen">
            {/* biome-ignore lint/performance/noImgElement: pre-built files; next/image cannot resize on Workers (PhotoStage.tsx) */}
            <img
              src={`${BALL_FILM_PICTURE}-800.webp`}
              srcSet={`${BALL_FILM_PICTURE}-800.webp 800w, ${BALL_FILM_PICTURE}-1600.webp 1600w`}
              sizes="(min-width: 900px) 55vw, 90vw"
              width={1600}
              height={900}
              alt={words.cover}
            />
          </div>
        )}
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
                  <button type="button" className="ball-film__step" onClick={() => jump(at)}>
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
