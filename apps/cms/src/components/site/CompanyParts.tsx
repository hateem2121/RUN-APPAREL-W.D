import type { ReactNode } from 'react'
import type { CompanyPage, CompanySection } from '../../lib/companyPages'
import {
  FACTORY_PHOTOS,
  type FactoryPhoto,
  factoryPhotoImage,
  STEP_CROP_ASPECT,
  STEP_CROP_WIDTHS,
  stepPhotoSrcSet,
} from '../../lib/factoryPhotos'
import { ruPhoto } from '../../lib/factoryPhotos.ru'
import type { Locale } from '../../lib/locale'
import { Breadcrumb } from './Breadcrumb'
import { HeadlineFonts } from './HeadlineFonts'
import { PhotoHero } from './PhotoHero'
import { SectionHeading } from './SectionHeading'

/**
 * The pieces the careers and community layouts share (`CareersPage.tsx`, `CommunityPage.tsx`,
 * 2026-10-07). Each page keeps its own shape; these only read the approved words and draw the
 * hero they have in common.
 */

/** A section of a page's approved words, by id. Throws on a missing one: caught at build. */
export function sectionIn(page: CompanyPage, id: string): CompanySection {
  const section = page.sections.find((entry) => entry.id === id)
  if (!section) throw new Error(`companyPages.ts has no section "${id}" on ${page.path}`)
  return section
}

/** The section's sentences, in order. */
export function sentences(section: CompanySection): string[] {
  return section.blocks.flatMap((block) => (block.kind === 'text' ? [block.text] : []))
}

/** The section's first list. */
export function listOf(section: CompanySection): readonly string[] {
  const list = section.blocks.find((block) => block.kind === 'list')
  return list?.kind === 'list' ? list.items : []
}

export function factoryPhoto(slug: string): FactoryPhoto {
  const photo = FACTORY_PHOTOS.find((entry) => entry.slug === slug)
  if (!photo) throw new Error(`factoryPhotos.ts has no photo "${slug}"`)
  return photo
}

/** A section heading carrying its anchor, as the policy pages carry theirs. */
export function Heading({ id, children }: { id: string; children: ReactNode }) {
  return <SectionHeading id={id}>{children}</SectionHeading>
}

/**
 * The company pages' hero (careers, press, community): the page's photo behind the whole hero,
 * as home, contact and about open (`PhotoHero.tsx`; the audit of 28 Nov 2026 and the owner's
 * choice that day). A phone takes the photo's tall cut, the one the home page's order cards
 * already use (`STEP_CROP_WIDTHS`), so a 390 px screen is not handed a wide photo to cut to a
 * sliver; wider screens take the photo's own files, every width it has, with its `focus` kept in
 * view.
 */
export function CompanyPhotoHero({
  page,
  trail,
  photoSlug,
  action,
  byline,
  locale = 'en',
}: {
  page: CompanyPage
  trail: { name: string; path: string }[]
  photoSlug: string
  action?: ReactNode
  /** Who wrote the page and when (`Byline.tsx`), under the lede; careers has one, community not. */
  byline?: ReactNode
  /** Russian section (2026-11-15): the breadcrumb and the photo's alt text in Russian. */
  locale?: Locale
}) {
  const photo = locale === 'ru' ? ruPhoto(factoryPhoto(photoSlug)) : factoryPhoto(photoSlug)
  const image = factoryPhotoImage(photo, { full: true })
  const phone = stepPhotoSrcSet(photo, 'phone')
  const phoneWidth = STEP_CROP_WIDTHS[photo.slug]?.phone[0] ?? 0
  return (
    <PhotoHero
      sources={
        phone
          ? [
              {
                media: '(max-width: 700px)',
                srcSet: phone,
                width: phoneWidth,
                height: Math.round(phoneWidth / STEP_CROP_ASPECT.phone),
              },
            ]
          : []
      }
      image={{ ...image, alt: photo.alt, focus: photo.focus }}
    >
      <Breadcrumb trail={trail} locale={locale} />
      <p className="label">{page.eyebrow}</p>
      {/* `hero-legal`: this headline never swaps fonts mid-visit (site.css, 2026-10-01). */}
      {/* `display--long` where the headline runs long on a phone (base.css, VA-45): community's
          38 characters do; careers' 25 do not. */}
      <HeadlineFonts locale={locale} />
      <h1
        className={`display display--hero hero-legal${page.heading.length + page.headingAccent.length >= 36 ? ' display--long' : ''}`}
      >
        {page.heading} <span className="serif-accent">{page.headingAccent}</span>
      </h1>
      <p className="site-lede">{page.lede}</p>
      {byline}
      {action ? <div className="site-actions">{action}</div> : null}
    </PhotoHero>
  )
}
