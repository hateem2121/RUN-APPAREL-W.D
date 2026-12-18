import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The case-study index cards show each study's first studio render (visual audit, 17 Dec 2026),
 * found through the study's related garments. Live after #922 both cards still drew the shared
 * "Proof, not promises." graphic: the list query leaves `relatedProducts` out of its `select`
 * (#790, kept light for eight routes), so every study arrived with no garments. This fake
 * database does what Payload does with a `select`: a field it does not name is not returned.
 */
const payload = vi.hoisted(() => ({ findGlobal: vi.fn(), find: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn(async () => payload) }))
vi.mock('./reportCaught', () => ({ reportCaught: vi.fn(async () => {}) }))

const content = await import('./content')

const GARMENT = {
  id: 1,
  slug: 'core-hoodie',
  productName: 'Core Hoodie',
  productCode: 'RH-01',
  category: 'Hoodies',
  status: 'published',
  sortOrder: 1,
  colourways: [{ slug: 'black', name: 'Black', hex: '#111111' }],
}

const STUDY = {
  _status: 'published',
  slug: 'nordic-running-club-shell',
  title: 'Lightweight shell for a Nordic running club',
  description: 'Custom seam-sealed shells delivered in eight weeks.',
  firstPublishedAt: '2026-11-20T00:00:00.000Z',
  updatedAt: '2026-11-22T00:00:00.000Z',
  clientPermission: true,
  clientNamed: false,
  relatedProducts: [GARMENT],
}

beforeEach(() => {
  payload.find.mockReset()
  payload.find.mockImplementation(
    async (args: { collection: string; select?: Record<string, boolean> }) => {
      if (args.collection !== 'case-studies') return { docs: [] }
      const doc = args.select
        ? Object.fromEntries(Object.entries(STUDY).filter(([key]) => args.select?.[key]))
        : STUDY
      return { docs: [doc] }
    },
  )
})

describe('the case-study index knows each study’s garments', () => {
  it('the list query alone drops them (why the cards fell back to the share graphic)', async () => {
    const [study] = await content.getCaseStudies()
    expect(study?.garments).toEqual([])
  })

  it('getCaseStudiesWithGarments returns them, in list order', async () => {
    const [study] = await content.getCaseStudiesWithGarments()
    expect(study?.slug).toBe('nordic-running-club-shell')
    expect(study?.garments.map((garment) => garment.slug)).toEqual(['core-hoodie'])
  })

  it('both index pages read through it', () => {
    for (const page of [
      '../app/(frontend)/case-studies/page.tsx',
      '../app/(ru)/ru/case-studies/page.tsx',
    ]) {
      const code = readFileSync(new URL(page, import.meta.url), 'utf8')
      expect(code, page).toContain('getCaseStudiesWithGarments()')
    }
  })
})
