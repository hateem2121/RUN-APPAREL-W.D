import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CURTAIN_TIMING,
  fillDriver,
  counterYear,
  curtainReport,
  curtainPercent,
  liftReason,
  PRELOADER_BOOT_SCRIPT,
  PRELOADER_CEILING_MS,
  PRELOADER_FALLBACK_MS,
  PRELOADER_FINISH_MS,
  PRELOADER_HOLD_MS,
  PRELOADER_LATEST_LIFT_MS,
  PRELOADER_SHOWPIECE_MS,
  stepShown,
} from './preloader'
import { escapeRegExp } from '../../regexEscape.mjs'

/**
 * The /about preloader's decision (as the owner ruled on 2026-10-09: "No saving:
 * arriving from outside"). The pre-paint script is run here against stand-in browsers, so each
 * reason it must stay hidden is proved, and so is the one case that shows it.
 */
type Visit = {
  webdriver?: boolean
  reducedMotion?: boolean
  coarsePointer?: boolean
  navigation?: string | null
  referrer?: string
  host?: string
  /** Bytes the stylesheet took from the network: 0 is the browser's own copy, from an earlier visit. */
  stylesheetBytes?: number
  /** Its size unpacked: Safari says 0 for a kept file, Chromium and Firefox the real one. */
  stylesheetBody?: number
}

function run(visit: Visit): {
  shown: boolean
  stored: number
  clickListeners: number
  listeners: string[]
} {
  const attributes = new Map<string, string>()
  const listeners: string[] = []
  let stored = 0
  let clickListeners = 0
  const storage = {
    setItem: () => {
      stored += 1
    },
    getItem: () => null,
  }
  const scope = {
    document: {
      documentElement: {
        setAttribute: (name: string, value: string) => attributes.set(name, value),
      },
      referrer: visit.referrer ?? '',
      addEventListener: (type: string) => listeners.push(type),
    },
    addEventListener: (type: string) => {
      if (type === 'click' || type === 'pointerdown') clickListeners += 1
    },
    navigator: { webdriver: visit.webdriver ?? false },
    matchMedia: (query: string) => ({
      matches: query.includes('reduce')
        ? (visit.reducedMotion ?? false)
        : query.includes('coarse')
          ? (visit.coarsePointer ?? false)
          : false,
    }),
    performance: {
      getEntriesByType: (type: string) => {
        if (type === 'resource')
          return [
            {
              name: 'https://wear-run.com/_next/static/chunks/site.css',
              transferSize: visit.stylesheetBytes ?? 21_000,
              decodedBodySize: visit.stylesheetBody ?? 113_742,
            },
          ]
        return visit.navigation === null ? [] : [{ type: visit.navigation ?? 'navigate' }]
      },
    },
    location: { host: visit.host ?? 'wear-run.com' },
    URL,
    sessionStorage: storage,
    localStorage: storage,
  }
  new Function(...Object.keys(scope), PRELOADER_BOOT_SCRIPT)(...Object.values(scope))
  return { shown: attributes.get('data-preload') === 'on', stored, clickListeners, listeners }
}

