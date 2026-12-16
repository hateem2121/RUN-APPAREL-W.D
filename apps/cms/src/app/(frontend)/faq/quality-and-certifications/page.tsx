import type { Metadata } from 'next'
import { FaqTopicRoute } from '../../../../components/site/FaqTopicRoute'
import { faqTopicMetadata } from '../../../../lib/routeMetadata'

/** Rendered per request, like every page here (the layout reads the site settings). */
export const dynamic = 'force-dynamic'

const PATH = '/faq/quality-and-certifications'

export const metadata: Metadata = faqTopicMetadata(PATH)

export default function FaqQualityCertificationsPage() {
  return <FaqTopicRoute path={PATH} />
}
