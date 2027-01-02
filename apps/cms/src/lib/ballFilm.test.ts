import { existsSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PUBLIC_PAGE_CSP, VIDEO_PAGE_SOURCES } from '../../publicViewerHeaders.mjs'
import { BallFilmPage } from '../components/site/BallFilmPage'
import {
  BALL_FILM_COVER,
  BALL_FILM_PATH,
  BALL_FILM_PICTURE,
  BALL_FILM_SECONDS,
  BALL_FILM_STEPS,
  BALL_FILM_STEPS_END,
  BALL_FILM_UPLOADED,
  BALL_FILM_YOUTUBE,
  ballFilmWords,
  filmTime,
  stepAt,
  YOUTUBE_ORIGIN,
  youtubeEmbed,
} from './ballFilm'
import { ballFilmJsonLd } from './structuredData'

/**
 * The long ORBX film's page (owner, 2 Jan 2027). What would have to break: a frame from YouTube in the page
 * before anybody asked for it; a film that starts by itself; a step without its time; the page declaring a
 * video to Google that has no address; or YouTube's scripts let into our pages.
 */
const LOCALES = ['en', 'ru'] as const
const youtube = BALL_FILM_YOUTUBE as Record<'en' | 'ru', string>
const uploaded = BALL_FILM_UPLOADED as Record<'en' | 'ru', string>
const before = { ...youtube }
const beforeDates = { ...uploaded }
afterEach(() => {
  Object.assign(youtube, before)
  Object.assign(uploaded, beforeDates)
  vi.restoreAllMocks()
})

describe('the long ORBX film', () => {
  it('has 12 steps in both languages, in order, inside the film', () => {
    for (const locale of LOCALES) expect(ballFilmWords(locale).steps).toHaveLength(12)
    expect(BALL_FILM_STEPS).toHaveLength(12)
    expect([...BALL_FILM_STEPS].sort((a, b) => a - b)).toEqual([...BALL_FILM_STEPS])
    expect(BALL_FILM_STEPS_END).toBeLessThan(BALL_FILM_SECONDS)
    expect(filmTime(BALL_FILM_STEPS[0])).toBe('0:24')
    expect([0, 23, 24, 46, 120.1, 136].map(stepAt)).toEqual([-1, -1, 0, 2, 11, 11])
    expect(filmTime(BALL_FILM_STEPS[5])).toBe('1:08')
  })

  it('draws every step as text and no frame of YouTube’s in the server’s page', () => {
    for (const locale of LOCALES) {
      Object.assign(youtube, { en: 'PLACEHOLDER', ru: 'PLACEHOLDER' })
      const html = renderToStaticMarkup(createElement(BallFilmPage, { locale }))
      for (const { name, text } of ballFilmWords(locale).steps) {
        expect(html).toContain(name)
        expect(html).toContain(text)
      }
      expect(html).not.toContain('<iframe')
    }
  })

  it('never starts by itself, and says who embeds it', () => {
    const address = new URL(youtubeEmbed('PLACEHOLDER', 'ru', 'https://wear-run.com', 24))
    expect(address.origin).toBe(YOUTUBE_ORIGIN)
    expect(address.searchParams.has('autoplay')).toBe(false)
    expect(Object.fromEntries(address.searchParams)).toMatchObject({
      origin: 'https://wear-run.com',
      start: '24',
      hl: 'ru',
    })
  })

  it('is admitted as a frame and nothing else', () => {
    const naming = PUBLIC_PAGE_CSP.split('; ').filter((rule) => rule.includes('youtube'))
    expect(naming).toEqual([`frame-src https://challenges.cloudflare.com ${YOUTUBE_ORIGIN}`])
    expect(VIDEO_PAGE_SOURCES).toContain(BALL_FILM_PATH)
  })

  it('is declared to Google only with an address, with a clip for each step', () => {
    Object.assign(youtube, { en: '', ru: '' })
    expect(ballFilmJsonLd('en')).toBeNull()
    Object.assign(youtube, { en: 'PLACEHOLDER', ru: 'PLACEHOLDER' })
    const film = ballFilmJsonLd('ru')
    expect(film?.embedUrl).toBe(`${YOUTUBE_ORIGIN}/embed/PLACEHOLDER`)
    expect(film?.hasPart).toHaveLength(12)
    expect(film?.hasPart[0]).toMatchObject({
      startOffset: 24,
      endOffset: 32,
      url: `https://wear-run.com/ru${BALL_FILM_PATH}?t=24`,
    })
  })

  it('has its cover, and a date for every film that has an address', () => {
    for (const width of [800, 1600])
      expect(existsSync(`public${BALL_FILM_PICTURE}-${width}.webp`)).toBe(true)
    for (const locale of LOCALES) {
      expect(existsSync(`public${BALL_FILM_COVER[locale]}`)).toBe(true)
      expect(Boolean(youtube[locale])).toBe(Boolean(uploaded[locale]))
    }
  })
})
