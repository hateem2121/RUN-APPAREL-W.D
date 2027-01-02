import {
  BOOKING_URL,
  buildContextualWhatsAppUrl,
  DEFAULT_SITE_SETTINGS,
  type FooterHours,
  logosFor,
  markBox,
  POSTAL_ADDRESS,
} from '@run-apparel/shared'
import { ExternalContactLink } from './ExternalContactLink'
import { IntentLink as Link } from './IntentLink'
import type { CSSProperties } from 'react'
import { CERTIFICATION_LINES, CERTIFICATION_PROMISE, FACTS, SHIPS_TO } from '../../lib/companyFacts'
import {
  CERTIFICATION_LINES_RU,
  CERTIFICATION_PROMISE_RU,
  FACTS_RU,
  SHIPS_TO_RU,
} from '../../lib/companyFacts.ru'
import { CHROME } from '../../lib/i18n/chrome'
import { t } from '../../lib/i18n/ui'
import type { Locale } from '../../lib/locale'
import { parseCoordinates } from '../../lib/globe'
import { SHIP_MAP_LABEL_SETS, shipMapDrawing } from '../../lib/shipMap'
import { mapPoint, WORLD_MAP } from '../../lib/worldMap'
import { CountUp } from './CountUp'
import { CertMarkPopover } from './CertMarkPopover'
import { WorksClockLine } from './FooterClock'
import { SectionHeading, wordLetters } from './SectionHeading'
import { ShipMapPlay } from './ShipMapPlay'

/** The map's height, in hundredths of its width. */
const MAP_RATIO = (WORLD_MAP.height / WORLD_MAP.width) * 100

/** The area each mark is drawn at here: a 44px square's, a step up from the footer's 36. */
const MARK_AREA_HERE = 44 * 44

/**
 * The words of the row under the slab (owner, 2026-10-16). "Start a conversation" is the hero's own
 * name for the same button: one action, one name, on every page and twice on this one (polish X20,
 * `e2e/copy.spec.ts`; WCAG 3.2.4 holds within a page too). No line of its own: №05's lede already
 * says "ask and we will put it in writing", and the home page says nothing twice.
 */
export const WORKS_ASK = {
  heading: 'Tell us what you’re making.',
  action: 'Start a conversation',
  call: 'Or book a video call from our floor',
  clock: 'Local time',
} as const

/**
 * "Or book a call": the owner's own booking page, the one in their email signature. Linked through
 * the site's `/meeting` forward, not to the booking service's address, so the owner can move the
 * calendar without a code change (`HANDED_BACK_TO_HELP` in `siteHostRules.mjs` hands `/meeting` to
 * wear-run.help, which the email-signature project owns). On 2026-10-16 it led to a scheduler
 * offering a 30-minute sourcing call and a 60-minute production brief.
 * On 2026-12-10 (read in the owner's Chrome) it offered three: a 15-minute partnership introduction, a
 * 30-minute sourcing discussion and a 60-minute production brief. Since that day the button says
 * "video call from our floor" (owner, 2026-12-10: calls booked this way can be held on video from the
 * factory floor, about 15 minutes), and `FloorCall.tsx` offers the same page under "On our floor".
 */
export { BOOKING_URL }

/** `WORKS_ASK` on the Russian home (2026-11-15). */
export const WORKS_ASK_RU: { readonly [K in keyof typeof WORKS_ASK]: string } = {
  heading: 'Расскажите, что вам нужно сшить.',
  action: 'Обсудить проект',
  call: 'Или запишитесь на видеозвонок из цеха',
  clock: 'Местное время',
}

