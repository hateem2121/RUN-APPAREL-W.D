import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { CURSOR_RING_INFLATED_SCALE } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'

/**
 * Regression guards for measurements in the 2026-09-06 beta-website audit (kept privately) that
 * PASSED and that nothing was holding in place.
 *
 * ⚠️ WHY A SEPARATE FILE FROM publicSite.test.ts. That file gates what the marketing
 * site must DO. These four gate properties the audit measured once and scored 8–9
 * precisely because "a number measured once is a fact about Tuesday" — each is true
 * today and each would go quietly false under an ordinary change. The audit ID is on
 * every case so a future reader can find the original measurement.
 *
 * Everything here reads FILES. The rendered half of the same audit rows lives in
 * `apps/cms/e2e/` — a computed style or a layout box can only be measured in a browser,
 * and this repo has shipped four gates that measured nothing by asserting the source
 * text of something whose effect had moved elsewhere.
 */

const CMS_ROOT = join(import.meta.dirname, '..')
const REPO_ROOT = join(CMS_ROOT, '..', '..')
const read = (...parts: string[]) => readFileSync(join(...parts), 'utf8')

/** Blank comment BODIES, preserving offsets — the same helper publicSite.test.ts uses. */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/^[ \t]*\/\/.*$/gm, (line) => ' '.repeat(line.length))
}

/**
 * The import statements in `source` that bring `from` in as a VALUE (anything but `import type`),
 * read one statement at a time. This code writes no semicolons, so a pattern running to the next
 * `;` crossed from one import into the next and read `import { pageHeld } …` above
 * `import type Lenis` as a value import of Lenis (2026-10-04).
 */
function valueImports(source: string, from: string): string[] {
  return [...source.matchAll(/^import\s[\s\S]*?\sfrom\s+'([^']+)'/gm)]
    .filter((match) => match[1] === from && !/^import\s+type\b/.test(match[0]))
    .map((match) => match[0])
}

function walk(dir: string, extensions: string[]): string[] {
  const out: string[] = []
  const step = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) {
        // Build output, not source. `.open-next/` carries a bundled copy of every
        // stylesheet in the repo, so scanning it would find the viewer's CSS inside the
        // CMS and report a violation that does not exist in any file anyone edits.
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
        step(full)
        continue
      }
      // Test files are excluded, and this one is the reason: the first run of this
      // file reported ITSELF as an offender twice, because the assertions below name
      // the very patterns they forbid. Same false positive publicSite.test.ts and
      // tokens.test.ts each hit once.
      if (entry.name.includes('.test.')) continue
      if (extensions.some((ext) => entry.name.endsWith(ext))) out.push(full)
    }
  }
  if (existsSync(dir)) step(dir)
  return out
}

