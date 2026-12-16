import type { Metadata } from 'next'
import { FaqTopicRoute } from '../../../../../components/site/FaqTopicRoute'
import { faqTopicMetadata } from '../../../../../lib/routeMetadata'

/** Rendered per request, like every page here (the layout reads the site settings). */
export const dynamic = 'force-dynamic'

const PATH = '/faq/shipping-and-importing'

export const metadata: Metadata = faqTopicMetadata(PATH, 'ru')

export default function RussianFaqShippingImportingPage() {
  return <FaqTopicRoute path={PATH} locale="ru" />
}
