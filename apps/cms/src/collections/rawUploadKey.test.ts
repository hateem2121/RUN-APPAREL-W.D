import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { rawUploadKey } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'

/**
 * `rawUploadKey` must give exactly the key the installed storage plugin uses for a stored raw
 * upload. The plugin (`@payloadcms/plugin-cloud-storage`) is not a dependency of the CMS itself:
 * it comes in through `@payloadcms/storage-r2`, so production code keeps its own short copy of
 * the rule and this test asks the real plugin, found the way storage-r2 finds it.
 *
 * Why it matters: on 1 Dec 2026 Payload 3.94's per-upload `_objectKey` folder made the CMS's
 * arrival check and the shrink robot look in the wrong place, and every browser upload was
 * refused. A future upgrade that moves the files again fails here first, not on the next garment.
 */
const requireHere = createRequire(import.meta.url)
const fromStorageR2 = createRequire(requireHere.resolve('@payloadcms/storage-r2'))
const plugin = (await import(
  pathToFileURL(fromStorageR2.resolve('@payloadcms/plugin-cloud-storage/utilities')).href
)) as {
  getStorageFilePath: (args: {
    doc: { prefix?: string | null; _objectKey?: string | null }
    filename: string
  }) => Promise<string>
}

type Case = {
  name: string
  prefix?: string | null
  objectKey?: string | null
  filename: string
}

/**
 * The upload refused live on 1 Dec 2026: the shape every browser upload has since Payload 3.94.
 * Its `objectKey` is a folder name, not a credential; gitleaks reads "Key" in the name, so that
 * line carries gitleaks' documented `gitleaks:allow` marker (PR #562's first run flagged it).
 */
const REFUSED_1_DEC: Case = {
  name: 'the browser upload refused live on 1 Dec 2026',
  prefix: '',
  objectKey: '15f7c01c-1cd1-49a1-83b0-e1444e8d28a4', // gitleaks:allow
  filename: 'X-MILO PRO SKIN-SUIT.glb',
}

const CASES: Case[] = [
  REFUSED_1_DEC,
  {
    name: 'an upload from before the per-upload folder',
    prefix: 'raw/2026',
    objectKey: null,
    filename: 'x.glb',
  },
  {
    name: 'a script upload at the bucket root',
    prefix: null,
    objectKey: undefined,
    filename: 'ARISAN BRA.glb',
  },
  {
    name: 'a prefix and a per-upload folder together',
    prefix: 'raw',
    objectKey: 'abc',
    filename: 'x.glb',
  },
  { name: 'stray slashes around both', prefix: '/raw/', objectKey: 'abc/', filename: 'x.glb' },
]

describe("rawUploadKey agrees with the storage plugin's own rule", () => {
  for (const c of CASES) {
    it(c.name, async () => {
      const pluginKey = await plugin.getStorageFilePath({
        doc: { prefix: c.prefix, _objectKey: c.objectKey },
        filename: c.filename,
      })
      expect(rawUploadKey({ filename: c.filename, prefix: c.prefix, objectKey: c.objectKey })).toBe(
        pluginKey,
      )
    })
  }

  it('the 1 Dec case really is in a folder, so this test can see the old rule fail', async () => {
    // Negative control: the pre-fix rule (`prefix/filename`) gives a different key for the
    // case that broke, so a regression back to it cannot pass the comparison above.
    const c = REFUSED_1_DEC
    const oldRule = c.prefix ? `${c.prefix}/${c.filename}` : c.filename
    const pluginKey = await plugin.getStorageFilePath({
      doc: { prefix: c.prefix, _objectKey: c.objectKey },
      filename: c.filename,
    })
    expect(pluginKey).not.toBe(oldRule)
  })
})
