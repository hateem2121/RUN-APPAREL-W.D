import type { MetadataRoute } from 'next'
import { clientQuotes } from '../lib/caseStudyPublic'
import { caseStudyRenders } from '../lib/caseStudyRenders'
import { getCaseStudiesWithGarments, getJournalPosts, getProductCards } from '../lib/content'
import { materialPictures } from '../lib/materialPictures'
import { searchVisibility } from '../lib/searchVisibility'
import { sitemapFor } from '../lib/sitemapEntries'
import { SITE_ORIGIN } from '../lib/seo'

/**
 * `/sitemap.xml` for the whole site: its own pages, then each garment once, at its default
 * colour, with every colour's picture (since 2026-10-08; `sitemapFor` says why).
 *
 * ⚠️ THE GARMENTS JOINED ON 2026-09-28, when they moved from viewer.wear-run.help onto
 * this host at `/products/<product>/<colour>` (a sitemap may only speak for the host that
 * serves it, so until then they could not be listed here). `sitemapFor` says which URLs.
 *
 * ⚠️ THE DATABASE IS NOT ALLOWED TO BREAK THIS FILE. An earlier draft that read products
 * was dropped for making the sitemap fail whenever D1 was unhappy. `getProductCards`
 * never throws: a D1 failure returns no cards, and the sitemap still lists the site's
 * own pages.
 *
 * ⚠️ `lastModified` ONLY WHERE THE DATABASE HOLDS A REAL DATE (garments, since 2026-09-30):
 * a date nobody updates is worse than no date, because a crawler believes it. Next omits the
 * field entirely when it is absent, which is what the five site pages want.
 *
 * ⚠️ Must live at `src/app/`, outside both route groups — see the note in robots.ts.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Empty while the site is hidden — see searchVisibility.ts. An empty urlset is valid
  // XML and is what a crawler should see for a site carrying noindex.
  // The Journal and the case studies (2026-10-07): published ones only, read like the
  // garments by readers that never throw; both hubs are listed even with none (owner,
  // 2026-10-07: "Show them right away").
  const [garments, posts, caseStudies] = await Promise.all([
    getProductCards(),
    getJournalPosts(),
    getCaseStudiesWithGarments(),
  ])
  // The quotes the home page and the buyer pages show date those pages too (10 Dec 2026).
  return sitemapFor(await searchVisibility(), SITE_ORIGIN, garments, {
    posts,
    // With the studio renders each one shows (24 Dec 2026): its own photos, then its garments'.
    caseStudies: caseStudies.map((study) => ({
      ...study,
      images: [...study.images, ...caseStudyRenders(study.garments, garments)],
    })),
    quotes: clientQuotes(caseStudies),
    materials: materialPictures(SITE_ORIGIN, garments),
  })
}
