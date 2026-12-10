import { templateDownloadPost } from '../../../../../lib/templateDownloadRoute'

export const dynamic = 'force-dynamic'

/**
 * `POST /guides/sportswear-pattern-making/download` — the free size chart and grading template's
 * only way out (owner approved every word on 10 Dec 2026). The tech pack template's route, shared:
 * `lib/templateDownloadRoute.ts` explains it, and `lib/templateDownloadRoute.test.ts` holds this
 * one to its template.
 */
export const POST = templateDownloadPost('size-chart')