describe('FA-F-06 / XS-06 — the site smooth-scrolls exactly as the viewer does, from one file', () => {
  /**
   * ⚠️ THIS GUARD USED TO FORBID LENIS ON THE SITE (2026-09-06), and the owner reversed that
   * (decision 5; XS-06, OI-2; amendment dated 2026-09-25 in docs/DECISIONS-BETA-WEBSITE.md):
   * one site, one feel. What it guards now is that the site's smooth scroll stays the
   * VIEWER'S — same library version, same glide, same trusted-wheel predicate — and stays in
   * one place, loaded only after the automation / reduced-motion gate. The behaviour itself
   * (keys, back button, touch, reduced motion) is proven in a browser by
   * e2e/smoothScroll.spec.ts; this file holds only what a source read can.
   */
  const SMOOTH = join(CMS_ROOT, 'src', 'components', 'site', 'SmoothScroll.tsx')
  const VIEWER_MOTION = join(REPO_ROOT, 'apps', 'viewer', 'src', 'lib', 'motion.ts')

  it("declares the viewer's exact Lenis version", () => {
    const version = (dir: string) =>
      (JSON.parse(read(dir, 'package.json')) as { dependencies?: Record<string, string> })
        .dependencies?.lenis
    expect(version(CMS_ROOT)).toBeDefined()
    expect(version(CMS_ROOT)).toBe(version(join(REPO_ROOT, 'apps', 'viewer')))
  })

  it('names Lenis in one file only, and loads it only by a dynamic import', () => {
    const offenders: string[] = []
    for (const file of walk(join(CMS_ROOT, 'src'), ['.ts', '.tsx', '.css'])) {
      if (file === SMOOTH || /\.test\.tsx?$/.test(file)) continue
      const source = stripComments(readFileSync(file, 'utf8'))
      if (/\blenis\b/i.test(source)) offenders.push(file.slice(REPO_ROOT.length + 1))
    }
    expect(offenders, 'Lenis spread beyond SmoothScroll.tsx').toEqual([])
    const source = stripComments(read(SMOOTH))
    // `import type` is erased at build; a VALUE import would put the library in every
    // visitor's download, reduced-motion ones included (the viewer's 2026-09-04 trap).
    expect(valueImports(source, 'lenis'), 'a value import of the library').toEqual([])
    expect(source).toMatch(/import\('lenis'\)/)
  })

  it('NEGATIVE CONTROL: that import check sees a value import, on one line or on several', () => {
    const typeOnly =
      "import { pageHeld } from '@run-apparel/shared'\nimport type Lenis from 'lenis'"
    expect(valueImports(typeOnly, 'lenis')).toEqual([])
    expect(valueImports("import { a } from 'x'\nimport Lenis from 'lenis'", 'lenis')).toHaveLength(
      1,
    )
    expect(valueImports("import {\n  default as Lenis,\n} from 'lenis'", 'lenis')).toHaveLength(1)
  })

  it('glides like the viewer and takes only a wheel a person rolled', () => {
    const source = stripComments(read(SMOOTH))
    const viewerDuration = /SCROLL_DURATION_S\s*=\s*([\d.]+)/.exec(read(VIEWER_MOTION))?.[1]
    const siteDuration = /SITE_SCROLL_DURATION_S\s*=\s*([\d.]+)/.exec(source)?.[1]
    expect(siteDuration).toBeDefined()
    expect(siteDuration).toBe(viewerDuration)
    expect(source).toMatch(/virtualScroll:\s*\(\{\s*event\s*\}\)\s*=>\s*event\.isTrusted/)
    // …and none while a pop-up holds the page (polish F2/F3, packages/shared/src/pageHold.ts).
    expect(source).toMatch(/virtualScroll:[^\n]*&&\s*!pageHeld\(document\)/)
    // The gate runs before the import, not inside the library's options.
    const gate = source.search(/navigator\.webdriver/)
    const load = source.search(/import\('lenis'\)/)
    expect(gate).toBeGreaterThan(-1)
    expect(gate).toBeLessThan(load)
  })

  it('never sets scroll-behavior: smooth', () => {
    const offenders: string[] = []
    for (const file of walk(join(CMS_ROOT, 'src'), ['.ts', '.tsx', '.css'])) {
      const source = stripComments(readFileSync(file, 'utf8'))
      // `scroll-behavior: smooth` retargets every in-page jump, including the skip link,
      // which is the one navigation a keyboard user has — and it would fight Lenis.
      if (/scroll-behavior:\s*smooth/i.test(source))
        offenders.push(file.slice(REPO_ROOT.length + 1))
    }
    expect(offenders).toEqual([])
  })
})

