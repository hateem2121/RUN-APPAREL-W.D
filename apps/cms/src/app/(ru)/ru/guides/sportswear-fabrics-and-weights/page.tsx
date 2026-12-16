import type { Metadata } from 'next'
import { GuideCardsRoute } from '../../../../../components/site/GuideRoute'
import { guideMetadata } from '../../../../../lib/routeMetadata'

/** Rendered per request, like every page here (the layout reads the site settings). */
export const dynamic = 'force-dynamic'

const PATH = '/guides/sportswear-fabrics-and-weights'

export const metadata: Metadata = guideMetadata(PATH, 'ru')

export default function FabricsGuidePage() {
  return <GuideCardsRoute path={PATH} locale="ru" />
}
