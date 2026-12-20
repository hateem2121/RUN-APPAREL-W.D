import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getCloudflareContext } from '@opennextjs/cloudflare'

const SAFE_ASSET_PATH = /^[a-z0-9/_-]+\.(?:md|json)$/

/**
 * Reads a build-generated Markdown twin or LLM index template written to `public/_md/` by
 * `scripts/gen-md-twins.mjs` before `next build`.
 *
 * WHY: Turbopack compiles `app-page` (`chunks/ssr/`) and `app-route` (`chunks/`) into two
 * separate module graphs with distinct module IDs. Importing the 30 English + 30 Russian guides
 * and family pages directly inside Route Handlers duplicated ~1.3 MiB of copy (which esbuild
 * ASCII-escaped to ~2.4 MiB of `\u04xx` sequences), pushing `run-apparel-site-only` to 19,540 KiB
 * (over its 18,000 KiB budget). Pre-rendering static Markdown into `public/_md/` moves those
 * bytes out of the Worker script into Cloudflare Static Assets (`env.ASSETS`).
 */
export async function readStaticMarkdownAsset(relativePath: string): Promise<string | null> {
  if (!SAFE_ASSET_PATH.test(relativePath) || relativePath.includes('..')) return null

  const context = await getCloudflareContext({ async: true }).catch(() => null)
  const assets = (
    context?.env as { ASSETS?: { fetch(input: Request | string): Promise<Response> } } | undefined
  )?.ASSETS
  if (assets) {
    const response = await assets
      .fetch(new Request(`https://assets.local/_md/${relativePath}`))
      .catch(() => null)
    if (response?.ok) return await response.text()
  }

  try {
    return await readFile(join(process.cwd(), 'public', '_md', relativePath), 'utf8')
  } catch {
    return null
  }
}