/**
 * №05 "The works" — the owner's confirmed numbers as a bento grid (2026-09-29), and since
 * 2026-10-16 the home page's last ask: the owner merged №06 "Talk to us" into it (D40).
 *
 * ⚠️ FIVE FACTS SINCE 2026-09-29 (the 21–45 day window was removed), SO THE FIRST IS A FEATURE
 * TILE TWO COLUMNS WIDE. 2 + 1 + 1 + 1 + 1 = six cells, the same complete-rectangle rule
 * `.facts-grid` has always kept: three rows of two on a tablet, two rows of three on a desktop,
 * no empty cell at any width. The owner kept all five on 2026-10-16, after a draft with four.
 *
 * ⚠️ THE FINAL NUMBER IS IN THE HTML, AS TEXT. `CountUp` renders the figure itself on the server,
 * so a visitor with scripting off, a crawler and `/llms.txt`'s parity test all read the real
 * number; the count-up only animates what is already there. (An earlier note here promised a
 * `<data value>` element; none is rendered — corrected 2026-09-29.)
 *
 * ⚠️ UNDER THE NUMBERS, ONE SLAB IN TWO HALVES (polish X7, 2026-10-05). "Where we ship" was one
 * line beside a seven-line certification paragraph (audit of 3 October). Now the shipping half
 * draws the world, dotted, with the works pinned (`public/world-map.svg`), and the certification
 * half is the footer's marks, each group beside its one line (`CERTIFICATION_LINES`).
 * The slab is dark in both themes, as the footer is, because the marks are the bodies' reversed
 * artwork, drawn for a dark ground: on paper they are off-white on off-white, and redrawing a
 * body's mark in other colours is the misuse the footer's comment warns of. The owner kept the
 * certification half on 2026-10-16, after a draft that put the ask in its place.
 *
 * ⚠️ UNDER THE SLAB, THE PAGE'S ONE CLOSING ASK (owner, 2026-10-16): №06's heading, its "Start a
 * conversation", a second way to reach a person (a call), and the works' live clock, as the
 * footer's own question carries it (the owner kept both on 2026-10-17, D46). A slim row on the
 * page's own ground, not a third part of the slab.
 *
 * ⚠️ THE PIN STANDS WHERE THE CMS SAYS THE WORKS ARE, OR NOWHERE: `worksCoordinates` is never
 * defaulted (`lib/globe.ts`, the contact globe's rule), so a blank or unreadable value draws the
 * map with no pin, never a Sialkot that could drift from what the owner typed.
 */
