import '../../app/(frontend)/guides.css'
import { getProductCards, getSiteSettings } from '../../lib/content'
import type { Locale } from '../../lib/locale'
import { guideAtForLocale } from '../../lib/routeMetadata'
import { templateProofScope, verifySubmissionProof } from '../../lib/submissionProof'
import { TEMPLATE_CATALOG, TEMPLATE_IDS } from '../../lib/templateCatalog'
import { templateNotice } from '../../lib/templateDownload'
import { GuidePage } from './GuidePage'

/** Query parameters forwarded from Next.js template-download guide routes. */
export type TemplateGuideSearchParams = Promise<{
  error?: string
  sent?: string
  /** Signed submission proof (#855): only a valid one for this guide's template counts as a lead. */
  proof?: string | string[]
  fields?: string | string[]
}>

/**
 * Shared server shells for buyer guide routes (English and Russian).
 *
 * The guides' own stylesheets are imported here and not in `GuidePage.tsx`, which the policy, community
 * and case study pages also load for its `Block`. The sample tiles bring their own (`SampleBoard.tsx`).
 *
 * Keep this module free of any static import of `LiveGarment` or `@google/model-viewer` so
 * `GuideLiveGarment.test.ts` continues to guarantee zero 3D loader code in guide bundles.
 */
export function GuidePlainRoute({ path, locale = 'en' }: { path: string; locale?: Locale }) {
  return <GuidePage guide={guideAtForLocale(path, locale)} locale={locale} />
}

/** Guide route shell that loads the live product catalogue for reference garment links/cards. */
export async function GuideCardsRoute({ path, locale = 'en' }: { path: string; locale?: Locale }) {
  return (
    <GuidePage
      guide={guideAtForLocale(path, locale)}
      cards={await getProductCards(locale)}
      locale={locale}
    />
  )
}

/**
 * Guide route shell for guides offering a free template download form (`?error=…` / `?sent=1`).
 * Each route's `page.tsx` still accepts `searchParams` directly and forwards it here so
 * `pageCache.test.ts` continues to inventory the exact query-reading routes.
 */
export async function GuideTemplateRoute({
  path,
  searchParams,
  locale = 'en',
}: {
  path: string
  searchParams: TemplateGuideSearchParams
  locale?: Locale
}) {
  const [params, settings] = await Promise.all([searchParams, getSiteSettings()])
  const notice = templateNotice(params, locale)
  // #855, moved here from the eight page files when #822 made them thin shells: the lead event
  // fires only for a proof signed for THIS guide's template, so a hand-typed `?sent=1` is not a lead.
  const template = TEMPLATE_IDS.find((id) => TEMPLATE_CATALOG[id].page === path)
  const verifiedSubmission =
    notice?.kind === 'ok' && template
      ? await verifySubmissionProof(params.proof, templateProofScope(template))
      : false
  return (
    <GuidePage
      guide={guideAtForLocale(path, locale)}
      notice={notice}
      verifiedSubmission={verifiedSubmission}
      whatsappNumber={settings.whatsappNumber}
      locale={locale}
    />
  )
}
