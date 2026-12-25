import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MODEL_TEXTURE_REVIEW_BYTES } from '../../../../packages/shared/src/modelTextureSafety'
import { type ColourModel, createColourMemory, PICTURE_BUDGET_BYTES } from './colourMemory'

/** Five colours of `side` px pictures, one each, plus one picture every colour shares. */
function ball(side: number) {
  const names = ['Red', 'Teal', 'Lime', 'Pink', 'Blue']
  const closed: string[] = []
  const associations = new Map<unknown, { textures: number }>()
  const picture = (name: string, index: number) => {
    const source = { data: { width: side, height: side, close: () => closed.push(name) } }
    const made = { isTexture: true, source, needsUpdate: false, dispose: vi.fn() }
    associations.set(made, { textures: index })
    return made
  }
  const shared = picture('shared', 5)
  const pictures = names.map(picture)
  const materials = names.map((name, i) => ({
    isLoaded: i === 0,
    isActive: i === 0,
    hasVariant: (wanted: string) => wanted === name,
    [Symbol('correlatedObjects')]: new Set([
      { map: pictures[i], normalMap: shared, alphaTest: 0, needsUpdate: false },
    ]),
  }))
  const mv = {
    model: { materials },
    availableVariants: names,
    variantName: 'Red',
    [Symbol('scene')]: {
      currentGLTF: {
        parser: {
          json: {
            images: names
              .concat('shared')
              .map((_, i) => ({ bufferView: i, mimeType: 'image/webp' })),
            textures: names
              .concat('shared')
              .map((_, i) => ({ extensions: { EXT_texture_webp: { source: i } } })),
          },
          associations,
          getDependency: vi.fn(async (_type: string, i: number) => new Uint8Array([i]).buffer),
        },
      },
    },
  }
  const show = (name: string) => {
    mv.variantName = name
    materials.forEach((m, i) => {
      m.isActive = names[i] === name
      if (m.isActive) m.isLoaded = true
    })
  }
  return { mv: mv as unknown as ColourModel, show, pictures, shared, closed }
}

/** 2048 px is 21.3 MiB with its small sizes; a budget of 50 MiB is passed by the third colour. */
const SMALL_BUDGET = 50 * 1024 * 1024
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

afterEach(() => vi.unstubAllGlobals())

describe('colour memory', () => {
  it('uses the budget the upload check uses', () => {
    expect(PICTURE_BUDGET_BYTES).toBe(MODEL_TEXTURE_REVIEW_BYTES)
  })

  it('leaves a model under the budget exactly as it is', () => {
    const { mv, show, closed } = ball(1024)
    const memory = createColourMemory(mv)
    for (const name of ['Red', 'Teal', 'Lime', 'Pink', 'Blue', 'Red']) {
      expect(memory.bringBack(name)).toBeNull()
      show(name)
      expect(memory.settle()).toBe(0)
    }
    expect(closed).toEqual([])
  })

  it('over the budget keeps the colour on screen, the one before it and what they share', () => {
    const { mv, show, closed, pictures, shared } = ball(2048)
    const memory = createColourMemory(mv, SMALL_BUDGET)
    memory.settle()
    for (const name of ['Teal', 'Lime', 'Pink']) {
      memory.bringBack(name)
      show(name)
      memory.settle()
    }
    expect(closed).toEqual(['Red', 'Teal'])
    expect(pictures[0]?.dispose).toHaveBeenCalledOnce()
    expect(pictures[2]?.source.data).not.toBeNull()
    expect(shared.dispose).not.toHaveBeenCalled()
  })

  it('decodes a colour again before it is shown, with the options it was first decoded with', async () => {
    const { mv, show, pictures } = ball(2048)
    const decode = vi.fn(async (_blob: Blob, _options?: ImageBitmapOptions) => ({
      width: 2048,
      height: 2048,
      close: vi.fn(),
    }))
    vi.stubGlobal('createImageBitmap', decode)
    const memory = createColourMemory(mv, SMALL_BUDGET)
    memory.settle()
    for (const name of ['Teal', 'Lime', 'Pink']) {
      memory.bringBack(name)
      show(name)
      memory.settle()
    }
    const ready = memory.bringBack('Red')
    expect(ready).not.toBeNull()
    // The colour on its way back is not let go by a switch that finishes meanwhile.
    await tick()
    memory.settle()
    await ready
    expect(pictures[0]?.source.data).toMatchObject({ width: 2048 })
    expect(pictures[0]?.needsUpdate).toBe(true)
    expect(decode).toHaveBeenCalledOnce()
    expect(decode.mock.calls[0]?.[1]).toEqual({
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    })
    show('Red')
    memory.settle()
    expect(memory.bringBack('Red')).toBeNull()
  })

  it('a decode that fails is told to the caller, so the page keeps the colour it shows', async () => {
    const { mv, show } = ball(2048)
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => {
        throw new Error('no memory')
      }),
    )
    const memory = createColourMemory(mv, SMALL_BUDGET)
    memory.settle()
    for (const name of ['Teal', 'Lime', 'Pink']) {
      memory.bringBack(name)
      show(name)
      memory.settle()
    }
    await expect(memory.bringBack('Red')).rejects.toThrow('no memory')
  })
})

/*
 * ⚠️ THE NAMES THIS READS ARE model-viewer's AND three.js's OWN, not a public promise. Without them
 * nothing is let go and nothing says so, so an upgrade that renames one stops here instead.
 */
describe('the installed packages still have what this reads', () => {
  const entry = createRequire(import.meta.url).resolve('@google/model-viewer')
  const lib = join(dirname(dirname(entry)), 'lib')
  const three = createRequire(entry).resolve('three')
  const loader = join(dirname(dirname(three)), 'examples/jsm/loaders/GLTFLoader.js')
  it.each([
    [join(lib, 'model-viewer-base.js'), "Symbol('scene')"],
    [join(lib, 'three-components/ModelScene.js'), 'get currentGLTF()'],
    [join(lib, 'three-components/GLTFInstance.js'), 'get parser()'],
    [join(lib, 'features/scene-graph/three-dom-element.js'), "Symbol('correlatedObjects')"],
    [join(lib, 'features/scene-graph/material.js'), 'hasVariant(name)'],
    [loader, 'parser.associations.set( texture, { textures: textureIndex } )'],
    [loader, "parser.getDependency( 'bufferView', sourceDef.bufferView )"],
  ])('%s has %s', (file, text) => {
    expect(readFileSync(file, 'utf8')).toContain(text)
  })
})
