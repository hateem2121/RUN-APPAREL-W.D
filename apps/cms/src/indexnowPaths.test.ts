import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  COMPANY_PAGE_SOURCES,
  FAMILY_PAGE_SOURCES,
  FAQ_PAGE_SOURCES,
  GLOSSARY_PAGE_SOURCES,
  GUIDE_PAGE_SOURCES,
  POLICY_PAGE_SOURCES,
  PUBLIC_PAGE_SOURCES,
  ruSourcePath,
  VIDEO_PAGE_SOURCES,
} from '../publicViewerHeaders.mjs'
import {
  gitChangedFiles,
  indexNowSelection,
  pathsForChangedFiles,
  SOURCE_FILE_PATHS,
} from '../../../scripts/indexnow-paths.mjs'
import { urlsForPaths } from '../../../scripts/ping-indexnow.mjs'

/**
 * scripts/indexnow-paths.mjs decides which public pages a deploy tells search engines about
 * (plan E10, 2026-10-07). Every rule is shown firing AND not firing: a map that answers `[]`
 * for everything looks exactly like a quiet week, and would stop every page being re-indexed
 * after an edit without one failing check.
 */

const ROUTES = 'apps/cms/src/app/(frontend)'
const LIB = join(import.meta.dirname, 'lib')

/**
 * Russian lib modules that intentionally do NOT trigger static page IndexNow pings:
 * form chrome, outbound email templates, shared UI/media labels, and D1-backed product copy
 * (announced via `ping-indexnow.mjs --since`). Any new `*.ru*.ts` module in `apps/cms/src/lib/`
 * must either have its English key in `SOURCE_FILE_PATHS` or be documented here.
 */
const NON_INDEXNOW_LIB_MODULES = new Set([
  'bylines.ru.ts',
  'careersForm.ru.ts',
  'factoryPhotos.ru.ts',
  'families.ru.ts',
  'garmentTypes.ru.ts',
  'inquiryEmail.ru.ts',
  'inquiryForm.ru.ts',
  'productCustomisation.ru.ts',
  'productDescriptions.ru.ts',
  'templateDownload.ru.ts',
  'templateRequest.ru.ts',
])

