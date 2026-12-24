/** Types for `live-garment-writes-lib.mjs`, so `apps/cms/src/liveGarmentWrites.test.ts` is typed. */

export function swapProblems(input: {
  product: {
    status?: unknown
    glbAsset?: unknown
    colourways?: Array<{ variantId?: unknown }>
  }
  mediaId: number
  media: { filesize?: unknown; mimeType?: unknown }
  servedBytes: number
  fileColours: string[]
}): string[]

export function renderRows<R extends Record<string, unknown>>(
  rows: R[],
  bySlug: Record<string, number>,
  screenBySlug?: Record<string, number>,
): Array<R & { renderImage?: number; renderScreen?: number }> | { error: string }

export function screenCopyFor(renderFilename: string): string

export function renderFolderProblems(files: string[], slug: string, colourSlugs: string[]): string[]

export function screenCopyProblem(storedRender: string, storedCopy: string): string | null

export function attachReadBackProblems(
  before: Array<Record<string, unknown>>,
  after: Array<Record<string, unknown>>,
  bySlug: Record<string, number>,
  screenBySlug?: Record<string, number>,
): string[]

export function comingSoonRows(
  plan: {
    colours?: Array<{ variantId?: unknown; displayName?: unknown; slug?: unknown; hex?: unknown }>
  },
  productName: string,
):
  | {
      rows: Array<{
        variantId: string
        displayName: string
        slug: string
        hexSwatch: string
        altText: string
        active: true
      }>
    }
  | { error: string }

export function productTextPlan(
  dataset: Array<{ slug?: unknown; shortDescription?: unknown; performanceFeatures?: unknown }>,
  slug: string,
  product: {
    status?: unknown
    shortDescription?: unknown
    performanceFeatures?: Array<{ feature?: unknown }>
  } | null,
  live?: {
    published?: boolean
    translated?: string
    hasNote?: (feature: string) => boolean
  },
):
  | { refuse: string }
  | {
      sameText: boolean
      sameFeatures: boolean
      was: unknown[]
      body: { shortDescription: string; performanceFeatures: Array<{ feature: string }> } | null
    }

export function productTextReadBackProblems(
  sent: { shortDescription: string; performanceFeatures: Array<{ feature: string }> },
  before: { slug?: unknown; status?: unknown },
  stored:
    | {
        slug?: unknown
        status?: unknown
        shortDescription?: unknown
        performanceFeatures?: Array<{ feature?: unknown }>
      }
    | null
    | undefined,
): string[]

export interface NewDesignRow {
  variantId: string
  displayName: string
  slug: string
  hexSwatch: string
  altText: string
  active: true
}

export function newDesignPlan(input: {
  product: Record<string, unknown> | null
  dataset: Array<Record<string, unknown>>
  slug: string
  namePlan:
    | {
        colours?: Array<{
          variantId?: unknown
          displayName?: unknown
          slug?: unknown
          hex?: unknown
        }>
      }
    | undefined
  fileColours: string[]
  forward: (colourSlug: string) => string
  translated?: string
  hasNote?: (feature: string) => boolean
  copy:
    | {
        intro: { en: string }
        steps: ReadonlyArray<{ titleEn: string; bodyEn: string }>
      }
    | undefined
}): { problems: string[]; rows?: NewDesignRow[]; facts?: Record<string, unknown> }

export function newDesignReadBackProblems(
  before: Record<string, unknown>,
  sent: Record<string, unknown>,
  stored: Record<string, unknown> | null | undefined,
): string[]

export function lexicalParagraph(text: string): { root: Record<string, unknown> }