describe('FA-Q-03 — the custom cursor is one cursor on both surfaces', () => {
  /**
   * MEASURED 2026-09-06: the dot and the ring look identical on the site and in the
   * viewer. They are drawn by two independent implementations (FA-H-30, an open
   * finding) which agree only because both defer their APPEARANCE to one stylesheet and
   * share one inflation constant. Both halves of that are one edit from being untrue,
   * and the symptom would be two subtly different cursors on two pages a visitor moves
   * between — the kind of difference nobody can name and everybody feels.
   */
  const BASE_CSS = join(REPO_ROOT, 'packages', 'ui', 'src', 'base.css')

  it('is styled in packages/ui and nowhere else', () => {
    expect(read(BASE_CSS)).toMatch(/\.cursor-ring\s*\{/)

    const redeclared: string[] = []
    for (const dir of [join(CMS_ROOT, 'src'), join(REPO_ROOT, 'apps', 'viewer', 'src')]) {
      for (const file of walk(dir, ['.css'])) {
        const source = stripComments(readFileSync(file, 'utf8'))
        /*
         * ⚠️ APPEARANCE ONLY, NOT EVERY MENTION. The first draft matched any rule naming
         * the class and failed on site.css's print block, which hides the cursor with
         * `display: none` — correct, and nothing to do with what the cursor looks like
         * on screen. What must stay in one place is its size, its ink and its shape.
         */
        for (const rule of source.matchAll(/\.cursor-(?:dot|ring)[^{}]*\{([^}]*)\}/g)) {
          const body = rule[1] ?? ''
          if (
            /(?:^|;)\s*(?:width|height|border|background|border-radius|translate|scale)\b/.test(
              `;${body}`,
            )
          ) {
            redeclared.push(`${file.slice(REPO_ROOT.length + 1)}: ${body.trim().slice(0, 40)}`)
          }
        }
      }
    }
    expect(
      redeclared,
      'a surface restyled the shared cursor — the two pages now draw different ones',
    ).toEqual([])
  })

  it('shares one cursor controller and inflation constant across both surfaces', () => {
    /*
     * 1.53 is 52/34 — the inflated ring against the resting one, both measured from
     * base.css. Both surfaces delegate to `mountSharedCursor` in
     * `packages/shared/src/cursorController.ts`, which owns `CURSOR_RING_INFLATED_SCALE`
     * so neither surface can drift to a separate factor or cursor loop.
     */
    const site = stripComments(read(CMS_ROOT, 'src', 'components', 'site', 'Cursor.tsx'))
    const viewer = stripComments(read(REPO_ROOT, 'apps', 'viewer', 'src', 'polish', 'Cursor.tsx'))
    const controller = stripComments(
      read(REPO_ROOT, 'packages', 'shared', 'src', 'cursorController.ts'),
    )

    expect(CURSOR_RING_INFLATED_SCALE).toBe(1.53)
    expect(
      valueImports(site, '@run-apparel/shared').some((stmt) => stmt.includes('mountSharedCursor')),
      'the site cursor no longer imports mountSharedCursor from @run-apparel/shared',
    ).toBe(true)
    expect(
      valueImports(viewer, '@run-apparel/shared').some((stmt) =>
        stmt.includes('mountSharedCursor'),
      ),
      'the viewer cursor no longer imports mountSharedCursor from @run-apparel/shared',
    ).toBe(true)
    expect(site.includes('mountSharedCursor(')).toBe(true)
    expect(viewer.includes('mountSharedCursor(')).toBe(true)
    expect(controller.includes('CURSOR_RING_INFLATED_SCALE')).toBe(true)
  })
})

describe('FA-S-05 — every migration this repo adds from here is additive', () => {
  /**
   * MEASURED 2026-09-06: the two migrations pending against production were one
   * `ADD COLUMN` and eleven more plus two leaf tables — no table rebuild, so none of
   * this repo's cascade hazard applied. That was a property of those two files, not of
   * anything enforcing it, and the count has already moved (a third landed 2026-09-07).
   *
   * The durable claim is the SHAPE, so that is what this asserts. `PRAGMA
   * foreign_keys=OFF` is a no-op on D1, `defer_foreign_keys` defers checks but not
   * CASCADES, and a `DROP TABLE` runs an implicit `DELETE` that cascades — which is how
   * a table nobody was watching was emptied on 2026-07-29. A rebuild is not forbidden
   * forever; it is forbidden silently.
   */
  const MIGRATIONS = join(CMS_ROOT, 'src', 'migrations')

  /**
   * The one migration that rebuilds, from the day of the incident above. It is applied,
   * it is history, and rewriting it would be worse than the exception.
   */
  const LEGACY_REBUILD = '20260729_070548_inline_colourways.ts'

  const upBody = (file: string) => {
    const source = stripComments(readFileSync(join(MIGRATIONS, file), 'utf8'))
    const down = source.indexOf('export async function down')
    // `down()` drops things for a living. Only the forward half is asserted.
    return down === -1 ? source : source.slice(0, down)
  }

  const files = () =>
    readdirSync(MIGRATIONS).filter((name) => name.endsWith('.ts') && name !== 'index.ts')

  it('drops, renames and rebuilds nothing on the way up', () => {
    const offenders: string[] = []
    for (const file of files()) {
      if (file === LEGACY_REBUILD) continue
      const found = [...upBody(file).matchAll(/DROP\s+TABLE|DROP\s+COLUMN|RENAME\s+(TO|COLUMN)/gi)]
      if (found.length > 0) offenders.push(`${file}: ${found.map((m) => m[0]).join(', ')}`)
    }
    expect(
      offenders,
      'a migration is destructive on the way up. That may be right — but it is a ' +
        'deliberate decision that needs the cascade note in CLAUDE.md read first, not a ' +
        'diff that slid past.',
    ).toEqual([])
  })

  it('and the exception is real, so this gate is not asserting an empty set', () => {
    // The negative control, permanently wired in: if the legacy file ever stopped
    // matching, the loop above would be exempting nothing and could pass while blind.
    expect(files()).toContain(LEGACY_REBUILD)
    expect(upBody(LEGACY_REBUILD)).toMatch(/DROP\s+TABLE/i)
  })
})

