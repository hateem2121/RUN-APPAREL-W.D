#!/usr/bin/env node
/**
 * Before `next build`: pre-render all static `.md` twins and LLM index base templates into
 * `apps/cms/public/_md/` (gitignored; copied into `.open-next/assets/_md/` by OpenNext).
 *
 * WHY: Turbopack compiles React Server Component pages (`chunks/ssr/`) and Route Handlers
 * (`chunks/`) into separate module graphs. Importing the 30 EN + 30 RU guides inside Route
 * Handlers duplicated ~1.3 MiB of guide text (ASCII-escaped by esbuild to ~2.4 MiB), pushing
 * `run-apparel-site-only` over its 18,000 KiB budget. Pre-rendering them into static assets
 * removes the duplicate chunks from both Workers.
 */
import { join } from 'node:path'
import { createServer } from 'vite'

const cmsRoot = join(import.meta.dirname, '..')
const outDir = join(cmsRoot, 'public', '_md')

const server = await createServer({
  root: cmsRoot,
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
})

try {
  const mod = await server.ssrLoadModule('./src/lib/generateMarkdownAssets.ts')
  const count = mod.writeStaticMarkdownAssets(outDir)
  console.log(`[gen-md-twins] wrote ${count} static Markdown assets to public/_md`)
} finally {
  await server.close()
}
