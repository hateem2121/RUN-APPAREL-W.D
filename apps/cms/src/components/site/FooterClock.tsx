'use client'

import {
  type FooterHours,
  isOpenAt,
  opensLabel,
  SITE_FOOTER_WORDS,
  worksClock,
} from '@run-apparel/shared'
import { useNow } from '@run-apparel/ui/footer-live'

/**
 * The Russian section's clock words (2026-11-15). The shared `opensLabel` writes English
 * ("Opens Mon 09:00 PKT"); `russianOpens` rewrites it, so the opening rule stays in one place.
 */
export type ClockWords = {
  readonly clockCity: string
  readonly openNow: string
  readonly lang: 'en' | 'ru'
}

const DAY_RU: Readonly<Record<string, string>> = {
  Mon: 'пн',
  Tue: 'вт',
  Wed: 'ср',
  Thu: 'чт',
  Fri: 'пт',
  Sat: 'сб',
  Sun: 'вс',
}

function russianOpens(english: string): string {
  const match = /^Opens (?:([A-Z][a-z]{2}) )?(\S+)(.*)$/.exec(english)
  if (!match) return english
  const [, day, time, rest] = match
  return `Откроемся ${day ? `${DAY_RU[day] ?? day} ` : ''}в ${time}${rest}`
}

const ENGLISH_CLOCK: ClockWords = {
  clockCity: SITE_FOOTER_WORDS.clockCity,
  openNow: SITE_FOOTER_WORDS.openNow,
  lang: 'en',
}

/**
 * The same clock as one line, for the home page's №05 (owner, 2026-10-16), beside "Start a
 * conversation". The home page's footer left out its question and this clock with it until
 * 2026-10-17, when the owner kept both (D46). The panel's map already names Sialkot, so the
 * line names the time instead ("Local time"), and says the zone once: "Opens 08:00", not
 * "Opens 08:00 PKT" after "10:30 PKT". Same honest placeholder until the client renders it.
 *
 * Both lights name the weekday when the works are shut and the next opening is not later today
 * ("Opens Mon 08:00"; audit 2026-10-17 found "Opens 08:00" on a Sunday). `opensLabel` reads the
 * day in Sialkot time from `now`, which is null until the client mounts, so the server render
 * and the first client render still draw no light and read no time.
 */
export function WorksClockLine({
  hours,
  label,
  words = ENGLISH_CLOCK,
}: {
  hours: FooterHours | null
  label: string
  words?: ClockWords
}) {
  const opens = (text: string) => (words.lang === 'ru' ? russianOpens(text) : text)
  const now = useNow()
  const open = now && hours ? isOpenAt(hours, now) : null
  return (
    <p className="works-clock">
      <span
        className="works-clock__dot"
        data-state={open === null ? 'unknown' : open ? 'open' : 'closed'}
      />
      <b>{label}</b>
      <span>
        {now ? worksClock(now) : '--:--'} {SITE_FOOTER_WORDS.clockZone}
      </span>
      {open === null || !hours || !now ? null : (
        <span>
          {open
            ? words.openNow
            : opens(opensLabel(hours, now).replace(` ${SITE_FOOTER_WORDS.clockZone}`, ''))}
        </span>
      )}
    </p>
  )
}
