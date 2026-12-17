import { FACTS, LEAD_TIME, LINEAGE, STANDARD_MINIMUM } from './companyFacts'
import {
  FACTORY_PHOTOS,
  type FactoryPhoto,
  factoryPhotoSrc,
  factoryPhotoWidths,
} from './factoryPhotos'

/**
 * The press page's own facts (PLAN.md D8; words approved by the owner 2026-10-07). The page's
 * title, headings and links are `PRESS_PAGE` in `companyPages.ts`, beside careers and community;
 * what is here is what that file must not hold: an email address (`companyPages.test.ts` refuses
 * one there) and the lists the page draws.
 */

/**
 * Where journalists write: press@ since 2026-10-11 (owner), media@ before (2026-10-07, "will make
 * alias"). Both are aliases of team@, and media@ still arrives, but only press@ is shown. Not the
 * Site Settings email, which is inquiry@ and is the buyers' address.
 */
export const PRESS_EMAIL = 'press@wear-run.com'

/** The press page's hero photo: the showroom, with the RUN APPAREL wall behind the garments. */
export const PRESS_HERO_PHOTO = 'showroom'

/**
 * ⚠️ EVERY FACTORY PHOTO ON THE SITE, FOR REUSE (owner, 2026-10-07, choosing "All factory photos
 * on the site: the people in them have agreed to press use"). Some show workers' faces; that
 * answer is the consent this list rests on (PLAN.md G19). A photo added to `FACTORY_PHOTOS` joins
 * here, so a new photo with a person in it needs the same answer first. The owner gave it again on
 * 2026-12-09 for the new camera photos of the cutting room and the sewing floor ("Yes, they agreed").
 *
 * Only a photo with a file at least `PRESS_MIN_WIDTH` wide is offered: a journalist downloads for
 * print. Two of 2026-12-09 (embroidery, 794 px; the seam check, 800 px) are smaller originals, so
 * they show on the site and stay off this list.
 */
export const PRESS_MIN_WIDTH = 1200

/**
 * Two guide pictures of 2026-12-10 are not factory photos, so they are never offered for reuse: the
 * classroom photo (not our floor; the owner holds its rights for the site, not as a press photo) and
 * the AI illustration of lab samples (offering it "free to use" would pass an AI picture off as
 * ours, whatever its label on our page).
 */
export const NOT_FOR_PRESS: ReadonlySet<string> = new Set(['design-class', 'lab-samples-ai'])

export const PRESS_PHOTOS: readonly FactoryPhoto[] = FACTORY_PHOTOS.filter(
  (photo) =>
    !NOT_FOR_PRESS.has(photo.slug) && Math.max(...factoryPhotoWidths(photo)) >= PRESS_MIN_WIDTH,
)

/**
 * How large each photo is drawn in the press grid: a wide photo two cells across, a tall one one
 * cell, and `double` a tall one two cells across and two rows down, the same shape at twice the size.
 * ⚠️ AS MANY DOUBLES AS MAKE EVERY ROW FULL, AT BOTH COLUMN COUNTS (owner, 17 Dec 2026; the visual
 * audit found the last row three quarters full on a computer and a tall photo alone on a phone).
 * In cells a wide photo is 2, a tall one 1 and a double 4. Two columns below 900px need the single
 * talls to pair up, `t - b` even; four from 900px need `2w + (t - b) + 4b`, so `2w + t + 3b`, to
 * divide by 4. Both hold for exactly `b = (2w + t) mod 4`, the first `b` tall photos, because 3 is
 * -1 mod 4 and `2w + t` has the parity of `t`. With fewer tall photos than that, none is doubled.
 */
export function pressPhotoSizes(
  photos: readonly Pick<FactoryPhoto, 'shape'>[],
): ('wide' | 'single' | 'double')[] {
  const wide = photos.filter((photo) => photo.shape === 'wide').length
  const tall = photos.length - wide
  const doubles = (2 * wide + tall) % 4
  let doubled = 0
  return photos.map((photo) => {
    if (photo.shape === 'wide') return 'wide'
    if (doubles <= tall && doubled < doubles) {
      doubled += 1
      return 'double'
    }
    return 'single'
  })
}

/** The usage line under the photos, as approved. */
export const PRESS_PHOTO_USAGE =
  'Free to use with the credit “RUN APPAREL”, in articles about RUN APPAREL.'

/** The largest file written for a photo: what "Download" offers. */
export function pressPhotoDownload(photo: FactoryPhoto): { href: string; width: number } {
  const widths = factoryPhotoWidths(photo)
  const width = widths[widths.length - 1] ?? 0
  return { href: factoryPhotoSrc(photo, width), width }
}

const fact = (prefix: string) => FACTS.find((entry) => entry.label.startsWith(prefix))?.value ?? ''

/** The year the family trade began, read from `LINEAGE` rather than typed twice. */
export const FAMILY_SINCE = LINEAGE.match(/\b(1[89]\d\d)\b/)?.[1] ?? ''

/**
 * The "Quick facts" rows that do not depend on Site Settings, from the site's constants only.
 * The legal name and the address are read at render time (`PressPage.tsx`). No "Founded" row
 * (D8): the company names changed over time, so no founding year is claimed.
 */
export const PRESS_FACTS: readonly { label: string; value: string }[] = [
  { label: 'Family trade since', value: FAMILY_SINCE },
  { label: 'Sister company', value: 'DURUS INDUSTRIES' },
  { label: 'People', value: `About ${fact('People')}` },
  { label: 'Capacity', value: `${fact('Pieces per month')} pieces a month` },
  // sq m since 2026-10-09 (owner): the FACTS entry's unit was corrected the same day.
  { label: 'Under roof', value: `${fact('Sq m')} sq m` },
  {
    label: 'Minimum order',
    value: `${STANDARD_MINIMUM} pieces per style (first order: a ${fact('Minimum')}-piece test run)`,
  },
  { label: 'Sample', value: `Usually ${fact('Working days')} working days` },
  { label: 'Lead time', value: LEAD_TIME },
]
