/**
 * Canonical media reference registries and Lexical rich-text upload walker,
 * shared by the CMS `Media.beforeDelete` hook, the shrink Worker's
 * `isMediaReferenced` guard, and `scripts/find-orphan-media.mjs`.
 *
 * Strictly erasable TypeScript with zero runtime dependencies so plain Node
 * executes `scripts/find-orphan-media.mjs` directly without a build step.
 */

/**
 * Every field on `products` that can point at a Media document, besides
 * `raw_uploads.resultGlb` which is handled separately. `a.b` means "for every
 * row in the array field `a`, the field `b`".
 *
 * NOT here: `media.folder` (Payload's Folders feature, enabled 2026-08-11 —
 * see Media.ts's `folders: true`). `folder` is a field ON media pointing OUT
 * at a `payload-folders` document, not a field pointing IN at media.
 */
export const MEDIA_REFERENCE_PATHS = [
  'glbAsset',
  'posterFallback',
  'colourways.posterPreview',
  'colourways.glbAsset',
  // The HD studio render behind the "HD IMAGE" button (2026-09-27).
  'colourways.renderImage',
  // Its screen-sized copy, shown inside the 3D window (polish D9 / F16, 2026-10-04).
  'colourways.renderScreen',
] as const

/**
 * The website's own content collections (Journal posts, case studies, authors)
 * and their direct upload fields that point at Media.
 */
export const MEDIA_CONTENT_REFERENCES = {
  'journal-posts': ['heroImage', 'shareImage'],
  'case-studies': ['images', 'shareImage'],
  authors: ['photo'],
} as const

/** Rich-text fields whose Lexical upload nodes can point at Media. */
export const MEDIA_CONTENT_RICH_TEXT = {
  'journal-posts': ['body'],
} as const

/**
 * Globals that point at a Media document (2026-10-24). A global is one
 * document, read at `/api/globals/<slug>`.
 */
export const MEDIA_GLOBAL_REFERENCES = {
  'site-settings': ['logo'],
} as const

/** `hasMany: true` upload fields on content collections, queried with `in` rather than `equals`. */
export const MEDIA_HAS_MANY_CONTENT_FIELDS: ReadonlySet<string> = new Set(['case-studies.images'])

/**
 * Extracts a Media document ID as a string from either a bare ID (`number | string`)
 * or a populated relation object (`{ id: ... }`), returning `null` when absent.
 */
export function extractMediaId(value: unknown): string | null {
  if (value == null) return null
  const id = typeof value === 'object' ? (value as { id?: unknown }).id : value
  if (id == null) return null
  return String(id)
}

/** Returns true when `value` (bare ID or populated object) matches `mediaId`. */
export function matchesMediaId(value: unknown, mediaId: number | string): boolean {
  const id = extractMediaId(value)
  return id !== null && id === String(mediaId)
}

/**
 * Walks a Lexical rich-text tree (either the field value containing `root` or
 * any subtree node) and adds every referenced `relationTo: 'media'` upload ID
 * to `out`.
 */
export function collectRichTextMediaIds(node: unknown, out: Set<string> = new Set()): Set<string> {
  if (!node || typeof node !== 'object') return out
  const record = node as Record<string, unknown>
  if (record.type === 'upload' && record.relationTo === 'media') {
    const id = extractMediaId(record.value)
    if (id !== null) out.add(id)
  }
  if ('root' in record) {
    collectRichTextMediaIds(record.root, out)
  }
  if (Array.isArray(record.children)) {
    for (const child of record.children) {
      collectRichTextMediaIds(child, out)
    }
  }
  return out
}

/** Returns true when a Lexical rich-text tree contains an upload node referencing `mediaId`. */
export function hasRichTextMediaReference(node: unknown, mediaId: number | string): boolean {
  return collectRichTextMediaIds(node).has(String(mediaId))
}
