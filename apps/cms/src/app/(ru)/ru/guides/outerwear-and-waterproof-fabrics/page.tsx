import type { Metadata } from 'next'
import { GuideCardsRoute } from '../../../../../components/site/GuideRoute'
import { guideMetadata } from '../../../../../lib/routeMetadata'

/** Rendered per request, like every page here (the layout reads the site settings). */
export const dynamic = 'force-dynamic'

const PATH = '/guides/outerwear-and-waterproof-fabrics'

export const metadata: Metadata = guideMetadata(PATH, 'ru')

export default function OuterwearAndWaterproofFabricsPage() {
  return <GuideCardsRoute path={PATH} locale="ru" />
}
