import type { Metadata } from 'next'
import { FaqTopicRoute } from '../../../../../components/site/FaqTopicRoute'
import { faqTopicMetadata } from '../../../../../lib/routeMetadata'

/** Rendered per request, like every page here (the layout reads the site settings). */
export const dynamic = 'force-dynamic'

const PATH = '/faq/working-with-us'

export const metadata: Metadata = faqTopicMetadata(PATH, 'ru')

export default function RussianFaqWorkingWithUsPage() {
  return <FaqTopicRoute path={PATH} locale="ru" />
}
