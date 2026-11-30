/** Types for `poster-sizes.mjs`, so a TypeScript test can import it (same shape as live-products.d.mts). */

export interface PosterSample {
  slug: string
  colour: string
  /** The product's `category`, e.g. "Sportswear" — posters are judged within this group. */
  family: string
  bytes: number
}

export interface OwnerException {
  /** A LIVE_PRODUCTS slug. */
  product: string
  maxRatio: number
  reason: string
}

export type PosterVerdict = 'ok' | 'excepted' | 'flagged'

export interface JudgedPoster extends PosterSample {
  /** `bytes` divided by its family's median. */
  ratio: number
  verdict: PosterVerdict
  note: string
}

export interface PosterJudgement {
  rows: JudgedPoster[]
  /** Family name -> median bytes. */
  medians: Record<string, number>
  flagged: JudgedPoster[]
  excepted: JudgedPoster[]
}

export declare const FLAG_AT: number
export declare const OWNER_EXCEPTIONS: OwnerException[]
/** Family name -> median bytes, frozen on BASELINE_MEASURED. */
export declare const BASELINE_MEDIANS: Record<string, number>
export declare const BASELINE_MEASURED: string
/** 0 for an empty list; the mean of the two middle values for an even count. */
export declare function median(values: number[]): number
export declare function judgePosters(
  posters: PosterSample[],
  options?: { exceptions?: OwnerException[]; baseline?: Record<string, number> },
): PosterJudgement

export type ModelUrlResolution = { url: string } | { error: string }

export declare function modelUrlFromPayload(body: unknown): ModelUrlResolution
export declare function resolveLiveModelUrl(
  slug: string,
  colourway: string,
  options?: { apiBase?: string },
): Promise<ModelUrlResolution>

export declare const POSTER_WIDTH: number
export declare const POSTER_HEIGHT: number
export declare const MIN_MAX_AGE_SECONDS: number

export interface PosterContent {
  head: Uint8Array
  contentType: string | null
  cacheControl: string | null
  cache: string[]
}

export declare function webpDimensions(bytes: Uint8Array): { width: number; height: number } | null
export declare function judgePosterContent(poster: PosterContent): string[]
export declare function judgeLive(posters: PosterSample[]): PosterJudgement
export declare function medianLines(
  medians: Record<string, number>,
  posters: PosterSample[],
): string[]

export declare function networkCause(error: unknown): string
export declare function readWithOneRetry<T>(
  what: string,
  attempt: () => Promise<T>,
  sleep?: (ms: number) => Promise<void>,
): Promise<{ value: T } | { error: string }>
