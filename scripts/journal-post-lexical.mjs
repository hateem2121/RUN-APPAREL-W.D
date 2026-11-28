/**
 * An approved Journal post's body, from the short form in `scripts/journal-posts/*.json` to the
 * Lexical document the CMS editor stores, and back to its plain words (for the read-back).
 * Shared by `publish-journal-post.mjs` and `apps/cms/src/components/site/journalPostFiles.test.ts`, which renders
 * each file through the site's own `JournalBody`, so a shape the page cannot draw fails before
 * anything is written.
 */
const text = (value, format = 0) => ({
  type: 'text',
  text: value,
  format,
  detail: 0,
  mode: 'normal',
  style: '',
  version: 1,
})
const block = (type, children, extra = {}) => ({
  type,
  children,
  direction: 'ltr',
  format: '',
  indent: 0,
  version: 1,
  ...extra,
})
const inline = (parts) =>
  (Array.isArray(parts) ? parts : [parts]).map((part) =>
    typeof part === 'string'
      ? text(part)
      : block('link', [text(part.text)], {
          version: 3,
          fields: { linkType: 'custom', url: part.link, newTab: false },
        }),
  )
export function lexical(blocks) {
  const children = blocks.map((entry) => {
    if (entry.p) return block('paragraph', inline(entry.p), { textFormat: 0, textStyle: '' })
    if (entry.h2) return block('heading', inline(entry.h2), { tag: 'h2' })
    if (entry.ul) {
      return block(
        'list',
        entry.ul.map((item, index) => block('listitem', inline(item), { value: index + 1 })),
        { listType: 'bullet', tag: 'ul', start: 1 },
      )
    }
    throw new Error(`Unknown body block: ${JSON.stringify(entry)}`)
  })
  return { root: block('root', children) }
}
/** All the words of a Lexical document, in order: what the reader sees, whatever the editor adds. */
export function plainText(node) {
  if (!node || typeof node !== 'object') return ''
  if (node.type === 'text') return node.text ?? ''
  const kids = node.root ? [node.root] : (node.children ?? [])
  const inner = kids.map(plainText).join('')
  return ['paragraph', 'heading', 'listitem'].includes(node.type) ? `${inner}\n` : inner
}
