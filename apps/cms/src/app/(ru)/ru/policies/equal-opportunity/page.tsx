import type { Metadata } from 'next'
import { PolicyPageRoute } from '../../../../../components/site/PolicyPageRoute'
import { policyMetadata } from '../../../../../lib/routeMetadata'

/** Rendered per request, like every page here (the layout reads the site settings). */
export const dynamic = 'force-dynamic'

const PATH = '/policies/equal-opportunity'

export const metadata: Metadata = policyMetadata(PATH, 'ru')

export default function RussianEqualOpportunityPolicyPage() {
  return <PolicyPageRoute path={PATH} locale="ru" />
}
