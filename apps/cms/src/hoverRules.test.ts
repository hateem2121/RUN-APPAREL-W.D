import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

/**
 * A hover rule that ends in `*` makes the browser work out every style on the page again, on whatever page
 * has the file: three for the home page's family cards took a colour click on /products from about 45 ms
 * to 100, on a computer slowed four times (30 Dec 2026).
 */
const endsInEverything = (css: string) =>
  css
    .replaceAll(/\/\*[\s\S]*?\*\//g, '')
    .split(/[{}]/)
    .filter((part) => part.includes(':hover') && /(?:[\s>+~]|, )\*\)?\s*$/.test(part))

it('no hover rule in the website’s shared stylesheet ends in a universal selector', () => {
  const css = readFileSync(join(import.meta.dirname, 'app', '(frontend)', 'site.css'), 'utf8')
  expect(endsInEverything(css)).toEqual([])
  // The control: the two shapes that were there.
  expect(endsInEverything('.a:is(:hover) .b > * { opacity: 1 }')).toHaveLength(1)
  expect(endsInEverything('.a:hover :is(.b, .c > *) { opacity: 1 }')).toHaveLength(1)
})
