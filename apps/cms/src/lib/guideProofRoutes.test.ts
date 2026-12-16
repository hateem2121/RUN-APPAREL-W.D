import { DEFAULT_SITE_SETTINGS } from '@run-apparel/shared'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_FOOTER, type PublicSiteSettings } from './projectPublic'
import { INQUIRY_PROOF_SCOPE, signSubmissionProof, templateProofScope } from './submissionProof'
import type { TemplateGuideSearchParams } from '../components/site/GuideRoute'
import type { TemplateId } from './templateCatalog'

const settings: PublicSiteSettings = {
  ...DEFAULT_SITE_SETTINGS,
  logoUrl: null,
  logoMimeType: null,
  footer: EMPTY_FOOTER,
  familyLists: {},
}

vi.mock('./content', () => ({
  getSiteSettings: async () => settings,
  getProductCards: async () => [],
}))

import CostGuidePageEn from '../app/(frontend)/guides/cost-to-start-an-activewear-brand/page'
import VettingGuidePageEn from '../app/(frontend)/guides/how-to-vet-a-clothing-manufacturer/page'
import PatternGuidePageEn from '../app/(frontend)/guides/sportswear-pattern-making/page'
import TechPackGuidePageEn from '../app/(frontend)/guides/tech-pack-template/page'
import CostGuidePageRu from '../app/(ru)/ru/guides/cost-to-start-an-activewear-brand/page'
import VettingGuidePageRu from '../app/(ru)/ru/guides/how-to-vet-a-clothing-manufacturer/page'
import PatternGuidePageRu from '../app/(ru)/ru/guides/sportswear-pattern-making/page'
import TechPackGuidePageRu from '../app/(ru)/ru/guides/tech-pack-template/page'

type GuideRouteEntry = {
  label: string
  template: TemplateId
  otherTemplate: TemplateId
  /** A thin page shell (#822) returning the shared <GuideTemplateRoute> element. */
  page: (props: { searchParams: TemplateGuideSearchParams }) => ReactElement
}

const GUIDE_ROUTES: readonly GuideRouteEntry[] = [
  {
    label: '/guides/tech-pack-template',
    template: 'tech-pack',
    otherTemplate: 'size-chart',
    page: TechPackGuidePageEn,
  },
  {
    label: '/guides/sportswear-pattern-making',
    template: 'size-chart',
    otherTemplate: 'tech-pack',
    page: PatternGuidePageEn,
  },
  {
    label: '/guides/cost-to-start-an-activewear-brand',
    template: 'costing-sheet',
    otherTemplate: 'tech-pack',
    page: CostGuidePageEn,
  },
  {
    label: '/guides/how-to-vet-a-clothing-manufacturer',
    template: 'factory-checklist',
    otherTemplate: 'tech-pack',
    page: VettingGuidePageEn,
  },
  {
    label: '/ru/guides/tech-pack-template',
    template: 'tech-pack',
    otherTemplate: 'size-chart',
    page: TechPackGuidePageRu,
  },
  {
    label: '/ru/guides/sportswear-pattern-making',
    template: 'size-chart',
    otherTemplate: 'tech-pack',
    page: PatternGuidePageRu,
  },
  {
    label: '/ru/guides/cost-to-start-an-activewear-brand',
    template: 'costing-sheet',
    otherTemplate: 'tech-pack',
    page: CostGuidePageRu,
  },
  {
    label: '/ru/guides/how-to-vet-a-clothing-manufacturer',
    template: 'factory-checklist',
    otherTemplate: 'tech-pack',
    page: VettingGuidePageRu,
  },
]

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('all eight EN and RU guide routes verify scoped HMAC proofs server-side', () => {
  const SECRET = 'guide-routes-proof-secret-123456'

  it.each(GUIDE_ROUTES)(
    '$label passes verifiedSubmission=true only for a valid $template proof',
    async ({ template, otherTemplate, page }) => {
      vi.stubEnv('PAYLOAD_SECRET', SECRET)

      const validProof = (await signSubmissionProof(templateProofScope(template))) as string
      const expiredProof = (await signSubmissionProof(templateProofScope(template), {
        now: Date.now() - 10 * 60 * 1000,
      })) as string
      const wrongTemplateProof = (await signSubmissionProof(
        templateProofScope(otherTemplate),
      )) as string
      const inquiryProof = (await signSubmissionProof(INQUIRY_PROOF_SCOPE)) as string
      const tamperedProof = `${validProof.slice(0, -1)}${validProof.endsWith('A') ? 'B' : 'A'}`

      const cases: Array<[string, string | undefined, boolean]> = [
        ['valid matching proof', validProof, true],
        ['missing proof', undefined, false],
        ['expired proof', expiredProof, false],
        ['tampered proof', tamperedProof, false],
        ['wrong template proof', wrongTemplateProof, false],
        ['inquiry-scoped proof', inquiryProof, false],
      ]

      for (const [label, proof, expected] of cases) {
        // Since #822 each page is a thin shell returning <GuideTemplateRoute>; run that shared
        // route to reach the <GuidePage> element whose props carry the verdict.
        const shell = page({
          searchParams: Promise.resolve({ sent: '1', ...(proof ? { proof } : {}) }),
        })
        const route = shell.type as unknown as (
          props: unknown,
        ) => Promise<
          ReactElement<{ verifiedSubmission?: boolean; notice?: { kind: string } | null }>
        >
        const element = await route(shell.props)
        expect(element.props.notice?.kind, `${label}: confirmation notice stays visible`).toBe('ok')
        expect(element.props.verifiedSubmission, label).toBe(expected)
      }
    },
  )
})
