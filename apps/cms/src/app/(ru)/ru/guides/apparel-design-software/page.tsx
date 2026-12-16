import type { Metadata } from 'next'
import { GuidePlainRoute } from '../../../../../components/site/GuideRoute'
import { guideMetadata } from '../../../../../lib/routeMetadata'

/** Rendered per request, like every page here (the layout reads the site settings). */
export const dynamic = 'force-dynamic'

const PATH = '/guides/apparel-design-software'

export const metadata: Metadata = guideMetadata(PATH, 'ru')

export default function ApparelDesignSoftwarePage() {
  return <GuidePlainRoute path={PATH} locale="ru" />
}
