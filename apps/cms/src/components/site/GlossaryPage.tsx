import '../../app/(frontend)/glossary.css'
import { buildContextualWhatsAppUrl, DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import { IntentLink as Link } from './IntentLink'
import { FAMILY_PAGES } from '../../lib/familyPages'
import { FAQ_TOPICS } from '../../lib/faqs'
import {
  GLOSSARY_CATEGORIES,
  GLOSSARY_INDEX,
  GLOSSARY_TERMS,
  type GlossaryTerm,
  termsIn,
} from '../../lib/glossary'
import { GLOSSARY_CATEGORIES_RU, GLOSSARY_INDEX_RU, GLOSSARY_TERMS_RU } from '../../lib/glossary.ru'
import { fitSamples } from '../../lib/samples'
import { GUIDES } from '../../lib/guides'
import { buyerPageRu, faqTopicAtRu, guideAtRu } from '../../lib/i18n/ruNames'
import { t } from '../../lib/i18n/ui'
import type { Locale } from '../../lib/locale'
import { ALL_MATERIALS } from '../../lib/materials'
import type { Sample } from '../../lib/samples'
import { breadcrumbTrailJsonLd, definedTermSetJsonLd } from '../../lib/structuredData'
import { SiteClosing } from './ArticleParts'
import { Breadcrumb } from './Breadcrumb'
import { GlossaryFilter } from './GlossaryFilter'
import { JsonLd } from './JsonLd'
import { HeadlineFonts } from './HeadlineFonts'
import { SectionHeading } from './SectionHeading'

/**
 * The glossary (PLAN.md D6; words in `lib/glossary.ts`, approved 2026-10-07). Every term is in
 * the HTML with scripting off; the filter and the A–Z row only help a reader get to one.
 *
 * Each category is a ruled grid across the page, as the careers page sets its benefits (the
 * owner turned down heading-left, list-right on 2026-10-07). The A–Z row stays in view while the
 * page scrolls, so any letter is one press away.
 *
 * Since D75 (31 Dec 2026) a term the picture library shows has its picture beside its name, and a page that
 * three or more terms of a group lead to is linked once, at the head of the group: the fabrics guide stood
 * 14 times on this page.
 */

/** The picture library by glossary id; a term with no entry (GSM, MOQ) has no picture. */
const PICTURES = new Map<string, Pick<Sample, 'photo'>>(
  [...ALL_MATERIALS, ...fitSamples([])].map((each) => [each.id, each]),
)

/** A page linked by this many terms of one group is linked at the group's head instead. */
const SHARED_BY = 3

function sharedLinks(terms: readonly GlossaryTerm[]): string[] {
  const all = terms.flatMap((term) => term.seeAlso)
  return [...new Set(all)].filter(
    (path) => all.filter((other) => other === path).length >= SHARED_BY,
  )
}

function TermPicture({ id, name, locale }: { id: string; name: string; locale: Locale }) {
  const material = PICTURES.get(id)
  if (!material) return null
  return (
    <dd className="glossary-term__picture">
      {material.photo ? (
        // biome-ignore lint/performance/noImgElement: pre-built files; next/image cannot resize on Workers (PhotoStage.tsx)
        <img
          src={`/materials/${id}-320.webp`}
          width={320}
          height={320}
          alt={locale === 'ru' ? `Изображение: ${name}` : `Picture of ${name}`}
          loading="lazy"
          decoding="async"
        />
      ) : (
        <span className="glossary-term__gap">{t(locale, 'Photo needed')}</span>
      )}
    </dd>
  )
}

/** Links to other pages of the site, each by that page's own title. */
function MoreLinks({
  paths,
  locale,
  className = 'glossary-term__more',
}: {
  paths: readonly string[]
  locale: Locale
  className?: string
}) {
  if (paths.length === 0) return null
  return (
    <ul className={className}>
      {paths.map((path) => (
        <li key={path}>
          <Link href={path}>{linkName(path, locale)}</Link>
        </li>
      ))}
    </ul>
  )
}

/** A "Read more" link's words: the page's own title. */
function linkName(path: string, locale: Locale): string {
  const ru = locale === 'ru'
  const [page, anchor] = path.split('#')
  const guide = GUIDES.find((entry) => entry.path === page)
  if (guide) return ru ? guideAtRu(guide.path).title : guide.title
  const found = FAQ_TOPICS.find((entry) => entry.path === page)
  const topic = found && ru ? faqTopicAtRu(found.path) : found
  if (topic) {
    const entry = anchor ? topic.entries.find((candidate) => candidate.id === anchor) : undefined
    return entry ? entry.question : topic.title
  }
  const buyerPage = FAMILY_PAGES.find((entry) => entry.path === page)
  if (buyerPage) {
    if (ru) {
      const ruPage = buyerPageRu(buyerPage.path)
      if (!ruPage) throw new Error(`GlossaryPage.tsx: no Russian name for ${path}`)
      return ruPage.name
    }
    return buyerPage.heading.replace(/,\s*$/, '')
  }
  // The one name every link to the 3D garments has (polish X20, `e2e/copy.spec.ts`).
  if (page === '/products') return t(locale, 'See products in 3D')
  throw new Error(`GlossaryPage.tsx: no name for ${path}`)
}

/** A term's letter in the A–Z row: its first letter, or "#" for a term that starts with a digit. */
function letterOf(term: GlossaryTerm): string {
  const first = term.name.charAt(0).toUpperCase()
  return /[A-Z]/.test(first) ? first : '#'
}

const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']

/**
 * The Russian page (2026-11-15): the Cyrillic alphabet a term can start with (Ё files under Е, and
 * Й, Ъ, Ы, Ь start no word), and «#» for the Latin abbreviations (AQL, GSM) and figures.
 */
const LETTERS_RU = ['#', ...'АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЩЭЮЯ']

function letterOfRu(term: GlossaryTerm): string {
  const first = term.name.charAt(0).toUpperCase().replace('Ё', 'Е')
  return LETTERS_RU.includes(first) ? first : '#'
}

/** The page's words: the Russian has the same ids, categories and links in the same order. */
function glossaryData(locale: Locale) {
  if (locale !== 'ru')
    return {
      index: GLOSSARY_INDEX,
      terms: GLOSSARY_TERMS,
      letters: LETTERS,
      letterOf,
      categoryName: (category: string) => category,
      termsIn,
    }
  return {
    index: GLOSSARY_INDEX_RU,
    terms: GLOSSARY_TERMS_RU,
    letters: LETTERS_RU,
    letterOf: letterOfRu,
    categoryName: (category: string) =>
      GLOSSARY_CATEGORIES_RU[GLOSSARY_CATEGORIES.indexOf(category as never)] ?? category,
    // In Russian alphabetical order, as a Russian reader looks a term up.
    termsIn: (category: string) =>
      [...GLOSSARY_TERMS_RU.filter((term) => term.category === category)].sort((a, b) =>
        a.name.localeCompare(b.name, 'ru'),
      ),
  }
}

export function GlossaryPage({
  locale = 'en',
  whatsappNumber = DEFAULT_SITE_SETTINGS.whatsappNumber,
}: {
  locale?: Locale
  whatsappNumber?: string
} = {}) {
  const { index, terms, letters, letterOf, categoryName, termsIn } = glossaryData(locale)
  const whatsappHref = buildContextualWhatsAppUrl(whatsappNumber, locale, {
    kind: 'page',
    path: locale === 'ru' ? `/ru${index.path}` : index.path,
  })
  const trail = [{ name: index.title, path: index.path }]
  // The first term of each letter, in page order, is where that letter jumps to.
  const firstOf = new Map<string, string>()
  for (const category of GLOSSARY_CATEGORIES) {
    for (const term of termsIn(category)) {
      const letter = letterOf(term)
      if (!firstOf.has(letter)) firstOf.set(letter, term.id)
    }
  }

  return (
    <>
      <JsonLd data={breadcrumbTrailJsonLd(trail, locale)} />
      <JsonLd data={definedTermSetJsonLd({ name: index.title, path: index.path }, terms, locale)} />

      <section className="site-hero">
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="site-container glossary-hero">
          <div>
            <Breadcrumb trail={trail} locale={locale} />
            <p className="label">{t(locale, '[ Glossary ]')}</p>
            {/* `hero-legal`: this headline never swaps fonts mid-visit (site.css, 2026-10-01). */}
            <HeadlineFonts locale={locale} />
            <h1 className="display display--hero hero-legal">
              {index.heading} <span className="serif-accent">{index.headingAccent}</span>
            </h1>
          </div>
          <GlossaryFilter total={terms.length} />
        </div>
      </section>

      <nav className="glossary-letters" aria-label={t(locale, 'Terms by letter')}>
        <div className="site-container">
          <ol className="glossary-letters__row">
            {letters.map((letter) => {
              const target = firstOf.get(letter)
              return (
                <li key={letter}>
                  {target ? (
                    <a href={`#${target}`} data-glossary-letter-link={letter}>
                      {letter}
                    </a>
                  ) : (
                    <span aria-hidden="true">{letter}</span>
                  )}
                </li>
              )
            })}
          </ol>
        </div>
      </nav>

      {GLOSSARY_CATEGORIES.map((category) => {
        const group = termsIn(category)
        const shared = sharedLinks(group)
        return (
          <section className="site-section glossary-group" data-glossary-group key={category}>
            <div className="site-container">
              <SectionHeading>{categoryName(category)}</SectionHeading>
              <MoreLinks
                paths={shared}
                locale={locale}
                className="glossary-term__more glossary-group__shared"
              />
              <dl className="glossary-terms">
                {group.map((term) => (
                  <div
                    className="glossary-term"
                    data-glossary-term
                    data-glossary-letter={letterOf(term)}
                    id={term.id}
                    key={term.id}
                  >
                    <dt className="glossary-term__name">{term.name}</dt>
                    <TermPicture id={term.id} name={term.name} locale={locale} />
                    <dd className="glossary-term__definition">
                      <p>{term.definition}</p>
                      <MoreLinks
                        paths={term.seeAlso.filter((path) => !shared.includes(path))}
                        locale={locale}
                      />
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>
        )
      })}

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          <SiteClosing locale={locale} whatsappHref={whatsappHref} />
        </div>
      </section>
    </>
  )
}
