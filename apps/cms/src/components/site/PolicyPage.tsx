import { IntentLink as Link } from './IntentLink'
import { POLICY_ACTION, POLICY_CLOSING, type Policy } from '../../lib/policies'
import type { Locale } from '../../lib/locale'
import { POLICY_ACTION_RU, POLICY_CLOSING_RU } from '../../lib/policies.ru'
import { breadcrumbTrailJsonLd, webPageJsonLd } from '../../lib/structuredData'
import { Breadcrumb } from './Breadcrumb'
import { Byline } from './Byline'
import { Block, blockKey } from './GuidePage'
import { JsonLd } from './JsonLd'
import { OnThisPage } from './OnThisPage'
import { HeadlineFonts } from './HeadlineFonts'

/**
 * One policy page (PLAN.md D2), on the legal pages' layout: hero, "On this page" beside the
 * text from 900px, four sections in the owner's order. Every word comes from
 * `lib/policies.ts`, which the owner approved on 2026-10-07; this file only lays it out.
 * Blocks render through the guides' own renderer, so a policy page can say nothing a guide
 * block could not.
 *
 * ⚠️ THE CLOSING ACTION IS A SECONDARY LINK, never a new primary button (PLAN.md Part D):
 * the site's one primary label stays "Start a conversation". The closing sentence is the
 * owner's own, word for word (F20-12a).
 */

export function PolicyPage({ policy, locale = 'en' }: { policy: Policy; locale?: Locale }) {
  // Russian section (2026-11-15): `policy` is then the Russian policy (policies.ru.ts).
  const ru = locale === 'ru'
  const trail = [
    { name: ru ? 'Политики' : 'Policies', path: '/policies' },
    { name: policy.title, path: policy.path },
  ]
  return (
    <>
      <JsonLd data={webPageJsonLd(policy, locale)} />
      <JsonLd data={breadcrumbTrailJsonLd(trail, locale)} />

      <section className="site-hero">
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="site-container">
          {/* `hero-legal`: this headline never swaps fonts mid-visit (site.css, 2026-10-01).
              `display--long` where the headline runs long on a phone (base.css, VA-45). */}
          <Breadcrumb trail={trail} locale={locale} />
          <p className="label">{ru ? '[ Политика ]' : '[ Policy ]'}</p>
          <HeadlineFonts locale={locale} />
          <h1
            className={`display display--hero hero-legal${policy.headingAccent.length + policy.heading.length >= 36 ? ' display--long' : ''}`}
          >
            {policy.heading} <span className="serif-accent">{policy.headingAccent}</span>
          </h1>
          <p className="site-lede">{policy.lede}</p>
          {/* "Written by HR, RUN APPAREL" beside the date the owner approved the words (2026-10-08;
              the date was a line of its own before). `bylines.test.ts` holds it to lastReviewed. */}
          <Byline path={policy.path} dateLabel="Last reviewed" locale={locale} />
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container legal">
          <OnThisPage
            sections={policy.sections.map(({ id, heading }) => ({ id, title: heading }))}
            locale={locale}
          />
          <div className="prose legal__body">
            {policy.sections.map((s) => (
              <div key={s.id}>
                <h2 className="product-card__name prose__heading" id={s.id}>
                  {s.heading}
                </h2>
                {s.blocks.map((block) => (
                  <Block key={blockKey(block)} block={block} locale={locale} />
                ))}
              </div>
            ))}
            <p className="policy-closing">{ru ? POLICY_CLOSING_RU : POLICY_CLOSING}</p>
            <div className="site-actions">
              <Link className="btn btn--ghost" href="/contact#inquiry">
                {ru ? POLICY_ACTION_RU : POLICY_ACTION}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
