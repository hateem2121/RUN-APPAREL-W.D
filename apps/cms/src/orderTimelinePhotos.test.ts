import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { AboutSection } from './components/site/AboutSection'
import { GuidePage } from './components/site/GuidePage'
import { OrderSteps } from './components/site/OrderSteps'
import { OrderTimeline } from './components/site/OrderTimeline'
import { FACTORY_PHOTOS, factoryPhotoWidths } from './lib/factoryPhotos'
import { guideAt } from './lib/guides'
import { ORDER_PHASES } from './lib/orderProcess'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement('a', { ...rest, href }, children as never),
}))

/**
 * VA-29 with VA-34 (visual audit 2026-10-01, owner's choice 2026-10-02): "How an order works"
 * had eight steps and four photos in mixed shapes, so its rows did not line up, and a strip
 * below the numbers showed all ten photos a second time. Now every step has its own photo and
 * the strip is gone. Since polish D4 (2026-10-05, the owner's answers Q14 and Q41) the eight are
 * photo cards that stack as the page scrolls, and the order guide draws the SAME cards from the
 * same list, so the steps have one set of names everywhere (X21).
 *
 * What would have to break for these to fail: a step loses its picture or shares one with
 * another step; a photo is drawn twice on the home page; the removed strip comes back; the
 * closing section loses its place in the numbering; or the guide words the steps its own way
 * again. `e2e/orderTimeline.spec.ts` measures the cards in a real browser.
 */

const FRONTEND = join(import.meta.dirname, 'app', '(frontend)')
const SITE_CSS = readFileSync(join(FRONTEND, 'site.css'), 'utf8')
// Comments are left out: the page's own comments name what was removed and why, in the words
// that must no longer be DRAWN, so a check on the file's text would fail on its own history.
// The home page's markup since 2026-11-15 (so /ru draws the same page).
const HOME_PAGE = readFileSync(
  join(FRONTEND, '..', '..', 'components', 'site', 'HomePage.tsx'),
  'utf8',
).replace(/\/\*[\s\S]*?\*\//g, '')

const steps = ORDER_PHASES.flatMap((phase) => phase.steps)
const photoOf = (slug: string) => FACTORY_PHOTOS.find((photo) => photo.slug === slug)

/** The owner's eight, step by step (2026-10-02). Steps 2 and 8 have no photo of their own subject. */
const CHOSEN = [
  ['Send what you have', 'showroom'],
  ['Your quote', 'lab'],
  ['Your sample', 'screen-printing'],
  // "Approval" since 2026-10-15 (owner); "You approve" until then.
  ['Approval', 'inspection'],
  // The front of the works since 2026-10-17 (owner): the hero already shows the stitching floor.
  ['Bulk production', 'exterior'],
  ['Checked', 'final-check'],
  ['Packed and shipped', 'packing'],
  ['Your order arrives', 'tagging'],
] as const

const timelineHtml = renderToStaticMarkup(createElement(OrderTimeline))
const stepsHtml = renderToStaticMarkup(createElement(OrderSteps))
const ORDER_GUIDE = guideAt('/guides/how-a-private-label-order-works')
const guideHtml = renderToStaticMarkup(createElement(GuidePage, { guide: ORDER_GUIDE }))
const aboutHtml = renderToStaticMarkup(createElement(AboutSection))

const imgTags = (html: string) => [...html.matchAll(/<img\b[^>]*>/g)].map((match) => match[0])
const attr = (tag: string, name: string) =>
  tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]?.replace(/&amp;/g, '&') ?? null
/** `/factory/showroom-640.webp` → `showroom`. */
const slugOf = (src: string | null) => src?.match(/^\/factory\/(.+)-\d+\.webp$/)?.[1] ?? null
const duplicates = (list: readonly string[]) =>
  list.filter((entry, index) => list.indexOf(entry) !== index)

