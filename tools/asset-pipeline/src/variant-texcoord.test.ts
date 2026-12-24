import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Document, type Material } from '@gltf-transform/core'
import { KHRMaterialsVariants } from '@gltf-transform/extensions'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkGltfSpec } from './gltf-spec'
import { createIO, readGlb } from './io'
import { optimizeGlb } from './optimize'
import { pruneForEveryColour } from './variant-texcoord'

/**
 * Structure Polo Set, 23 Dec 2026: the waistband is plain cloth in four colourways and ribbed cloth,
 * with a picture, in the fifth. `prune()` saw only the plain default and deleted the UVs, and the
 * robot refused the model: two MESH_PRIMITIVE_TOO_FEW_TEXCOORDS, on that colourway alone.
 */
describe('a cloth that has a picture in one colourway only', () => {
  let dir = ''
  let ribPicture = new Uint8Array()
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'variant-uv-'))
    // Patterned: prune() folds a single-colour picture into the factor, and the case would vanish.
    const raw = Buffer.from(Array.from({ length: 32 * 32 * 3 }, (_, i) => (i * 37) % 251))
    ribPicture = new Uint8Array(
      await sharp(raw, { raw: { width: 32, height: 32, channels: 3 } })
        .png()
        .toBuffer(),
    )
  })
  afterAll(() => rm(dir, { recursive: true, force: true }))

  type Look = 'plain' | 'rib'
  /** One waistband; `looks[i]` is its cloth in colourway i. The default is colourway 0, as CLO writes it. */
  function waistband(looks: Look[], defaultMapped = true) {
    const doc = new Document()
    const buffer = doc.createBuffer()
    const accessor = (type: 'VEC2' | 'VEC3', values: number[]) =>
      doc.createAccessor().setType(type).setArray(new Float32Array(values)).setBuffer(buffer)
    const picture = doc.createTexture('').setImage(ribPicture).setMimeType('image/png')
    const materials = looks.map((look, i) => {
      const material = doc
        .createMaterial(`${look === 'rib' ? '2x2 Rib' : 'пояс'}_${3357 + i}`)
        .setBaseColorFactor([0.2 + i * 0.1, 0.4, 0.3, 1])
        .setMetallicFactor(0)
      return look === 'rib' ? material.setBaseColorTexture(picture) : material
    })
    const primitive = doc
      .createPrimitive()
      .setAttribute('POSITION', accessor('VEC3', [0, 0, 0, 1, 0, 0, 0, 1, 0]))
      .setAttribute('NORMAL', accessor('VEC3', [0, 0, 1, 0, 0, 1, 0, 0, 1]))
      .setAttribute('TEXCOORD_0', accessor('VEC2', [0, 0, 1, 0, 0, 1]))
      .setMaterial(defaultMapped ? materials[0]! : doc.createMaterial('unmapped default'))
    const variants = doc.createExtension(KHRMaterialsVariants)
    const list = variants.createMappingList()
    materials.forEach((material, i) => {
      list.addMapping(
        variants
          .createMapping()
          .setMaterial(material)
          .addVariant(variants.createVariant(`Colorway ${i + 1}`)),
      )
    })
    primitive.setExtension('KHR_materials_variants', list)
    const mesh = doc.createMesh('Cloth_mesh').addPrimitive(primitive)
    doc.createScene('s').addChild(doc.createNode('n').setMesh(mesh))
    return { doc, primitive, materials }
  }

  it('keeps the picture on the whole robot chain, and the file stays valid', async () => {
    const src = join(dir, 'src.glb')
    const out = join(dir, 'out.glb')
    await (await createIO()).write(src, waistband(['plain', 'plain', 'rib']).doc)
    await optimizeGlb(src, out, {})

    expect((await checkGltfSpec(await readFile(out))).errors).toEqual([])
    const primitive = (await readGlb(out)).document.getRoot().listMeshes()[0]!.listPrimitives()[0]!
    expect(primitive.getAttribute('TEXCOORD_0')).not.toBeNull()
    // The default look is still colourway 1's plain cloth, not the rib it was judged by.
    expect(primitive.getMaterial()?.getName()).toBe('пояс_3357')
  })

  const uvAfterPrune = async (looks: Look[], defaultMapped = true) => {
    const { doc, primitive } = waistband(looks, defaultMapped)
    const before: Material | null = primitive.getMaterial()
    await doc.transform(pruneForEveryColour({ keepExtras: true }))
    expect(primitive.getMaterial()).toBe(before)
    return primitive.getAttribute('TEXCOORD_0') !== null
  }

  it('still drops UVs that no colourway needs', async () => {
    expect(await uvAfterPrune(['plain', 'plain'])).toBe(false)
  })

  it('keeps UVs whichever colourway has the picture, the default included', async () => {
    expect(await uvAfterPrune(['plain', 'rib'])).toBe(true)
    expect(await uvAfterPrune(['rib', 'plain'])).toBe(true)
  })

  it('never lets prune delete a default that no colourway names; the spec gate refuses that file', async () => {
    expect(await uvAfterPrune(['plain', 'rib'], false)).toBe(false)
  })
})