describe('which pages a changed source file tells search engines about', () => {
  it('a changed guide file sends only guide paths', () => {
    const paths = pathsForChangedFiles(['apps/cms/src/lib/guides.ts'])
    expect(paths).toEqual(GUIDE_PAGE_SOURCES)
    expect(paths.every((p: string) => p === '/guides' || p.startsWith('/guides/'))).toBe(true)
  })

  it('the guide library and the guide tools send the guide paths too (missed 6-7 Nov 2026)', () => {
    expect(pathsForChangedFiles(['apps/cms/src/lib/guideLibrary.ts'])).toEqual(GUIDE_PAGE_SOURCES)
    expect(pathsForChangedFiles(['apps/cms/src/lib/guideTools.ts'])).toEqual(GUIDE_PAGE_SOURCES)
  })

  it('every guide list guides.ts spreads in comes from a file that is a key', () => {
    // The next file of guides is caught here, not by a deploy that announces nothing.
    const source = readFileSync(join(LIB, 'guides.ts'), 'utf8')
    const lists = [...source.matchAll(/^import \{([^}]*)\} from '\.\/(\w+)'/gm)]
      .filter(([, names]) => /\w*GUIDES\b/.test(names ?? ''))
      .map(([, , file]) => `apps/cms/src/lib/${file}.ts`)
    expect(lists).toContain('apps/cms/src/lib/guideLibrary.ts')
    for (const file of lists) expect(SOURCE_FILE_PATHS, file).toHaveProperty([file])
  })

  it('five words files found by the 2026-11-08 audit send the pages that show them', () => {
    const sent = (file: string) => pathsForChangedFiles([`apps/cms/src/lib/${file}`])
    // Sorted: the map answers in PUBLIC_PAGE_SOURCES order, and every path must survive its filter.
    expect(sent('pageDescriptions.ts').sort()).toEqual(['/', '/contact', '/products'])
    expect(sent('proofShowcase.ts')).toEqual(['/'])
    expect(sent('orderProcess.ts').sort()).toEqual(['/', '/guides/how-a-private-label-order-works'])
    expect(sent('sports.ts')).toEqual(['/custom-teamwear-manufacturer'])
    expect(sent('aboutCopy.ts').sort()).toEqual(['/', '/guides/pakistan-vs-china-vs-turkey'])
  })

  it('the buyer pages, policies and company pages each follow the file that holds their words', () => {
    expect(pathsForChangedFiles(['apps/cms/src/lib/familyPages.ts'])).toEqual(FAMILY_PAGE_SOURCES)
    expect(pathsForChangedFiles(['apps/cms/src/lib/policies.ts'])).toEqual(POLICY_PAGE_SOURCES)
    expect(pathsForChangedFiles(['apps/cms/src/lib/companyPages.ts'])).toEqual(COMPANY_PAGE_SOURCES)
  })

  it('an unrelated change sends nothing (negative control)', () => {
    expect(
      pathsForChangedFiles([
        'apps/shrink/src/index.ts',
        'apps/cms/src/lib/inquiry.ts',
        'README.md',
        'pnpm-lock.yaml',
        '.github/workflows/ci.yml',
        'apps/cms/src/lib/guides.test.ts', // a test changes no page
      ]),
    ).toEqual([])
    expect(pathsForChangedFiles([])).toEqual([])
  })

  it('a route folder sends its own path, and the home page its root', () => {
    expect(pathsForChangedFiles([`${ROUTES}/page.tsx`])).toEqual(['/'])
    expect(pathsForChangedFiles([`${ROUTES}/contact/page.tsx`])).toEqual(['/contact'])
    expect(pathsForChangedFiles([`${ROUTES}/guides/3d-garment-reference/page.tsx`])).toEqual([
      '/guides/3d-garment-reference',
    ])
  })

  it('every public page has a route folder that maps back to exactly its own path', () => {
    // Fails the moment a page joins PUBLIC_PAGE_SOURCES without a route the map understands.
    for (const source of PUBLIC_PAGE_SOURCES) {
      const page = source === '/' ? `${ROUTES}/page.tsx` : `${ROUTES}${source}/page.tsx`
      expect(pathsForChangedFiles([page]), page).toEqual([source])
    }
  })

  it('ignores route files that are not a public page (negative control)', () => {
    expect(pathsForChangedFiles([`${ROUTES}/contact/page.test.ts`])).toEqual([])
    // Not in PUBLIC_PAGE_SOURCES: a draft or private route must never be announced.
    expect(pathsForChangedFiles([`${ROUTES}/not-yet-public/page.tsx`])).toEqual([])
    // The layout and stylesheet touch every page's chrome, not any page's words.
    expect(pathsForChangedFiles([`${ROUTES}/layout.tsx`, `${ROUTES}/site.css`])).toEqual([])
    // Outside the website's route group entirely (the admin).
    expect(pathsForChangedFiles(['apps/cms/src/app/(payload)/admin/page.tsx'])).toEqual([])
  })

  it('a dynamic route folder sends its static prefix when that is a public page', () => {
    expect(pathsForChangedFiles([`${ROUTES}/guides/[slug]/page.tsx`])).toEqual(['/guides'])
    expect(pathsForChangedFiles([`${ROUTES}/not-yet-public/[slug]/page.tsx`])).toEqual([])
  })

  it('merges several changed files into one list, each path once, in site order', () => {
    const paths = pathsForChangedFiles([
      `${ROUTES}/contact/page.tsx`,
      'apps/cms/src/lib/guides.ts',
      `${ROUTES}/guides/page.tsx`,
      `${ROUTES}/page.tsx`,
    ])
    expect(paths).toEqual(
      PUBLIC_PAGE_SOURCES.filter(
        (p: string) => p === '/' || p === '/contact' || GUIDE_PAGE_SOURCES.includes(p),
      ),
    )
    expect(new Set(paths).size).toBe(paths.length)
  })
})

describe('what a deploy submits', () => {
  const push = { eventName: 'push', before: 'a'.repeat(40) }

  it('sends only the changed pages for a push whose diff is known', () => {
    expect(indexNowSelection(push, () => ['apps/cms/src/lib/guides.ts'])).toEqual({
      mode: 'changed',
      paths: GUIDE_PAGE_SOURCES,
    })
  })

  it('sends nothing when no public page changed', () => {
    expect(indexNowSelection(push, () => ['apps/shrink/src/index.ts'])).toEqual({
      mode: 'none',
      paths: [],
    })
  })

  it('falls back to the whole sitemap when there is no trustworthy base (negative control)', () => {
    const neverCalled = () => {
      throw new Error('git must not be asked without a base')
    }
    // A hand-run workflow_dispatch, a first push (forty zeros), no `before` at all.
    expect(indexNowSelection({ eventName: 'workflow_dispatch' }, neverCalled).mode).toBe('all')
    expect(indexNowSelection({ eventName: 'push', before: '0'.repeat(40) }, neverCalled).mode).toBe(
      'all',
    )
    expect(indexNowSelection({ eventName: 'push' }, neverCalled).mode).toBe('all')
    expect(indexNowSelection({}, neverCalled).mode).toBe('all')
  })

  it('falls back to the whole sitemap when git cannot answer', () => {
    expect(indexNowSelection(push, () => null).mode).toBe('all')
  })
})