describe('every step of the timeline has its own photo (VA-29)', () => {
  it('shows the eight photos the owner chose, step for step', () => {
    expect(steps.map((step) => [step.title, step.photo])).toEqual(CHOSEN)
  })

  it('never gives two steps the same photo', () => {
    expect(duplicates(steps.map((step) => step.photo))).toEqual([])
    expect(steps).toHaveLength(8)
  })

  it('names a real photo for every step, and every one of them is aimed by its focus', () => {
    for (const step of steps) {
      const photo = photoOf(step.photo)
      expect(photo, `${step.title}: no photo "${step.photo}" in FACTORY_PHOTOS`).toBeDefined()
      const [across, down] = photo?.focus ?? [Number.NaN, Number.NaN]
      for (const value of [across, down]) {
        expect(value, `${step.photo}: focus is not a percentage`).toBeGreaterThanOrEqual(0)
        expect(value, `${step.photo}: focus is not a percentage`).toBeLessThanOrEqual(100)
      }
    }
  })

  /*
   * A card is cut from a file by `cover`, and every card's shape lies between the files' two
   * (4:5 and 8:5; 0.85 to 1.65 measured from 320 to 1920px), so a wide file only ever loses width
   * and a tall one only height. Only one number of each `focus` can matter (lib/factoryPhotos.ts
   * says so); a number that is not 50 on the other axis steers nothing and would read as a
   * decision somebody made.
   */
  it('moves a wide photo across and a tall photo down, and leaves the other axis at 50', () => {
    for (const step of steps) {
      const photo = photoOf(step.photo)
      const [across, down] = photo?.focus ?? []
      if (photo?.shape === 'wide')
        expect(down, `${photo.slug}: a wide photo has no vertical crop`).toBe(50)
      if (photo?.shape === 'single')
        expect(across, `${photo.slug}: a tall photo has no sideways crop`).toBe(50)
      expect(across !== undefined && down !== undefined).toBe(true)
    }
  })
})

