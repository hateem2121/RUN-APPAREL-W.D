import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

/**
 * Inlines local `./shared-*.css` `@import` partials into each section stylesheet before Turbopack
 * builds its CSS module graph.
 *
 * WHY: Turbopack code-splits any CSS module imported by more than one route entrypoint into its own
 * shared chunk. Importing `shared-inquiry-form.css` and `shared-contact-blocks.css` from multiple
 * section sheets (`company.css`, `contact.css`, `editorial.css`) caused `/contact` to emit 4 CSS
 * chunks instead of <= 2 (`e2e/firstPaint.spec.ts`). Inlining `./shared-*.css` at PostCSS time
 * keeps one source of truth in source files while emitting a single route stylesheet per section.
 */
const LOCAL_SHARED_IMPORT = /^["'](\.\/shared-[^"']+\.css)["']$/

const inlineSharedCss = () => ({
  postcssPlugin: 'inline-shared-css',
  Once(root, { result, postcss }) {
    const from = root.source?.input.file
    if (!from) return
    const baseDir = dirname(from)
    root.walkAtRules('import', (atRule) => {
      const match = LOCAL_SHARED_IMPORT.exec(atRule.params.trim())
      if (!match?.[1]) return
      const target = resolve(baseDir, match[1])
      const source = readFileSync(target, 'utf8')
      const parsed = postcss.parse(source, { from: target })
      result.messages.push({
        type: 'dependency',
        plugin: 'inline-shared-css',
        file: target,
        parent: from,
      })
      atRule.replaceWith(parsed.nodes)
    })
  },
})

inlineSharedCss.postcss = true

export default {
  plugins: [inlineSharedCss()],
}