describe('reading the changed files from real git history', () => {
  function repo(): string {
    const dir = mkdtempSync(join(tmpdir(), 'indexnow-'))
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    const write = (file: string, text: string) => {
      mkdirSync(dirname(join(dir, file)), { recursive: true })
      writeFileSync(join(dir, file), text)
    }
    git('init', '-q', '-b', 'main')
    git('config', 'user.email', 't@example.com')
    git('config', 'user.name', 't')
    git('config', 'commit.gpgsign', 'false')
    write('apps/cms/src/lib/guides.ts', 'v1')
    write('README.md', 'v1')
    write('apps/cms/src/lib/old.ts', 'v1')
    git('add', '-A')
    git('commit', '-q', '-m', 'one')
    write('apps/cms/src/lib/guides.ts', 'v2')
    git('rm', '-q', 'apps/cms/src/lib/old.ts')
    git('add', '-A')
    git('commit', '-q', '-m', 'two')
    return dir
  }

  it('lists what changed since the base, deletions included', () => {
    const dir = repo()
    const base = execFileSync('git', ['rev-parse', 'HEAD~1'], { cwd: dir, encoding: 'utf8' }).trim()
    const files = gitChangedFiles(base, { cwd: dir, fetchMissing: false })
    expect(files?.sort()).toEqual(['apps/cms/src/lib/guides.ts', 'apps/cms/src/lib/old.ts'])
    expect(pathsForChangedFiles(files ?? [])).toEqual(GUIDE_PAGE_SOURCES)
  })

  it('answers null for a base this checkout cannot see, instead of an empty list', () => {
    // [] would read as "nothing changed" and silently skip the ping; null makes the caller
    // fall back to the whole sitemap.
    const dir = repo()
    expect(gitChangedFiles('b'.repeat(40), { cwd: dir, fetchMissing: false })).toBeNull()
  })

  it('answers null when the missing base cannot be fetched either (no network is used)', () => {
    // This repository has no `origin`, so the one-commit fetch of the deploy job fails at
    // once; the answer must still be null, never an empty list.
    const dir = repo()
    expect(gitChangedFiles('b'.repeat(40), { cwd: dir })).toBeNull()
  })
})

describe('turning paths into the URLs IndexNow is sent', () => {
  it('uses the bare origin for the home page, as the sitemap does, and origin plus path otherwise', () => {
    expect(urlsForPaths('https://wear-run.com', ['/', '/guides/3d-garment-reference'])).toEqual([
      'https://wear-run.com',
      'https://wear-run.com/guides/3d-garment-reference',
    ])
  })
})

describe('the Russian section (2026-11-15)', () => {
  it('a Russian words file announces only the Russian twins of its English file’s pages', async () => {
    const { pathsForChangedFiles } = await import('../../../scripts/indexnow-paths.mjs')
    const paths = pathsForChangedFiles(['apps/cms/src/lib/familyPages.ru.ts'])
    expect(paths).toContain('/ru/custom-teamwear-manufacturer')
    expect(paths).not.toContain('/custom-teamwear-manufacturer')
    const library = pathsForChangedFiles(['apps/cms/src/lib/guideLibrary.ru.a.ts'])
    expect(library).toContain('/ru/guides/aql-inspection')
    expect(library.every((path: string) => path.startsWith('/ru'))).toBe(true)
  })

  it('a Russian page file announces its own /ru address', async () => {
    const { pathsForChangedFiles } = await import('../../../scripts/indexnow-paths.mjs')
    expect(pathsForChangedFiles(['apps/cms/src/app/(ru)/ru/contact/page.tsx'])).toEqual([
      '/ru/contact',
    ])
    expect(pathsForChangedFiles(['apps/cms/src/app/(ru)/ru/page.tsx'])).toEqual(['/ru'])
  })
})