describe('FA-S-06 — the pre-deploy backup is taken AND proven to restore, before migrating', () => {
  /**
   * MEASURED 2026-09-06: `ci.yml` dumps D1, uploads the dump, verifies it restores, and
   * only then runs `migrate:remote`. The ordering is the whole value — a backup taken
   * after the migration is a backup of the damage, and an unverified one is a file.
   * Neither is visible in a green run, and nothing asserted the order.
   *
   * `verifyBackup.test.ts` covers what the verifier decides. This covers that it is
   * reached at all, which is the same class of gap as the gitleaks workflow that scanned
   * 60 bytes and stayed green.
   */
  it('runs backup, then verify, then migrate — in that order, in one job', () => {
    /*
     * ⚠️ COMMENTS STRIPPED FIRST. ci.yml explains all three of these steps at length in
     * prose above them, and this compares POSITIONS — a comment naming `migrate:remote`
     * anywhere above the backup step would fail the gate for a documentation edit. Only
     * what the runner executes counts.
     */
    const workflow = read(REPO_ROOT, '.github', 'workflows', 'ci.yml').replace(/^\s*#.*$/gm, '')
    const at = (pattern: RegExp, label: string) => {
      const index = workflow.search(pattern)
      expect(index, `${label} is not in ci.yml at all`).toBeGreaterThan(-1)
      return index
    }
    const backup = at(/node scripts\/backup-d1\.mjs/, 'the D1 backup')
    const verify = at(/node scripts\/verify-backup\.mjs/, 'the backup verification')
    const migrate = at(/migrate:remote/, 'the production migration')

    expect(backup, 'the backup is taken after the verification').toBeLessThan(verify)
    expect(verify, 'production is migrated before its backup is known to restore').toBeLessThan(
      migrate,
    )
  })
})

describe('XS-02 — one menu bar on both surfaces, styled once', () => {
  /**
   * Owner decision 2026-09-17: "Same menu bars everywhere. The one I prefer is at
   * wear-run.help." The bar's rules moved VERBATIM from the site's stylesheet into
   * packages/ui/src/notch.css, so the site and the 3D viewer draw one bar rather than two
   * copies of it — the arrangement FA-Q-03 above already uses for the cursor.
   *
   * ⚠️ APPEARANCE ONLY, NOT EVERY MENTION. Each surface legitimately keeps its own
   * POSITIONING (the site fixes the bar over the page; the viewer keeps it in the page flow
   * so --header-h measures its stage), the site's asking for the bar's small size
   * (`--notch-small`, which notch.css alone turns into padding; D63), its print block, and the footer's own `.footer-legal .nav-link` overrides. What must stay in one
   * place is how the bar looks and lays out.
   */
  const NOTCH_CSS = join(REPO_ROOT, 'packages', 'ui', 'src', 'notch.css')
  const BAR = /(?:^|[\s,>+~(])\.notch(?:-shell|__[a-z-]+)?(?![\w-])/
  const LOOK =
    /(?:^|;)\s*(?:display|flex(?:-[a-z]+)?|gap|row-gap|column-gap|(?:min-|max-)?(?:width|height)|padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|border(?:-[a-z]+)?|background(?:-[a-z]+)?|color|font(?:-[a-z]+)?|letter-spacing|line-height|text-[a-z-]+|box-shadow|mask|scale|transition|outline(?:-[a-z]+)?|--notch-(?!small\s*:)[a-z-]+)\s*:/
  const restyles = (source: string) =>
    [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, selector = '', body = '']) => {
        // `.link-pending` is CMS-only Next.js `useLinkStatus()` state (LinkPending.tsx), moved
        // out of packages/ui/src/notch.css so the viewer does not ship dead pending-link rules.
        if (selector.includes('.link-pending')) return false
        const names = selector.split(',').map((part) => part.trim())
        const bar = names.some((name) => BAR.test(` ${name}`))
        const bareLink = names.some((name) => /^\.nav-link(?![\w-])/.test(name))
        return (bar || bareLink) && LOOK.test(`;${body}`)
      })
      .map(([, selector = '']) => selector.trim().replace(/\s+/g, ' ').slice(0, 60))

  it('draws the bar in packages/ui and nowhere else', () => {
    expect(existsSync(NOTCH_CSS), 'packages/ui/src/notch.css is missing').toBe(true)
    expect(read(NOTCH_CSS)).toMatch(/\.notch\s*\{/)
    const offenders: string[] = []
    for (const dir of [join(CMS_ROOT, 'src'), join(REPO_ROOT, 'apps', 'viewer', 'src')]) {
      for (const file of walk(dir, ['.css'])) {
        for (const selector of restyles(stripComments(readFileSync(file, 'utf8')))) {
          offenders.push(`${file.slice(REPO_ROOT.length + 1)}: ${selector}`)
        }
      }
    }
    expect(
      offenders,
      'a surface restyled the shared bar — the two hosts now draw different bars. ' +
        'Put the rule in packages/ui/src/notch.css.',
    ).toEqual([])
  })

  it('sees a planted restyle, and allows what each surface keeps (negative control)', () => {
    expect(restyles('.page .notch { color: red; }')).toEqual(['.page .notch'])
    expect(restyles('.nav-link { padding-inline: 2px; }')).toEqual(['.nav-link'])
    expect(restyles('.notch-shell { position: fixed; inset-block-start: 0; }')).toEqual([])
    expect(restyles('.notch-shell[data-bar-small] { --notch-small: 1; }')).toEqual([])
    expect(restyles('.notch-shell { --notch-small: 1; --notch-pad-y: 2px; }')).toEqual([
      '.notch-shell',
    ])
    expect(restyles('.footer-legal .nav-link { padding-inline: 0; }')).toEqual([])
  })

  it('renders the same bar on both hosts: every shared marker is in both headers', () => {
    // The two headers are written in two frameworks (a Next server component with client
    // islands; a Vite client component), so the markup exists twice. These markers are what
    // the stylesheet, the popover and the contract suites depend on. Whitespace is collapsed
    // so the formatter's line breaks cannot matter.
    const flat = (source: string) => stripComments(source).replace(/\s+/g, ' ')
    const siteDir = join(CMS_ROOT, 'src', 'components', 'site')
    const site = flat(
      ['SiteHeader.tsx', 'NavLinks.tsx', 'ThemeSwitch.tsx']
        .map((name) => read(siteDir, name))
        .join('\n'),
    )
    const viewer = flat(read(REPO_ROOT, 'apps', 'viewer', 'src', 'components', 'Header.tsx'))
    const MARKERS = [
      'className="notch-shell"',
      'className="notch"',
      'className="notch__wordmark"',
      'className="notch__nav" aria-label={SITE_NAV_LABEL}',
      'className="notch__menu-btn" popoverTarget={SITE_MENU_ID}',
      'className="notch__icon" aria-hidden="true"',
      '<span className="visually-hidden">{SITE_MENU_NAME}</span>',
      'className="notch__menu" id={SITE_MENU_ID} popover="auto"',
      'SITE_NAV_LINKS.map',
      'className="nav-link"',
      'className="theme-toggle"',
      'theme-toggle__face theme-toggle__face--to-dark',
      'theme-toggle__face theme-toggle__face--to-light',
      '<span className="visually-hidden">{THEME_SWITCH_NAMES.toDark}</span>',
      '<span className="visually-hidden">{THEME_SWITCH_NAMES.toLight}</span>',
    ]
    /*
     * THE RUSSIAN SECTION (2026-11-15) CHOOSES THE BAR'S WORDS BY LANGUAGE on the site only, so
     * markers there take a language-aware form. Each still names the SHARED constant for English:
     * SITE_EQUIVALENT pairs the form with the clause that proves it, and lib/i18n/chrome.test.ts
     * holds CHROME.en's words to those constants by identity. The markup markers are unchanged and
     * still required on both hosts.
     */
    const SITE_EQUIVALENT: Readonly<Record<string, readonly string[]>> = {
      'className="notch__nav" aria-label={SITE_NAV_LABEL}': [
        'className="notch__nav" aria-label={chrome.navLabel}',
      ],
      '<span className="visually-hidden">{SITE_MENU_NAME}</span>': [
        '<span className="visually-hidden">{chrome.menuName}</span>',
      ],
      'SITE_NAV_LINKS.map': [
        'navLinks.slice(0, -1).map',
        'navLinks.slice(-1).map',
        ': [SITE_NAV_LINKS, SITE_MENU_LINKS]',
      ],
      '<span className="visually-hidden">{THEME_SWITCH_NAMES.toDark}</span>': [
        '<span className="visually-hidden">{names.toDark}</span>',
        'russian ? RU_THEME_NAMES : THEME_SWITCH_NAMES',
      ],
      '<span className="visually-hidden">{THEME_SWITCH_NAMES.toLight}</span>': [
        '<span className="visually-hidden">{names.toLight}</span>',
        'russian ? RU_THEME_NAMES : THEME_SWITCH_NAMES',
      ],
    }
    expect(
      MARKERS.filter((marker) =>
        (SITE_EQUIVALENT[marker] ?? [marker]).some((form) => !site.includes(form)),
      ),
      "the site's bar lost a shared marker",
    ).toEqual([])
    // The viewer's bar reads its words in the page's language since the Russian garment pages
    // (2026-11-16: `chrome()`, apps/viewer/src/lib/locale.ts), so the same markers are spelled
    // `c.<word>` there. Each form is still required.
    const VIEWER_EQUIVALENT: Readonly<Record<string, string>> = {
      'className="notch__nav" aria-label={SITE_NAV_LABEL}':
        'className="notch__nav" aria-label={c.navLabel}',
      '<span className="visually-hidden">{SITE_MENU_NAME}</span>':
        '<span className="visually-hidden">{c.menuName}</span>',
      // Contact is drawn apart, last (owner, 18 Dec 2026): the other links are the list less it.
      'SITE_NAV_LINKS.map': 'c.navLinks.slice(0, -1).map',
      '<span className="visually-hidden">{THEME_SWITCH_NAMES.toDark}</span>':
        '<span className="visually-hidden">{c.themeNames.toDark}</span>',
      '<span className="visually-hidden">{THEME_SWITCH_NAMES.toLight}</span>':
        '<span className="visually-hidden">{c.themeNames.toLight}</span>',
    }
    for (const [host, source] of [['the viewer', viewer]] as const) {
      expect(
        MARKERS.filter((marker) => !source.includes(VIEWER_EQUIVALENT[marker] ?? marker)),
        `${host}'s bar lost a shared marker`,
      ).toEqual([])
      expect(
        source.match(/className="notch__icon-line"/g) ?? [],
        `${host}: three Speed Lines`,
      ).toHaveLength(3)
    }
    /*
     * GONE ON BOTH HOSTS (owner, 18 Dec 2026; docs/DECISIONS-BETA-WEBSITE.md D60): the pause
     * button (#728) and the second Contact beside the menu button (#732). Contact is the menu's
     * last link, like the others, and only the system's Reduce motion setting pauses motion.
     */
    const GONE = ['motion-toggle', 'notch__contact', 'toggleMotion', 'MOTION_SWITCH']
    for (const [host, source] of [
      ['the site', site],
      ['the viewer', viewer],
    ] as const) {
      expect(
        GONE.filter((word) => source.includes(word)),
        `${host}'s bar brought back a removed control`,
      ).toEqual([])
    }
    // negative control: the same filter sees a planted one
    expect(GONE.filter((word) => 'className="motion-toggle"'.includes(word))).toEqual([
      'motion-toggle',
    ])
  })

  it('bounds .btn--action-glow to finite iterations, and lets only the system setting reduce motion', () => {
    const baseCss = read(REPO_ROOT, 'packages', 'ui', 'src', 'base.css')
    expect(baseCss).toMatch(
      /\.btn--action-glow\s*\{[^}]*animation:\s*action-glow-pulse\s+var\(--showpiece\)\s+var\(--ease\)\s+3;/,
    )
    expect(baseCss).not.toMatch(/action-glow-pulse[^;\n]*infinite/)
    // The pause button's `data-motion` on <html> is gone (owner, 18 Dec 2026; D60). A rule keyed
    // on it would answer a stale attribute, and nothing may set one now.
    for (const file of ['base.css', 'notch.css']) {
      const css = stripComments(read(REPO_ROOT, 'packages', 'ui', 'src', file))
      expect(css, `${file} still reads the pause button's attribute`).not.toMatch(
        /:root(?::not\()?\[data-motion/,
      )
    }
  })
})
