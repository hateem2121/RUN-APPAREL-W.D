import { templateDownloadPost } from '../../../../../lib/templateDownloadRoute'

export const dynamic = 'force-dynamic'

/**
 * `POST /guides/tech-pack-template/download` — the free tech-pack template's only way out (C1, owner
 * approved 6 Nov 2026: "an email address is required to download; each email is saved in the CMS and
 * also emailed to the owner"). Its behaviour, unchanged, is shared with the three templates of
 * 10 Dec 2026 in `lib/templateDownloadRoute.ts`, which explains it; `route.test.ts` here still holds
 * it end to end.
 */
export const POST = templateDownloadPost('tech-pack')
