import type { Metadata } from 'next'
import { SiteClosing } from '../../../components/site/ArticleParts'
import { GuideCard } from '../../../components/site/GuideCard'
import { GuideLinks, guideTemplateId } from '../../../components/site/GuidePage'
import { JsonLd } from '../../../components/site/JsonLd'
import { TemplateShelf } from '../../../components/site/TemplateShelf'
import { GUIDES_INDEX } from '../../../lib/guides'
import { guidesByTopic, topicId } from '../../../lib/guideTopics'
import { buildMetadata, metaTitleOf } from '../../../lib/seo'
import { breadcrumbJsonLd, guidesCollectionJsonLd } from '../../../lib/structuredData'

/**
 * The guides' index: the page the footer's "Guides" link opens (owner, 2026-09-30).
 * It shows each guide's own title and description from `lib/guides.ts`, so it says nothing
 * the guides do not.
 *
 * ⚠️ EACH GUIDE APPEARS ONCE (visual audit VA-47, 2026-10-02): as a card that is one link. The
 * index used to list every guide twice, as a card with a button and again as a chip in the list
 * at the foot of the page. The foot of the page now carries only the links the cards do not
 * repeat, the four buyer pages; the guide pages themselves still list their sibling guides.
 *
 * No database read of its own, but still rendered per request like every other page here:
 * the layout reads the site settings, and `(frontend)/page.tsx` records why that cannot be
 * prerendered.
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = buildMetadata({
  title: metaTitleOf(GUIDES_INDEX),
  description: GUIDES_INDEX.description,
  path: GUIDES_INDEX.path,
})

export default function GuidesPage() {
  const topics = guidesByTopic()
  const guides = topics.flatMap((topic) => topic.guides)
  return (
    <>
      <JsonLd data={breadcrumbJsonLd({ title: 'Guides', path: GUIDES_INDEX.path })} />
      <JsonLd data={guidesCollectionJsonLd(GUIDES_INDEX, guides)} />
      <section className="site-hero">
        <div className="blueprint site-hero__grid" aria-hidden="true" />
        <div className="site-container">
          <p className="label">[ Buyer guides ]</p>
          <h1 className="display display--hero">
            {GUIDES_INDEX.heading}{' '}
            <span className="serif-accent">{GUIDES_INDEX.headingAccent}</span>
          </h1>
          <p className="site-lede">{GUIDES_INDEX.lede}</p>
        </div>
      </section>

      <TemplateShelf locale="en" />

      {/* Five groups under the owner's names (28 Nov 2026, `lib/guideTopics.ts`), in one section:
          30 identical boxes in one block made a buyer read every title to find one. */}
      <section className="site-section" data-site-reveal>
        <div className="site-container guide-topics">
          {topics.map((topic) => (
            <section key={topic.name} className="guide-topic" aria-labelledby={topicId(topic.name)}>
              <h2 className="subhead guide-topic__name" id={topicId(topic.name)}>
                {topic.name}
              </h2>
              <ul className="guide-grid">
                {topic.guides.map((guide) => (
                  <GuideCard
                    key={guide.path}
                    guide={guide}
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
          <SiteClosing locale="en" requestSample />
          <GuideLinks current={GUIDES_INDEX.path} guides={false} />
        </div>
      </section>
    </>
  )
}