describe('what the order steps draw (D42: four stage cards, two steps each)', () => {
  const figures = imgTags(stepsHtml)
  // Each step: its list item, the slot that sticks in a phone stack, then the card it draws
  // (OrderSteps.tsx, 2026-10-20). The card is the split point; the item and slot come just before.
  const cards = stepsHtml.split(/<div class="order-step">/).slice(1)
  const stages = stepsHtml.split(/<li class="order-stage"/).slice(1)

  /*
   * Four stages, each an ordered list of its two steps numbered on from the last (`start`), so a
   * screen reader hears "Stage 2 · Develop" and then step 3. What would have to break: a stage
   * with its steps numbered from 1 again, a step outside its stage, or the home page drawing a
   * list of its own.
   */
  it('is a list of four stages, each a list of its two steps numbered on, and the home page draws exactly that', () => {
    expect(stepsHtml.startsWith('<ol class="order-stages"')).toBe(true)
    expect(stages).toHaveLength(4)
    expect(cards).toHaveLength(8)
    // Every card sits in its slot, every slot in its list item: nothing else between them.
    expect(
      stepsHtml.match(
        /<li class="order-step-item"><div class="order-step-slot" style="[^"]*"><div class="order-step">/g,
      ),
    ).toHaveLength(8)
    expect(
      [...stepsHtml.matchAll(/<ol class="order-stage__steps" role="list" start="(\d+)"/g)].map(
        (m) => m[1],
      ),
    ).toEqual(['1', '3', '5', '7'])
    for (const [index, stage] of stages.entries()) {
      expect(stage.split(/<li class="order-step-item">/).length - 1, `stage ${index + 1}`).toBe(2)
    }
    expect(timelineHtml).toContain(stepsHtml)
  })

  // "Start with step 1" went with D42 (owner, 2026-10-16): the hero's button and №05's ask lead
  // to the same form.
  it('ends on the cards, with no button of its own', () => {
    expect(timelineHtml).not.toContain('Start with step 1')
    expect(timelineHtml).not.toMatch(/<a\b/)
  })

  it('gives every step its two lines, the second the smaller', () => {
    for (const step of steps) {
      expect(stepsHtml).toContain(`<p class="order-step__body">${step.body}</p>`)
      expect(stepsHtml).toContain(`<p class="order-step__detail">${step.detail}</p>`)
    }
  })

  it('draws eight pictures, in step order, each with its own alt text', () => {
    expect(figures).toHaveLength(8)
    expect(figures.map((tag) => slugOf(attr(tag, 'src')))).toEqual(steps.map((step) => step.photo))
    for (const [index, tag] of figures.entries()) {
      const photo = photoOf(steps[index]?.photo ?? '')
      expect(attr(tag, 'alt'), `step ${index + 1}`).toBe(photo?.alt)
      expect(photo?.alt.length ?? 0).toBeGreaterThan(20)
    }
  })

  // Every width the photo has (polish X16: three or four, fewer where the original stops short).
  it('sizes every picture before it arrives, loads it lazily and offers every width', () => {
    for (const [index, tag] of figures.entries()) {
      const photo = photoOf(steps[index]?.photo ?? '')
      const widths = photo ? factoryPhotoWidths(photo) : []
      expect(widths.length, `step ${index + 1}`).toBeGreaterThanOrEqual(2)
      expect(attr(tag, 'loading'), `step ${index + 1} is not lazy`).toBe('lazy')
      expect(attr(tag, 'width'), `step ${index + 1} has no width`).toBe(String(widths[0]))
      expect(Number(attr(tag, 'height')), `step ${index + 1} has no height`).toBeGreaterThan(0)
      expect(attr(tag, 'srcSet'), `step ${index + 1}`).toBe(
        widths.map((width) => `/factory/${photo?.slug}-${width}.webp ${width}w`).join(', '),
      )
      // One hint for all eight: every card is the same width. The browser suite checks it against
      // the width each card is really drawn at.
      expect(attr(tag, 'sizes'), `step ${index + 1} has no sizes`).toBe(
        attr(figures[0] ?? '', 'sizes'),
      )
      expect(attr(tag, 'sizes')).toMatch(/\(max-width: 899px\)/)
    }
  })

  it('fills every card with its picture and aims each one at its own focus', () => {
    for (const [index, tag] of figures.entries()) {
      const [across, down] = photoOf(steps[index]?.photo ?? '')?.focus ?? []
      expect(attr(tag, 'class'), `step ${index + 1}`).toBe('order-step__photo')
      expect(attr(tag, 'style'), `step ${index + 1}`).toBe(`object-position:${across}% ${down}%`)
    }
  })

  // The owner, 2026-10-05: "remove all the image names". The photo's alt says what it shows.
  it('labels no picture with its room', () => {
    for (const [index, card] of cards.entries()) {
      const photo = photoOf(steps[index]?.photo ?? '')
      expect(card, `step ${index + 1}`).not.toContain('order-step__room')
      expect(card, `step ${index + 1}`).not.toContain(`>${photo?.caption}<`)
    }
  })

  /*
   * The words come first in the markup and the picture is laid behind them by CSS, so a screen
   * reader hears "Your quote" before "Two technicians in lab coats…".
   */
  it('puts each step’s words before its picture in the markup', () => {
    for (const [index, card] of cards.entries()) {
      expect(card.indexOf('order-step__words'), `step ${index + 1}`).toBeGreaterThan(-1)
      expect(card.indexOf('order-step__words'), `step ${index + 1}`).toBeLessThan(
        card.indexOf('<img'),
      )
    }
  })

  it('names each stage once, marks whose move each step is (decision D23), and numbers it for the eye only', () => {
    const names = [...stepsHtml.matchAll(/order-stage__name">([^<]*)</g)].map((match) => match[1])
    expect(names).toEqual(ORDER_PHASES.map((phase, index) => `Stage ${index + 1} · ${phase.name}`))
    // The pill is for the eye; a screen reader hears the hidden words below instead.
    const actors = [
      ...stepsHtml.matchAll(
        /order-step__actor order-step__actor--(\w+)" aria-hidden="true">(\w+)</g,
      ),
    ]
    expect(actors.map((match) => match[1])).toEqual(steps.map((step) => step.actor))
    expect(actors.map((match) => match[2])).toEqual(steps.map((step) => step.actor))
    const numbers = [
      ...stepsHtml.matchAll(/<span class="order-step__number[^"]*" aria-hidden="true">(\d+)</g),
    ]
    expect(numbers.map((match) => match[1])).toEqual(
      steps.map((_, index) => String(index + 1).padStart(2, '0')),
    )
    // The drawn line went with the timeline it ran down (polish D4).
    expect(timelineHtml).not.toContain('timeline__line')
  })

  /*
   * Home page audit, 2026-10-17: a screen reader heard a bare "You" or "We" beside each step, and
   * iOS VoiceOver reads a list without bullets as plain text (WebKit bug 304137), so the order's
   * steps were not a list there at all. Each step now says "Step 3, our move", and both lists say
   * their role.
   */
  it('says each step and whose move it is to a screen reader, and both lists say they are lists', () => {
    const said = [...stepsHtml.matchAll(/<span class="visually-hidden">([^<]*)</g)].map(
      (match) => match[1],
    )
    expect(said).toEqual(
      steps.map(
        (step, index) => `Step ${index + 1}, ${step.actor === 'You' ? 'your move' : 'our move'}`,
      ),
    )
    // Both kinds of mover appear, so the two wordings are each checked at least once.
    expect(new Set(said.map((words) => words?.split(', ')[1]))).toEqual(
      new Set(['your move', 'our move']),
    )
    expect(stepsHtml).toMatch(/<ol class="order-stages" role="list"/)
    expect(stepsHtml.match(/<ol class="order-stage__steps" role="list"/g)).toHaveLength(4)
  })
})

/*
 * Home page audit, 2026-10-17: the section around the cards rose in on scroll, and a stopped card
 * moves with a moved ancestor, so the first stopped card drifted under the bar. The heading rises
 * instead, on the home page and on the guide. What would have to break: `data-site-reveal` back on
 * the section, or on any element the cards sit inside.
 */
describe('nothing the stage cards sit in rises in on scroll', () => {
  const wrappers = (html: string) => {
    const at = html.indexOf('<ol class="order-stages"')
    expect(at, 'the cards are not on the page').toBeGreaterThan(0)
    // Every element opened before the cards and not yet closed is one they sit in.
    const open: string[] = []
    for (const tag of html.slice(0, at).matchAll(/<(\/?)([a-z0-9]+)([^>]*?)(\/?)>/g)) {
      if (tag[4] === '/' || /^(img|br|hr|input|meta|link)$/.test(tag[2] ?? '')) continue
      if (tag[1] === '/') open.pop()
      else open.push(tag[3] ?? '')
    }
    return open
  }

  it('on the home page and on the guide', () => {
    for (const [page, html] of [
      ['home', timelineHtml],
      ['guide', guideHtml],
    ] as const) {
      const around = wrappers(html)
      expect(around.length, `${page}: no element around the cards`).toBeGreaterThan(0)
      expect(
        around.filter((attributes) => attributes.includes('data-site-reveal')),
        `${page}: the cards sit inside an element that rises in`,
      ).toEqual([])
    }
    // The control: the heading still rises in on both.
    expect(timelineHtml).toMatch(/<div class="site-container" data-site-reveal/)
    expect(guideHtml).toMatch(/<div class="site-container prose prose--guide" data-site-reveal/)
  })
})

describe('the order guide draws the home page’s eight steps (Q41, X21)', () => {
  it('its "The eight steps" section is the order steps, with no steps of its own', () => {
    const section = ORDER_GUIDE.sections.find((entry) => entry.heading === 'The eight steps')
    expect(section?.blocks).toEqual([{ kind: 'orderSteps' }])
    const points = ORDER_GUIDE.sections.flatMap((entry) =>
      entry.blocks.flatMap((block) => (block.kind === 'point' ? [block.title] : [])),
    )
    expect(
      points.filter((title) => /^\d\./.test(title)),
      'a numbered step of its own',
    ).toEqual([])
  })

  it('renders the same list, word for word, as the home page', () => {
    expect(guideHtml).toContain(stepsHtml)
    for (const old of ['You send what you have', 'We send your quote', 'We make your sample']) {
      expect(guideHtml).not.toContain(old)
    }
  })
})

describe('no photo appears twice on the home page (VA-34)', () => {
  const slugs = [
    ...imgTags(aboutHtml).map((tag) => slugOf(attr(tag, 'src'))),
    ...imgTags(timelineHtml).map((tag) => slugOf(attr(tag, 'src'))),
  ]

  // Nine since D41 (owner, 2026-10-16): №01 stands on the roof photo alone, and the front of the
  // building left the home page.
  it('draws №01 and №04 from nine different files', () => {
    expect(slugs).toHaveLength(9)
    expect(duplicates(slugs.filter((slug): slug is string => slug !== null))).toEqual([])
  })

  // The stitching floor is the hero's photo, so №04 shows the front of the works instead (owner,
  // 2026-10-17); until then the front of the building was the one left out.
  it('uses every photo but the stitching floor once, and the hero keeps that one', () => {
    // The factory page's and the guides' rooms of 2026-12-09 are not the home page's.
    const homeless = new Set([
      'cutting',
      'sewing-machine',
      'sewing-closeup',
      'gsm-cutter',
      'specimen-rack',
      'embroidery',
      'hand-inspection',
    ])
    expect([...slugs].sort()).toEqual(
      FACTORY_PHOTOS.map((photo) => photo.slug)
        .filter((slug) => slug !== 'stitching' && !homeless.has(slug))
        .sort(),
    )
  })

  // NEGATIVE CONTROL, on a list of its own so it holds whatever the page draws: the check
  // names a repeat when one is planted, and a clean list gives it nothing to name.
  it('sees a photo that is shown twice', () => {
    expect(duplicates(['exterior', 'lab', 'packing', 'lab'])).toEqual(['lab'])
    expect(duplicates(['exterior', 'lab', 'packing'])).toEqual([])
  })
})

describe('the factory strip is gone, and the numbering closed up (VA-29)', () => {
  it('the home page no longer draws "Inside the factory"', () => {
    expect(HOME_PAGE).not.toContain('FactoryPhotos')
    expect(HOME_PAGE).not.toMatch(/Inside the factory/i)
    expect(existsSync(join(import.meta.dirname, 'components', 'site', 'FactoryPhotos.tsx'))).toBe(
      false,
    )
    expect(existsSync(join(import.meta.dirname, 'components', 'site', 'FactoryLightbox.tsx'))).toBe(
      false,
    )
    expect(SITE_CSS).not.toMatch(/\.factory-grid|\.factory-tile|\.lightbox/)
  })

  it('numbers the sections №01 to №05, with the works (and the ask) last', () => {
    const numbers = [...HOME_PAGE.matchAll(/section-number">(№\d+) · ([^<]+)</g)]
      .filter((match) => !/[\u0400-\u04FF]/.test(match[2] ?? ''))
      .map((match) => [match[1], match[2]])
    // №01 and №04 are drawn by AboutSection and OrderTimeline, not in this file.
    expect(numbers).toEqual([
      ['№02', 'What we make'],
      ['№03', 'See it before it exists'],
      ['№05', 'The works'],
    ])
    // "Talk to us" was №06 until the owner merged it into №05 (2026-10-16, D40).
    expect(HOME_PAGE).not.toMatch(/№0[67]/)
  })
})

describe('the cards, in the stylesheet (D42)', () => {
  it('no longer cuts anything to the timeline’s square', () => {
    expect(SITE_CSS).not.toContain('.photo-figure__frame--square')
    expect(SITE_CSS).not.toMatch(/\.timeline__/)
  })

  /*
   * The stack stops cards only for someone who allows motion, on every screen since the home page
   * audit (2026-10-17: "stack on all phones"; a card taller than the screen stops at its foot).
   * Until then it also needed a screen 40rem tall from 900px and 50rem below it. Nothing animated
   * since D42; since D47 (owner, 2026-10-19) a phone stacks one step to a card and a covered step
   * sinks back, and the computer's four cards still animate nothing. Both are measured in a browser;
   * this pins where the rules sit, so a later edit cannot lift one out of its guard.
   */
  it('stops the cards only inside their guard, and sinks a step only on a phone', () => {
    const guards = [
      ...SITE_CSS.matchAll(
        /@media screen and \(prefers-reduced-motion: no-preference\) \{([\s\S]*?)\n\}/g,
      ),
    ].map((match) => match[1] ?? '')
    const own = guards.find((block) => block.includes('.order-stage {')) ?? ''
    expect(own, 'the stack’s guard is not where this test looks').toMatch(/\.order-stage \{/)
    expect(own).toMatch(/position:\s*sticky/)
    const outside = SITE_CSS.replace(own, '')
    expect(outside).not.toMatch(/\.order-stage\b[^{]*\{[^}]*position:\s*sticky/)
    // The sink: only inside the scroll-timeline support check, for a phone that allows motion.
    const sink =
      /@supports \(timeline-scope: --a\) and \(animation-timeline: view\(\)\) \{\s*@media screen and \(prefers-reduced-motion: no-preference\) and \(max-width: 899px\) \{([\s\S]*?)\n {2}\}\n\}/.exec(
        SITE_CSS,
      )?.[1]
    expect(sink, 'the sink is not inside its phone guard').toMatch(/animation:\s*order-step-sink/)
    const rest = SITE_CSS.replace(sink ?? '', '')
    expect(rest).not.toMatch(/animation(?:-name)?\s*:[^;]*order-step-sink/)
    expect(SITE_CSS).not.toMatch(/order-step-shade|--order-steps/)
  })
})

/*
 * The Russian steps' photos speak Russian (the language audit of 2026-11-15 found these alts in
 * English on /ru and the order guide): every picture's alt is its Russian words in
 * factoryPhotos.ru.ts, never the English one.
 */
describe('the order steps on a Russian page', () => {
  it('describe every photo in Russian', () => {
    const html = renderToStaticMarkup(OrderSteps({ locale: 'ru' }))
    const alts = [...html.matchAll(/<img[^>]*\salt="([^"]*)"/g)].map((match) => match[1] ?? '')
    expect(alts.length).toBeGreaterThan(0)
    for (const alt of alts) expect(alt, alt).toMatch(/[А-яЁё]/)
    for (const photo of FACTORY_PHOTOS) expect(html, photo.slug).not.toContain(`alt="${photo.alt}"`)
  })
})
