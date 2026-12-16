import { getProductCards, getSiteSettings } from '../../lib/content'
import type { Locale } from '../../lib/locale'
import { guideAtForLocale } from '../../lib/routeMetadata'
import { templateNotice } from '../../lib/templateDownload'
import { GuidePage } from './GuidePage'

/** Query parameters forwarded from Next.js template-download guide routes. */
export type TemplateGuideSearchParams = Promise<{
  error?: string
  sent?: string
  fields?: string | string[]
}>

/**
 * Shared server shells for buyer guide routes (English and Russian).
 *
 * Keep this module free of any static import of `LiveGarment` or `@google/model-viewer` so
 * `GuideLiveGarment.test.ts` continues to guarantee zero 3D loader code in guide bundles.
 */
export function GuidePlainRoute({ path, locale = 'en' }: { path: string; locale?: Locale }) {
  return <GuidePage guide={guideAtForLocale(path, locale)} locale={locale} />
}

/** Guide route shell that loads the live product catalogue for reference garment links/cards. */
export async function GuideCardsRoute({ path, locale = 'en' }: { path: string; locale?: Locale }) {
  return (
    <GuidePage
      guide={guideAtForLocale(path, locale)}
      cards={await getProductCards()}
      locale={locale}
    />
  )
}

/**
 * Guide route shell for guides offering a free template download form (`?error=…` / `?sent=1`).
 * Each route's `page.tsx` still accepts `searchParams` directly and forwards it here so
 * `pageCache.test.ts` continues to inventory the exact query-reading routes.
 */
export async function GuideTemplateRoute({
  path,
  searchParams,
  locale = 'en',
}: {
  path: string
  searchParams: TemplateGuideSearchParams
  locale?: Locale
}) {
  const [params, settings] = await Promise.all([searchParams, getSiteSettings()])
  return (
    <GuidePage
      guide={guideAtForLocale(path, locale)}
      notice={templateNotice(params, locale)}
      whatsappNumber={settings.whatsappNumber}
      locale={locale}
    />
  )
}
