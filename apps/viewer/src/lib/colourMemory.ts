/**
 * Let go of the colours a visitor has left, once a model's pictures pass the project's memory budget.
 *
 * WHY (25 Dec 2026, the five soccer balls of 24 December). model-viewer builds a colour's materials the
 * first time it is shown and keeps them for ever, so memory grows with every colour tapped. The upload
 * check (`MODEL_TEXTURE_REVIEW_BYTES`, 256 MiB over ALL colours) kept that harmless; the new balls hold
 * 278-709 MiB because their covers are drawn sharper. Measured that day in WebKit on the Mac, all browser
 * processes, after tapping every colour: the KURA 2,189 MB (its graphics process alone 2,016 MB) against
 * 1,049 MB for the file it replaced. WebKit's engineers name about 1.5 GB as the limit of one process on
 * most iPhones (bugs.webkit.org 277848), and past it the 3D is taken away.
 *
 * WHAT IT DOES. Above the budget only the two newest colours stay decoded: the one on screen and the one
 * before it (a hover looks at one colour and goes back). An older colour's pictures leave the graphics card
 * and their decoded copy is closed; the compressed picture stays in the downloaded file, already in memory,
 * and `bringBack` decodes it again before that colour is shown. Under the budget nothing here runs, so a
 * garment (253 MiB at most on 25 Dec 2026) behaves exactly as before.
 *
 * ⚠️ IT READS model-viewer's INTERNALS (`scene`, `correlatedObjects`), as decal-depth-bias.ts and
 * camera-near-plane.ts do. `colourMemory.test.ts` fails if the installed package loses one. If a name is
 * gone at run time nothing is released: the memory grows as it used to, and no colour can go blank.
 */
import { correlatedThreeMaterials } from '@run-apparel/shared'

/** `MODEL_TEXTURE_REVIEW_BYTES` (packages/shared/src/modelTextureSafety.ts); the test holds them equal. */
export const PICTURE_BUDGET_BYTES = 256 * 1024 * 1024

interface PictureSource {
  data: { width?: number; height?: number; close?: () => void } | null
}
interface Picture {
  isTexture?: boolean
  source: PictureSource
  needsUpdate: boolean
  dispose: () => void
}
interface GltfParser {
  json: {
    images?: { bufferView?: number; mimeType?: string }[]
    textures?: { source?: number; extensions?: Record<string, { source?: number }> }[]
  }
  associations: Map<unknown, { textures?: number } | undefined>
  getDependency: (type: 'bufferView', index: number) => Promise<ArrayBuffer>
}
interface ColourMaterial {
  isLoaded?: boolean
  isActive?: boolean
  hasVariant?: (name: string) => boolean
}
export interface ColourModel {
  model?: { materials?: readonly object[] }
  variantName?: string | null
  availableVariants?: readonly string[]
}

function parserOf(mv: object): GltfParser | null {
  for (const symbol of Object.getOwnPropertySymbols(mv)) {
    if (symbol.description !== 'scene') continue
    const scene = (mv as Record<symbol, unknown>)[symbol] as
      | { currentGLTF?: { parser?: GltfParser } | null }
      | undefined
    return scene?.currentGLTF?.parser ?? null
  }
  return null
}

const picturesOf = (material: object): Picture[] =>
  correlatedThreeMaterials(material).flatMap((three) =>
    (Object.values(three) as (Picture | null | undefined)[]).filter(
      (value): value is Picture => value?.isTexture === true,
    ),
  )

/** What a decoded picture costs on the graphics card, small sizes included, as the upload check counts it. */
const bytesOf = ({ data }: PictureSource): number =>
  ((data?.width ?? 0) * (data?.height ?? 0) * 4 * 4) / 3

/** The number of this picture's image in the file, or undefined when it is not one we can decode again. */
function imageOf(parser: GltfParser, picture: Picture): number | undefined {
  const texture = parser.json.textures?.[parser.associations.get(picture)?.textures ?? -1]
  const image = texture?.extensions?.EXT_texture_webp?.source ?? texture?.source
  return image !== undefined && parser.json.images?.[image]?.bufferView !== undefined
    ? image
    : undefined
}

export function createColourMemory(mv: ColourModel, budget = PICTURE_BUDGET_BYTES) {
  /** Newest first. A colour on its way back counts, so it cannot be let go before it is drawn. */
  let recent: string[] = []
  const released = new Map<PictureSource, { image: number; pictures: Picture[] }>()

  const touch = (variant: string) => {
    recent = [variant, ...recent.filter((name) => name !== variant)]
  }
  const loaded = () =>
    ((mv.model?.materials ?? []) as (object & ColourMaterial)[]).filter((m) => m.isLoaded)

  return {
    /** Call when a colour has been drawn (`variant-applied`). Returns how many pictures were let go. */
    settle(): number {
      const parser = parserOf(mv)
      if (!parser || !mv.variantName) return 0
      if (!recent.includes(mv.variantName)) touch(mv.variantName)
      const bySource = new Map<PictureSource, Set<Picture>>()
      const keep = new Set<PictureSource>()
      const kept = new Set([mv.variantName, ...recent.slice(0, 2)])
      for (const material of loaded()) {
        // A material no colour names (a part that never changes) is always on screen.
        const inUse =
          material.isActive ||
          [...kept].some((name) => material.hasVariant?.(name)) ||
          !(mv.availableVariants ?? []).some((name) => material.hasVariant?.(name))
        for (const picture of picturesOf(material)) {
          const group = bySource.get(picture.source) ?? new Set()
          bySource.set(picture.source, group.add(picture))
          if (inUse) keep.add(picture.source)
        }
      }
      let total = 0
      for (const source of bySource.keys()) total += bytesOf(source)
      if (total <= budget) return 0
      let count = 0
      for (const [source, group] of bySource) {
        if (keep.has(source) || typeof source.data?.close !== 'function') continue
        const pictures = [...group]
        const image = pictures.map((p) => imageOf(parser, p)).find((n) => n !== undefined)
        if (image === undefined) continue
        for (const picture of pictures) picture.dispose()
        source.data.close()
        source.data = null
        released.set(source, { image, pictures })
        count++
      }
      return count
    },

    /**
     * Call before a colour is shown. Null when it is ready as it stands (always, for a model under the
     * budget), so the caller can switch in the same moment it always did.
     */
    bringBack(variant: string): Promise<void> | null {
      const parser = parserOf(mv)
      touch(variant)
      if (!parser || released.size === 0) return null
      const wanted = new Set<PictureSource>()
      for (const material of loaded()) {
        if (!material.hasVariant?.(variant)) continue
        for (const { source } of picturesOf(material)) if (released.has(source)) wanted.add(source)
      }
      if (wanted.size === 0) return null
      const decode = async (source: PictureSource) => {
        const entry = released.get(source)
        const image = parser.json.images?.[entry?.image ?? -1]
        if (!entry || image?.bufferView === undefined) return
        const bytes = await parser.getDependency('bufferView', image.bufferView)
        // The options three.js's own ImageBitmapLoader decodes with; others would shift the colours.
        const data = await createImageBitmap(new Blob([bytes], { type: image.mimeType }), {
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        })
        // A second tap may have brought it back meanwhile.
        if (!released.delete(source)) return data.close()
        source.data = data
        for (const picture of entry.pictures) picture.needsUpdate = true
      }
      return Promise.all([...wanted].map(decode)).then(() => undefined)
    },
  }
}
