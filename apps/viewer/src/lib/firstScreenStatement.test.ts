import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { longestFittingSentences } from './sentenceCut'

/**
 * index.html's first-screen script cuts the description beside the garment where the app will
 * (owner, 18 Dec 2026): it carries its own copy of `sentenceCut.ts`'s rule, because it runs before
 * any of the app's code has arrived. This runs that script, as the page holds it, over the rule's
 * own hard cases with a stand-in for the browser's measure (a line budget in characters, as
 * `sentenceCut.test.ts` does), and fails if the two choose a different summary.
 */

const html = readFileSync(join(__dirname, '../../index.html'), 'utf8')
// Case-insensitive and space-tolerant, as scripts/themeColor.test.ts reads them (CodeQL js/bad-tag-filter).
const SCRIPT = [...html.matchAll(/<script\s*>([\s\S]*?)<\/script\s*>/gi)]
  .map((m) => m[1] as string)
  .find((body) => body.includes('first-screen-statement')) as string

const TEXTS = [
  'A women’s race skinsuit in a nylon knit that stretches four ways. Compression spandex, a ' +
    'chamois pad in several densities and breathable mesh bib straps all sit under a full ' +
    'digital print. Silicone leg grippers and flatlock stitching hold you in an aero race ' +
    'position over long distances.',
  'Built to race! Does it fit? “Yes.” Cut for the saddle.',
  'Pad options, e.g. a thick one, suit long rides. Sizes vary.',
  'Designed by R. Okafor for the team. It fits.',
  'Made for the U.S. Army cycling team. It fits.',
  'Approx. five panels. Then more.',
  'Light... and fast. Then more.',
  'No. 5 pad. Then more.',
  'Knit at 4.5 mm gauge, 160 GSM. Then more.',
  'A race skinsuit with no full stop',
  'One sentence only.',
  'Велосипедная форма из трикотажа. Посадка для гонки. Печать по всей площади.',
]

/** Runs the script on a first screen holding `text`, with `budget` characters in three lines. */
function runScript(text: string, budget: number) {
  document.body.innerHTML = `<p id="first-screen-statement" class="product-info__statement" data-clamped="" data-more="Read more"></p>`
  const p = document.getElementById('first-screen-statement') as HTMLElement
  p.textContent = text
  const proto = HTMLElement.prototype
  Object.defineProperty(proto, 'offsetWidth', { configurable: true, get: () => 300 })
  Object.defineProperty(proto, 'clientHeight', { configurable: true, get: () => 60 })
  Object.defineProperty(proto, 'scrollHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return (this.textContent ?? '').length > budget ? 100 : 60
    },
  })
  new Function(SCRIPT)()
  const rest = p.querySelector('.visually-hidden')
  return {
    shown: rest ? (p.firstChild?.textContent ?? '') : p.textContent,
    hidden: rest?.textContent ?? '',
    more: p.nextElementSibling?.classList.contains('product-info__more')
      ? p.nextElementSibling.textContent
      : null,
    probesLeft: document.querySelectorAll('.product-info__statement').length - 1,
  }
}

afterEach(() => {
  for (const key of ['offsetWidth', 'clientHeight', 'scrollHeight'])
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)[key]
})

describe("index.html's first-screen description cut", () => {
  it('is in the page', () => {
    expect(SCRIPT).toBeTypeOf('string')
  })

  for (const text of TEXTS) {
    it(`ends where the app's would: ${text.slice(0, 40)}…`, () => {
      for (let budget = 5; budget <= text.length + 5; budget += 5) {
        const overflows = text.length > budget
        const cut = overflows ? longestFittingSentences(text, (s) => s.length <= budget) : null
        const got = runScript(text, budget)
        expect(got.shown, `budget ${budget}`).toBe(cut === null ? text : text.slice(0, cut))
        expect(got.hidden, `budget ${budget}`).toBe(cut === null ? '' : text.slice(cut))
        expect(got.more, `budget ${budget}`).toBe(overflows ? 'Read more' : null)
        expect(got.probesLeft, 'the measuring copy is removed').toBe(0)
      }
    })
  }

  it('"Read more" opens the whole description, once', () => {
    runScript(TEXTS[0] as string, 120)
    const p = document.getElementById('first-screen-statement') as HTMLElement
    const more = p.nextElementSibling as HTMLButtonElement
    expect(more.getAttribute('aria-controls')).toBe('first-screen-statement')
    expect(more.getAttribute('aria-expanded')).toBe('false')
    more.click()
    expect(p.textContent).toBe(TEXTS[0])
    expect(p.hasAttribute('data-clamped')).toBe(false)
    expect(p.nextElementSibling).toBeNull()
  })

  it('does nothing where the description beside the garment is not shown (a phone)', () => {
    document.body.innerHTML = `<p id="first-screen-statement" data-clamped="" data-more="Read more">${TEXTS[0]}</p>`
    new Function(SCRIPT)()
    expect(document.getElementById('first-screen-statement')?.textContent).toBe(TEXTS[0])
    expect(document.querySelector('.product-info__more')).toBeNull()
  })
})
