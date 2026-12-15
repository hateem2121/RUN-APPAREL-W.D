import type { Metadata } from 'next'
import { GuidePage } from '../../../../components/site/GuidePage'
import { getSiteSettings } from '../../../../lib/content'
import { guideAt } from '../../../../lib/guides'
import { buildMetadata } from '../../../../lib/seo'
import { templateProofScope, verifySubmissionProof } from '../../../../lib/submissionProof'
import { templateNotice } from '../../../../lib/templateDownload'

/** Rendered per request, like every page here (the layout reads the site settings). */
export const dynamic = 'force-dynamic'

/**
 * A buyer guide. The words are in `lib/guides.ts` (approved by the owner 2026-10-08) and the
 * layout in `components/site/GuidePage.tsx`; this file is only the address.
 *
 * ⚠️ THE FOLDER NAME IS THE ADDRESS, and it is public: it must equal this guide's `path` in
 * `guides.ts` and its entry in `GUIDE_PAGE_SOURCES`. `guides.test.ts` checks all three.
 *
 * It offers a free template (owner approved every word on 10 Dec 2026), so this is also the one place
 * a refused download's code (`?error=…`) becomes the form's message, as on the tech pack guide. A
 * page with a query string is never kept in the page store (`pageCache.mjs`), so a refusal's notice
 * is drawn for its visitor only.
 */
const PATH = '/guides/cost-to-start-an-activewear-brand'

export const metadata: Metadata = buildMetadata({
  title: guideAt(PATH).title,
  description: guideAt(PATH).description,
  path: PATH,
})

export default async function CostGuidePage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string
    sent?: string
    proof?: string | string[]
    fields?: string | string[]
  }>
}) {
  const [params, settings] = await Promise.all([searchParams, getSiteSettings()])
  const notice = templateNotice(params)
  const verifiedSubmission =
    notice?.kind === 'ok'
      ? await verifySubmissionProof(params.proof, templateProofScope('costing-sheet'))
      : false
  return (
    <GuidePage
      guide={guideAt(PATH)}
      notice={notice}
      verifiedSubmission={verifiedSubmission}
      whatsappNumber={settings.whatsappNumber}
    />
  )
}
