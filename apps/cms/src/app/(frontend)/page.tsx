import type { Metadata } from 'next'
import { HomePageView } from '../../components/site/HomePage'
import { HOME_DESCRIPTION, HOME_TITLE } from '../../lib/pageDescriptions'
import { buildMetadata } from '../../lib/seo'

/**
 * ⚠️ `force-dynamic` IS NOT OPTIONAL. `resolveCloudflareEnv()` returns null during
 * `next build` — no D1 binding exists in the build phase — so any attempt to
 * pre-render this page reads an absent database. The content helpers also swallow the
 * throw, but that only converts a crash into a blank page; this is what stops the
 * attempt happening at all.
 */
export const dynamic = 'force-dynamic'

const TITLE = HOME_TITLE

/**
 * Meta's domain-verification token for wear-run.com, copied from Meta Business Suite → Domains
 * on 2026-12-08 (business portfolio "RUN Apparel"). The owner chose the meta tag over a DNS
 * record that day. ⚠️ KEEP IT: Meta re-checks the tag later, and the domain falls back to "Not
 * verified" when it is gone. It must be in the HTML the server sends for `/` (Meta's crawler
 * runs no JavaScript); it is, because every visitor gets a finished `<head>`
 * (`htmlLimitedBots` in next.config.mjs). Only the root page needs it: the English home, not /ru.
 * Not exported: Next refuses extra exports from a page file. `e2e/metaDomainVerification.spec.ts`
 * reads it off the wire.
 */
const FACEBOOK_DOMAIN_VERIFICATION = '0ayx7ip81xc3t4fccp0t02ek5qh7zc'

/**
 * Pinterest's tag that ties wear-run.com to the account "thecuttingmat", copied from Pinterest →
 * Settings → Link to Pinterest on 2026-12-24 (owner: a tag, no DNS change). Pinterest says it may
 * go once the site is claimed (help.pinterest.com/en/business/article/claim-your-website, read that
 * day); it stays, so a later re-check still finds it.
 */
const PINTEREST_DOMAIN_VERIFICATION = '047fb1c87e93251a5c43fcd777f053cc'

export const metadata: Metadata = {
  ...buildMetadata({ title: TITLE, description: HOME_DESCRIPTION, path: '/' }),
  // The template in layout.tsx would render "RUN APPAREL — … — RUN APPAREL".
  title: { absolute: TITLE },
  verification: {
    other: {
      'facebook-domain-verification': FACEBOOK_DOMAIN_VERIFICATION,
      'p:domain_verify': PINTEREST_DOMAIN_VERIFICATION,
    },
  },
}

/**
 * The page is drawn by `HomePageView` in `components/site/HomePage.tsx` (since 2026-11-15), which
 * the Russian home at /ru draws too; this file is the English address and its metadata.
 */
export default async function HomePage() {
  return <HomePageView />
}
