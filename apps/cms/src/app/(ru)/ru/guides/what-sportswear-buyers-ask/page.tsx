import type { Metadata } from 'next'
import { GuideCardsRoute } from '../../../../../components/site/GuideRoute'
import { JsonLd } from '../../../../../components/site/JsonLd'
import { COUNT_DATE_ISO, CSV_PATH, WINDOW_START_ISO } from '../../../../../lib/buyerQuestions'
import { guideAtForLocale, guideMetadata } from '../../../../../lib/routeMetadata'
import { buyerQuestionsDatasetJsonLd } from '../../../../../lib/structuredData'

/** Rendered per request, like every page here (the layout reads the site settings). */
export const dynamic = 'force-dynamic'

const PATH = '/guides/what-sportswear-buyers-ask'

export const metadata: Metadata = guideMetadata(PATH, 'ru')

export default function WhatSportswearBuyersAskPage() {
  const guide = guideAtForLocale(PATH, 'ru')
  return (
    <>
      {/* The counts as a Dataset (C7 editorial call 4), beside the guide's own article markup. */}
      <JsonLd
        data={buyerQuestionsDatasetJsonLd(
          guide,
          { start: WINDOW_START_ISO, end: COUNT_DATE_ISO },
          CSV_PATH,
          'ru',
        )}
      />
      <GuideCardsRoute path={PATH} locale="ru" />
    </>
  )
}
