import type { Metadata } from 'next'
import {
  GuideTemplateRoute,
  type TemplateGuideSearchParams,
} from '../../../../../components/site/GuideRoute'
import { guideMetadata } from '../../../../../lib/routeMetadata'

/** Rendered per request, like every page here (the layout reads the site settings). */
export const dynamic = 'force-dynamic'

const PATH = '/guides/tech-pack-template'

export const metadata: Metadata = guideMetadata(PATH, 'ru')

export default function TechPackTemplatePage({
  searchParams,
}: {
  searchParams: TemplateGuideSearchParams
}) {
  return <GuideTemplateRoute path={PATH} searchParams={searchParams} locale="ru" />
}
