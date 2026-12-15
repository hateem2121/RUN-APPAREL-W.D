import { BOOKING_URL } from '@run-apparel/shared'
import type { Locale } from '../../lib/locale'
import { ExternalContactLink } from './ExternalContactLink'

/**
 * "See it live": the owner's booking page offered as a short video call from the factory floor
 * (owner, 2026-12-10: "Yes, 15 minutes from the floor"; the booking page that day listed a 15-minute
 * partnership introduction beside its 30- and 60-minute calls). Drawn once under every guide section
 * headed "On our floor" (`GuidePage.tsx`) and above the factory page's closing ask (`FactoryPage.tsx`),
 * so a buyer reading about the floor can ask to see it. The same `BOOKING_URL` as the home page's
 * "Or book a video call from our floor": one place to move the calendar.
 *
 * Not a guide `link`: those may only point at public pages of this site (`guides.test.ts`), and
 * `/meeting` is a forward to the email-signature project's booking page.
 */
export const FLOOR_CALL = {
  en: { lead: 'See it live:', link: 'book a 15-minute video call from our factory floor' },
  // Approved by the owner word for word (2026-12-10).
  ru: { lead: 'Посмотрите вживую:', link: 'запишитесь на 15-минутный видеозвонок прямо из цеха' },
} as const

/** The headings that call for it, in both languages (each guide's "On our floor"). */
export const FLOOR_HEADINGS: ReadonlySet<string> = new Set([
  'On our floor',
  'На нашем производстве',
])

export function FloorCall({ locale }: { locale: Locale }) {
  const words = FLOOR_CALL[locale]
  return (
    <p className="floor-call">
      {words.lead}{' '}
      <ExternalContactLink href={BOOKING_URL} place="floor-call" locale={locale}>
        {words.link}
      </ExternalContactLink>
      .
    </p>
  )
}
