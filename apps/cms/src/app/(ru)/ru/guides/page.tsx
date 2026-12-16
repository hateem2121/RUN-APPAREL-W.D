// The Russian twin of app/(frontend)/guides/page.tsx (Russian section, 2026-11-15): the same page,
// every guide in the English order, each the Russian guide at the same path (lib/i18n/ruNames.ts).
import type { Metadata } from 'next'
import { SiteClosing } from '../../../../components/site/ArticleParts'
import { GuideCard } from '../../../../components/site/GuideCard'
import { GuideLinks, guideTemplateId } from '../../../../components/site/GuidePage'
import { HeadlineFonts } from '../../../../components/site/HeadlineFonts'
import { JsonLd } from '../../../../components/site/JsonLd'
import { TemplateShelf } from '../../../../components/site/TemplateShelf'
import { guidesByTopic, topicId } from '../../../../lib/guideTopics'
import { GUIDES_INDEX_RU, guideAtRu } from '../../../../lib/i18n/ruNames'
import { t } from '../../../../lib/i18n/ui'
import { buildMetadata, metaTitleOf } from '../../../../lib/seo'
import { breadcrumbJsonLd, guidesCollectionJsonLd } from '../../../../lib/structuredData'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = buildMetadata({
  title: metaTitleOf(GUIDES_INDEX_RU),
  description: GUIDES_INDEX_RU.description,
  path: GUIDES_INDEX_RU.path,
  locale: 'ru',
})

export default function RussianGuidesPage() {
  const topics = guidesByTopic()
  const guides = topics.flatMap((topic) => topic.guides.map((guide) => guideAtRu(guide.path)))
  return (
    <>
      <JsonLd data={breadcrumbJsonLd({ title: 'Руководства', path: GUIDES_INDEX_RU.path }, 'ru')} />
      <JsonLd data={guidesCollectionJsonLd(GUIDES_INDEX_RU, guides, 'ru')} />
      <section className="site-hero">
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="site-container">
          <p className="label">{t('ru', '[ Buyer guides ]')}</p>
          {/* `hero-legal`: this headline never swaps fonts (site.css, "The guide headlines never swap").
              Measured on the live site, 23 Nov 2026: about half a second after load the Cyrillic
              face arrived, the headline re-wrapped (100px, 117px, back to 100px tall) and the page
              under it moved up to 70px: layout shift 0.04, 0.47 and 0.48 in three runs at 1440px,
              0.03 to 0.06 on a phone. The English list measured 0 and is unchanged. The Russian
              guides, policy and buyer pages already draw their headlines this way. */}
          <HeadlineFonts locale="ru" />
          <h1 className="display display--hero hero-legal">
            {GUIDES_INDEX_RU.heading}{' '}
            <span className="serif-accent">{GUIDES_INDEX_RU.headingAccent}</span>
          </h1>
          <p className="site-lede">{GUIDES_INDEX_RU.lede}</p>
        </div>
      </section>

      <TemplateShelf locale="ru" />

      <section className="site-section" data-site-reveal>
        <div className="site-container guide-topics">
          {/* The English index's five groups (lib/guideTopics.ts), named in Russian. */}
          {topics.map((topic) => (
            <section key={topic.name} className="guide-topic" aria-labelledby={topicId(topic.name)}>
              <h2 className="subhead guide-topic__name" id={topicId(topic.name)}>
                {topic.nameRu}
              </h2>
              <ul className="guide-grid">
                {topic.guides.map((guide) => (
                  <GuideCard
                    key={guide.path}
                    guide={guideAtRu(guide.path)}
                    locale="ru"
                    level="h3"
                    hasTemplate={Boolean(guideTemplateId(guide))}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>

      <section className="site-section" data-site-reveal>
        <div className="site-container">
          <SiteClosing locale="ru" requestSample />
          <GuideLinks current={GUIDES_INDEX_RU.path} guides={false} locale="ru" />
        </div>
      </section>
    </>
  )
}
