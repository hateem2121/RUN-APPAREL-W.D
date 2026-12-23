'use client'

import dynamic from 'next/dynamic'

/**
 * The guides' two scripted blocks, each in a script file of its own that only a page holding the
 * block asks for. Every guide is drawn by `GuidePage.tsx` and the case studies' hub takes a part from
 * it; imported there directly, the calculators and the template form with its list of countries came
 * to all of them. `e2e/guideParts.spec.ts` holds both halves: not downloaded, and still drawn.
 * On /guides/aql-inspection, which holds neither: 252.4 kB of script before, 234.7 kB like this
 * (gzip, 23 Dec 2026).
 *
 * ⚠️ A CLIENT FILE, BECAUSE NEXT SPLITS NOTHING HERE OTHERWISE: "When a Server Component dynamically
 * imports a Client Component, automatic code splitting is currently not supported" (Next.js docs,
 * Lazy Loading, read 23 Dec 2026). Both are still drawn on the server, so the page is whole
 * without them.
 */
export const GuideToolBlock = dynamic(() => import('./GuideTools').then((m) => m.GuideToolBlock))

export const TemplateDownload = dynamic(() =>
  import('./TemplateDownload').then((m) => m.TemplateDownload),
)