describe('7 content modules and CI drift guards (2026-12-12)', () => {
  const sent = (file: string) => pathsForChangedFiles([`apps/cms/src/lib/${file}`])
  const inSiteOrder = (paths: readonly string[]) =>
    PUBLIC_PAGE_SOURCES.filter((p: string) => paths.includes(p))

  const expectedCompanyFactsEn = inSiteOrder([
    '/',
    '/products',
    '/contact',
    ...FAMILY_PAGE_SOURCES,
    ...GUIDE_PAGE_SOURCES,
    ...POLICY_PAGE_SOURCES,
    ...COMPANY_PAGE_SOURCES,
    ...FAQ_PAGE_SOURCES,
    ...GLOSSARY_PAGE_SOURCES,
  ])

  const expectedCompanyFactsRu = inSiteOrder(expectedCompanyFactsEn.map(ruSourcePath))

  it('maps all 7 English content modules to their expected PUBLIC_PAGE_SOURCES paths', () => {
    expect(sent('filmWatch.ts')).toEqual(VIDEO_PAGE_SOURCES)
    expect(sent('guideDiagrams.ts')).toEqual(GUIDE_PAGE_SOURCES)
    expect(sent('journal.ts')).toEqual(['/journal'])
    expect(sent('caseStudies.ts')).toEqual(['/case-studies'])
    expect(sent('companyFacts.ts')).toEqual(expectedCompanyFactsEn)
    expect(sent('buyerQuestions.ts')).toEqual(
      inSiteOrder(['/guides/what-sportswear-buyers-ask', '/ru/guides/what-sportswear-buyers-ask']),
    )
    expect(sent('footballKit.ts')).toEqual(
      inSiteOrder([
        '/custom-football-kit-manufacturer',
        '/faq/orders-and-samples',
        '/guides/minimum-order-and-samples',
        '/ru/custom-football-kit-manufacturer',
        '/ru/faq/orders-and-samples',
        '/ru/guides/minimum-order-and-samples',
      ]),
    )
  })

  it('maps the 5 .ru.ts twins to their Russian PUBLIC_PAGE_SOURCES paths only', () => {
    expect(sent('filmWatch.ru.ts')).toEqual(inSiteOrder(VIDEO_PAGE_SOURCES.map(ruSourcePath)))
    expect(sent('guideDiagrams.ru.ts')).toEqual(inSiteOrder(GUIDE_PAGE_SOURCES.map(ruSourcePath)))
    expect(sent('journal.ru.ts')).toEqual(['/ru/journal'])
    expect(sent('caseStudies.ru.ts')).toEqual(['/ru/case-studies'])
    expect(sent('companyFacts.ru.ts')).toEqual(expectedCompanyFactsRu)
  })

  it('every path in SOURCE_FILE_PATHS exists in PUBLIC_PAGE_SOURCES and has no :slug placeholder', () => {
    for (const [file, paths] of Object.entries(SOURCE_FILE_PATHS)) {
      expect(paths.length, `${file} must map to at least one path`).toBeGreaterThan(0)
      for (const path of paths) {
        expect(path, `${file} -> ${path} must not contain :slug`).not.toContain(':slug')
        expect(PUBLIC_PAGE_SOURCES, `${file} -> ${path} must be in PUBLIC_PAGE_SOURCES`).toContain(
          path,
        )
      }
    }
  })

  it('every *.ru*.ts module in apps/cms/src/lib/ is either mapped in SOURCE_FILE_PATHS or allowlisted', () => {
    const ruModules = readdirSync(LIB)
      .filter((name) => /\.ru(?:\.[a-z])?\.ts$/.test(name))
      .sort()

    expect(ruModules.length).toBeGreaterThan(0)

    const unmapped = ruModules.filter((name) => {
      if (NON_INDEXNOW_LIB_MODULES.has(name)) return false
      const englishKey = `apps/cms/src/lib/${name.replace(/\.ru(?:\.[a-z])?\.ts$/, '.ts')}`
      return !(englishKey in SOURCE_FILE_PATHS)
    })

    expect(
      unmapped,
      'Add each unmapped module to SOURCE_FILE_PATHS in scripts/indexnow-paths.mjs or document why it is excluded in NON_INDEXNOW_LIB_MODULES',
    ).toEqual([])

    for (const allowlisted of NON_INDEXNOW_LIB_MODULES) {
      expect(ruModules, `stale NON_INDEXNOW_LIB_MODULES entry: ${allowlisted}`).toContain(
        allowlisted,
      )
      const englishKey = `apps/cms/src/lib/${allowlisted.replace(/\.ru(?:\.[a-z])?\.ts$/, '.ts')}`
      expect(
        englishKey in SOURCE_FILE_PATHS,
        `${allowlisted} is already mapped in SOURCE_FILE_PATHS; remove it from NON_INDEXNOW_LIB_MODULES`,
      ).toBe(false)
    }
  })
})
