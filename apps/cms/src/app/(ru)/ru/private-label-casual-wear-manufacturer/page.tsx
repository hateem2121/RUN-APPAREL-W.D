import type { Metadata } from 'next'
import { FamilyPageRoute } from '../../../../components/site/FamilyPageRoute'
import { familyPageMetadata } from '../../../../lib/routeMetadata'

/** Read at request time: the garments come from the database (see `(frontend)/page.tsx`). */
export const dynamic = 'force-dynamic'

const PATH = '/private-label-casual-wear-manufacturer'

export const metadata: Metadata = familyPageMetadata(PATH, 'ru')

export default function RussianCasualWearPage() {
  return <FamilyPageRoute path={PATH} locale="ru" />
}