export function FactsBento({
  worksCoordinates,
  hours,
  locale = 'en',
  whatsappNumber = DEFAULT_SITE_SETTINGS.whatsappNumber,
}: {
  worksCoordinates?: string | null
  hours: FooterHours | null
  locale?: Locale
  whatsappNumber?: string
}) {
  const ru = locale === 'ru'
  const facts = ru ? FACTS_RU : FACTS
  const ask = ru ? WORKS_ASK_RU : WORKS_ASK
  const whatsappHref = buildContextualWhatsAppUrl(whatsappNumber, locale, { kind: 'general' })
  const works = worksCoordinates ? parseCoordinates(worksCoordinates) : null
  const pin = works ? mapPoint(works) : null
  const drawing = works ? shipMapDrawing(works, locale) : null
  return (
    <>
      <dl className="facts-grid facts-grid--bento">
        {facts.map((fact, index) => (
          <div className={index === 0 ? 'fact fact--feature' : 'fact'} key={fact.label}>
            <SectionHeading as="dt" className="fact__value" letters={wordLetters(fact.value)}>
              <CountUp value={fact.value} locale={locale} />
            </SectionHeading>
            <dd className="fact__label">{fact.label}</dd>
          </div>
        ))}
      </dl>
      <div className="works-slab">
        <div className="works-slab__half">
          <p className="field-label">{ru ? 'География поставок' : 'Where we ship'}</p>
          <div className="ship-map">
            {/* biome-ignore lint/performance/noImgElement: a 13 KB SVG of dots, which next/image would pass through unchanged (ProductPoster.tsx measures why); decoration, so `alt=""`. */}
            <img
              className="ship-map__land"
              src="/world-map.svg"
              width={WORLD_MAP.width}
              height={WORLD_MAP.height}
              alt=""
              loading="lazy"
              decoding="async"
            />
            {drawing ? (
              /*
               * ⚠️ THE ROUTES (owner, 28 Nov 2026: the flat dotted map WITH route lines on the home
               * page; the 3D globe on /contact only). Drawn by the server from `lib/shipMap.ts`, in the
               * land picture's own units, so they sit on it at every width. A line to each
               * destination, a dot at its end, and the COUNTRY named, never a city (owner, 29 Sep and
               * 28 Nov 2026); two sets of names, one sized for a computer's map and one for a phone's,
               * site.css showing the one that fits. Decoration: the line under the map says it.
               */
              <svg
                className="ship-map__routes"
                viewBox={`0 0 ${WORLD_MAP.width} ${WORLD_MAP.height}`}
                aria-hidden="true"
                focusable="false"
              >
                {drawing.routes.map((route, i) => (
                  <path
                    key={route.d}
                    className="ship-map__route"
                    d={route.d}
                    pathLength={1}
                    style={{ '--route': i } as CSSProperties}
                  />
                ))}
                {drawing.routes.map((route) => (
                  <circle
                    key={`end-${route.d}`}
                    className="ship-map__end"
                    cx={route.end.x.toFixed(2)}
                    cy={route.end.y.toFixed(2)}
                    r="1.1"
                  />
                ))}
                {SHIP_MAP_LABEL_SETS.map((set) => (
                  <g
                    key={set.name}
                    className={`ship-map__labels ship-map__labels--${set.name}`}
                    fontSize={drawing.fontSize[set.name].toFixed(2)}
                  >
                    {drawing.labels[set.name].map((label) => (
                      <text key={label.text} x={label.textX.toFixed(2)} y={label.textY.toFixed(2)}>
                        {label.text}
                      </text>
                    ))}
                  </g>
                ))}
              </svg>
            ) : null}
            {drawing ? <ShipMapPlay /> : null}
            {pin ? (
              <Link
                className="ship-map__pin"
                href={ru ? '/ru/inside-the-factory' : '/inside-the-factory'}
                style={
                  {
                    '--pin-x': `${(pin.x * 100).toFixed(2)}%`,
                    '--pin-y': `${(pin.y * 100).toFixed(2)}%`,
                    // The same place in the map's own width, and the room right of it and under it, for
                    // large text (site.css, `.ship-map__name`).
                    '--pin-room': `${((1 - pin.x) * 100).toFixed(2)}cqi`,
                    '--pin-top': `${(pin.y * MAP_RATIO).toFixed(2)}cqi`,
                    '--pin-below': `${((1 - pin.y) * MAP_RATIO).toFixed(2)}cqi`,
                  } as CSSProperties
                }
                aria-label={
                  ru
                    ? 'Сиалкот — заглянуть на производство'
                    : `${POSTAL_ADDRESS.locality} — inside the factory`
                }
              >
                <span className="ship-map__dot" aria-hidden="true" />
                <span className="ship-map__name">
                  {ru ? 'Сиалкот' : POSTAL_ADDRESS.locality}
                  <span className="ship-map__arrow" aria-hidden="true">
                    {' '}
                    →
                  </span>
                </span>
              </Link>
            ) : null}
          </div>
          <p className="works-slab__line">{ru ? SHIPS_TO_RU : SHIPS_TO}</p>
        </div>
        <div className="works-slab__half">
          <p className="field-label">{ru ? 'Сертификация' : 'Certification'}</p>
          <ul className="cert-list">
            {(ru ? CERTIFICATION_LINES_RU : CERTIFICATION_LINES).map((line) => {
              const marks = logosFor(line)
              const markItems = marks.map((logo) => {
                const box = markBox(logo, MARK_AREA_HERE)
                return {
                  slug: logo.slug,
                  src: logo.src,
                  width: box.width,
                  height: box.height,
                  alt: logo.alt,
                }
              })
              return (
                <li className="cert" key={line}>
                  {markItems.length > 0 ? (
                    <CertMarkPopover
                      marks={markItems}
                      line={line}
                      promise={ru ? CERTIFICATION_PROMISE_RU : CERTIFICATION_PROMISE}
                      locale={locale}
                    />
                  ) : null}
                  <span className="works-slab__line">{line}</span>
                </li>
              )
            })}
          </ul>
          <p className="works-slab__note">
            {ru ? CERTIFICATION_PROMISE_RU : CERTIFICATION_PROMISE}
          </p>
        </div>
      </div>
      <div className="works-ask">
        <div className="works-ask__words">
          <h3 className="works-ask__heading display display--section">{ask.heading}</h3>
          <WorksClockLine
            hours={hours}
            label={ask.clock}
            words={
              ru
                ? {
                    clockCity: CHROME.ru.footer.clockCity,
                    openNow: CHROME.ru.footer.openNow,
                    lang: 'ru',
                  }
                : undefined
            }
          />
        </div>
        <div className="works-ask__actions">
          <Link className="btn btn--primary" href="/contact#inquiry">
            {ask.action}
          </Link>
          <ExternalContactLink
            className="btn btn--ghost"
            href={whatsappHref}
            place="works-ask"
            locale={locale}
          >
            {t(locale, 'WhatsApp us')}
          </ExternalContactLink>
          <ExternalContactLink
            className="btn btn--ghost"
            href={BOOKING_URL}
            place="works-ask"
            locale={locale}
          >
            {ask.call} <span aria-hidden="true">↗</span>
          </ExternalContactLink>
        </div>
      </div>
    </>
  )
}