describe('the /about preloader decides before the first paint', () => {
  it('shows for a visitor arriving from a search, another site, or a typed address', () => {
    expect(run({ referrer: 'https://www.google.com/' }).shown).toBe(true)
    expect(run({ referrer: 'https://www.linkedin.com/feed/' }).shown).toBe(true)
    expect(run({ referrer: '' }).shown).toBe(true)
  })

  // Owner, 25 Dec 2026: "Skip it for returners". Their page is ready at 0.1 s; the curtain hid it.
  it('stays hidden for somebody whose browser already holds the site from an earlier visit', () => {
    expect(run({ stylesheetBytes: 0 }).shown).toBe(false)
    expect(run({ stylesheetBytes: 21_000 }).shown).toBe(true)
  })

  // Measured on the live site, 25 Dec 2026, WebKit with a kept profile: first visit 22232 / 113742,
  // second visit 0 / 0. Asking for a body too kept the curtain for every returning Safari visitor.
  it('stays hidden for a returning Safari, which gives a kept file no size at all', () => {
    expect(run({ stylesheetBytes: 0, stylesheetBody: 0 }).shown).toBe(false)
  })

  it('stays hidden when coming from another page of the site', () => {
    expect(run({ referrer: 'https://wear-run.com/products' }).shown).toBe(false)
  })

  it('stays hidden on a reload or a step back, never under reduced motion, automation, or coarse-pointer mobile', () => {
    expect(run({ navigation: 'reload' }).shown).toBe(false)
    expect(run({ navigation: 'back_forward' }).shown).toBe(false)
    expect(run({ reducedMotion: true }).shown).toBe(false)
    expect(run({ webdriver: true }).shown).toBe(false)
    const mobile = run({ coarsePointer: true, referrer: 'https://www.google.com/' })
    expect(mobile.shown).toBe(false)
    expect(mobile.clickListeners).toBe(0)
    expect(mobile.listeners).toEqual([])
  })

  it('stores nothing on the device, whatever it decides (the privacy page promises it)', () => {
    for (const visit of [{}, { navigation: 'reload' }, { referrer: 'https://wear-run.com/' }]) {
      expect(run(visit).stored).toBe(0)
    }
    expect(PRELOADER_BOOT_SCRIPT).not.toMatch(/Storage|cookie/)
  })

  it('is a constant: nothing a visitor or the CMS sends can reach it', () => {
    // Built like themeBoot.ts: no template holes, so CodeQL has no input to trace into it.
    expect(PRELOADER_BOOT_SCRIPT).not.toMatch(/\$\{/)
  })

  // NEGATIVE CONTROL: a script that skipped the referrer check would show from inside the site.
  it('sees the fault: without the referrer check it would show from the site itself', () => {
    const broken = PRELOADER_BOOT_SCRIPT.replace(/if\(r\)/, 'if(false)')
    expect(broken, 'the planted fault did not land').not.toBe(PRELOADER_BOOT_SCRIPT)
    const attributes = new Map<string, string>()
    new Function('document', 'navigator', 'matchMedia', 'performance', 'location', 'URL', broken)(
      {
        documentElement: { setAttribute: (n: string, v: string) => attributes.set(n, v) },
        referrer: 'https://wear-run.com/products',
      },
      { webdriver: false },
      () => ({ matches: false }),
      { getEntriesByType: () => [{ type: 'navigate' }] },
      { host: 'wear-run.com' },
      URL,
    )
    expect(attributes.get('data-preload')).toBe('on')
  })
})

describe('the roll never jumps and never runs backwards', () => {
  it('needs the whole showpiece to go from 1889 to this year, in 16 ms frames', () => {
    let shown = 0
    let frames = 0
    while (shown < 1 && frames < 1000) {
      const next = stepShown(shown, 1, 16, false, CURTAIN_TIMING)
      expect(next).toBeGreaterThanOrEqual(shown)
      shown = next
      frames += 1
    }
    expect(frames * 16).toBeGreaterThanOrEqual(PRELOADER_SHOWPIECE_MS)
  })

  it('finishes what is left within the finish time once capped', () => {
    let shown = 0.3
    let spent = 0
    while (shown < 1 && spent < 1000) {
      shown = stepShown(shown, 1, 16, true, CURTAIN_TIMING)
      spent += 16
    }
    expect(spent).toBeLessThanOrEqual(PRELOADER_FINISH_MS + 16)
  })

  it('never moves back when real progress is lower than what is shown', () => {
    expect(stepShown(0.6, 0.4, 16, false, CURTAIN_TIMING)).toBe(0.6)
  })

  it('shows the year and the percent from the same value, landing together', () => {
    expect(counterYear(0, 1889, 2026)).toBe(1889)
    expect(counterYear(1, 1889, 2026)).toBe(2026)
    expect(counterYear(0.5, 1889, 2026)).toBe(1958)
    expect(curtainPercent(0)).toBe(0)
    expect(curtainPercent(1)).toBe(100)
    expect(curtainPercent(0.954)).toBe(95)
  })
})

describe('when the curtain lifts, counted from when it appears', () => {
  const at = (sinceAppearMs: number, ready: boolean, shown: number, interacted = false) =>
    liftReason({ sinceAppearMs, ready, shown, interacted }, CURTAIN_TIMING)

  it('never before the whole roll has played, even when the page is ready at once', () => {
    expect(at(PRELOADER_SHOWPIECE_MS - 1, true, 1)).toBe(null)
    expect(at(PRELOADER_SHOWPIECE_MS, true, 1)).toBe('ready')
  })

  it('never while the year is still rolling', () => {
    expect(at(2000, true, 0.9)).toBe(null)
    expect(at(PRELOADER_CEILING_MS, false, 0.97)).toBe(null)
  })

  it('at the ceiling once the last year is on screen, ready or not', () => {
    expect(at(PRELOADER_CEILING_MS, false, 1)).toBe('cap')
  })

  it('at once when the visitor acts and the roll has finished', () => {
    expect(at(300, false, 1, true)).toBe('interaction')
  })
})

/*
 * Within 1 s of its first paint, whatever the page (owner, 17 Dec 2026, theme H): real visitors saw it
 * 1.56 s at the median, and up to 3 s. The latest lift is the ceiling, then what is left of the roll
 * in the finish time, then this year's hold, each step landing on a frame.
 */
describe('the curtain lifts within 1 s of its first paint', () => {
  /** The latest lift for a set of timings, as the driver's rules make it. */
  const latest = (t: { ceiling: number; finish: number; hold: number }) =>
    t.ceiling + t.finish + t.hold + 2 * 17

  it('even on a page that never finishes loading', () => {
    expect(PRELOADER_LATEST_LIFT_MS).toBe(latest(CURTAIN_TIMING))
    expect(PRELOADER_LATEST_LIFT_MS).toBeLessThanOrEqual(1000)
    // The roll fits inside the ceiling, so a ready page lifts on "ready", not on the cap.
    expect(PRELOADER_SHOWPIECE_MS + PRELOADER_HOLD_MS).toBeLessThan(1000)
    expect(PRELOADER_SHOWPIECE_MS).toBeLessThanOrEqual(PRELOADER_CEILING_MS)
  })

  // NEGATIVE CONTROL: the timings until 17 Dec 2026 (a 3 s ceiling) are caught.
  it('sees the fault: the old 3 s ceiling', () => {
    expect(
      latest({ ceiling: 3000, finish: PRELOADER_FINISH_MS, hold: PRELOADER_HOLD_MS }),
    ).toBeGreaterThan(1000)
  })
})

describe('the shipped script runs the tested functions', () => {
  it('each function works with nothing from its module, as it will inline', () => {
    for (const fn of [stepShown, liftReason, counterYear, curtainPercent]) {
      const alone = new Function(`return (${String(fn)})`)() as (...a: unknown[]) => unknown
      expect(() => alone(0.5, 1, 16, false, CURTAIN_TIMING)).not.toThrow()
    }
    expect(PRELOADER_BOOT_SCRIPT).toContain(String(stepShown))
    expect(PRELOADER_BOOT_SCRIPT).toContain(String(liftReason))
  })
})

describe("the CSS fallback lifts after the script's ceiling and finish", () => {
  it('site.css delays the fallback curtain by exactly PRELOADER_FALLBACK_MS', () => {
    const css = readFileSync(
      join(import.meta.dirname, '..', 'app', '(frontend)', 'site.css'),
      'utf8',
    )
    const rule = /html\[data-preload="on"\] \.preloader__lockup \{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rule, 'the fallback rule was not found, so nothing was measured').not.toBe('')
    expect(/animation-delay:\s*(\d+)ms/.exec(rule)?.[1]).toBe(String(PRELOADER_FALLBACK_MS))
    expect(PRELOADER_FALLBACK_MS).toBe(PRELOADER_CEILING_MS + PRELOADER_FINISH_MS + 600)
  })
})

describe('the curtain leaves gently and never holds the page itself', () => {
  const css = readFileSync(join(import.meta.dirname, '..', 'app', '(frontend)', 'site.css'), 'utf8')
  const block = (selector: string) =>
    new RegExp(`${escapeRegExp(selector)} \\{([^}]*)\\}`).exec(css)?.[1] ?? ''

  it('fades the year and the mark out over --ui instead of hiding them in one frame (A9)', () => {
    const rule = block('html[data-preload="lifting"] .preloader__lockup')
    expect(rule, 'the lifting rule was not found').not.toBe('')
    expect(rule).toMatch(/opacity:\s*0/)
    expect(rule).toMatch(/transition:[^;]*opacity var\(--ui\)/)
  })

  // Review I1 and I2 (12 Nov 2026): the curtain is `inert`, so a `pointer-events: auto` on it took no
  // tap at all, and had it worked, a curtain stuck on "on" would have eaten every tap for good. The
  // tap is kept from the page by the driver's click catcher instead (firstArrival.spec.ts proves it
  // with a real link under the tap), and the curtain itself never takes one.
  it('never takes a tap itself, so a stuck curtain cannot block the page', () => {
    expect(block('html[data-preload] .preloader')).toMatch(/pointer-events:\s*none/)
    expect(css).not.toMatch(/\.preloader \{[^}]*pointer-events:\s*auto/)
  })
})

describe('what the curtain reports after it lifts (F3)', () => {
  it('the whole time it covered the page and why it left', () => {
    expect(curtainReport({ appearedAt: 1706, liftedAt: 3256.4, reason: 'cap' })).toEqual({
      shownMs: 1550.4,
      reason: 'cap',
    })
  })

  it('nothing when the curtain never showed or has not lifted', () => {
    expect(curtainReport(undefined)).toBe(null)
    expect(curtainReport({ appearedAt: null, liftedAt: 900, reason: 'cap' })).toBe(null)
  })
})

// Review M1 (13 Nov 2026): `String.replace` reads `$&`, `$'` and `` $` `` in a replacement STRING as
// patterns, so a function body containing one (a minifier's `$`-names can) would be inlined wrong.
describe('the driver is filled in word for word (M1)', () => {
  it("inserts text holding $& and $' exactly as written", () => {
    expect(fillDriver('a=__X__;b=__Y__', { __X__: 'f($&)', __Y__: "g($')" })).toBe(
      "a=f($&);b=g($')",
    )
  })
})
