import { PRODUCT_FILM_SIZE } from '@run-apparel/shared'
import { canonicalHrefs } from '../../../scripts/canonical-tags.mjs'
import { PUBLIC_PAGE_SOURCES } from '../publicViewerHeaders.mjs'
import { FILM_WATCH_PAGES } from '../src/lib/filmWatch'
import { THEME_COLOR } from '../src/lib/themeColor'
import { expect, test } from './offlineMedia'

/**
 * Findability and no-JavaScript guards for the 2026-09-06 beta-website audit (kept privately).
 *
 * ⚠️ EVERY ONE OF THESE IS INVISIBLE IN A BROWSER. A missing canonical, an og:image that
 * stopped resolving, a JSON-LD block that no longer parses, a page that renders only
 * after hydration — none of them changes what a developer sees, and all of them change
 * what a search engine, a link unfurler or a reader on a failed script load gets. The
 * audit found four 1/10 findings in exactly this area on exactly these pages.
 */

const PAGES = [
  { path: '/', name: 'home', ld: 'Organization' },
  { path: '/products', name: 'products', ld: 'ItemList' },
  { path: '/contact', name: 'contact', ld: 'ContactPage' },
] as const

/** The head, as a crawler that does not run scripts sees it. */
const headOf = (html: string) => html.slice(0, html.indexOf('</head>') + 1)

/*
 * Polish F18 (2026-10-04): at 71 characters Google cut the products title to "…RUN APPA…". It
 * shows about 60 (Google's own guidance names no limit and truncates "to fit the device width",
 * read 2026-10-04), so the brand the layout adds at the end must fit inside them.
 */
test('the products title fits a search result: 60 characters or fewer, brand included (F18)', async ({
  request,
}) => {
  const head = headOf(await (await request.get('/products')).text())
  const title = (head.match(/<title>([^<]*)<\/title>/)?.[1] ?? '').replace(/&amp;/g, '&')
  expect(title, 'the brand fell off the end').toMatch(/\| RUN APPAREL$/)
  expect([...title].length, title).toBeLessThanOrEqual(60)
})

test.describe('FA-N-04 — every page names itself', () => {
  /**
   * MEASURED 2026-09-06: `/` carries 62 characters of title and 264 of description,
   * `/contact` 25 and 143, and both canonicals are self-referential and path-correct.
   *
   * ⚠️ THE CANONICAL IS THE ONE THAT HAS ALREADY GONE WRONG HERE, AT 1/10 (FA-N-01):
   * every canonical named a host that 404'd. A canonical is inert until it is wrong, and
   * then it tells every search engine to index a page that does not exist. This asserts
   * the shape — absolute, https, and ending in this page's own path — not the hostname,
   * which is environment-dependent.
   */
  for (const page of PAGES) {
    test(`${page.name} has a title, a description and a self-referential canonical`, async ({
      request,
    }) => {
      const response = await request.get(page.path)
      expect(response.status()).toBe(200)
      const head = headOf(await response.text())

      const title = head.match(/<title>([^<]*)<\/title>/)?.[1] ?? ''
      expect(title.length, `${page.path} has no <title> in the head`).toBeGreaterThan(10)
      expect(title.length, `${page.path} title is too long to survive a SERP`).toBeLessThan(120)

      const description =
        head.match(/<meta name="description" content="([^"]*)"/)?.[1] ??
        head.match(/<meta content="([^"]*)" name="description"/)?.[1] ??
        ''
      expect(description.length, `${page.path} has no meta description`).toBeGreaterThan(50)

      // L-06 / FI-01: what a search result shows. Entities are decoded first so an `&amp;`
      // is measured as the one character a reader sees.
      const shown = description
        .replace(/&#x27;|&#39;/g, "'")
        .replace(/&quot;/g, '"')
        // LAST, so each entity is decoded once (GitHub code scan, js/double-escaping).
        .replace(/&amp;/g, '&')
      expect(
        shown.length,
        `${page.path} description is cut off in search results`,
      ).toBeLessThanOrEqual(160)

      const canonical =
        head.match(/<link rel="canonical" href="([^"]*)"/)?.[1] ??
        head.match(/<link href="([^"]*)" rel="canonical"/)?.[1] ??
        ''
      expect(canonical, `${page.path} has no canonical`).toMatch(/^https:\/\//)
      // FI-02: exactly ONE, counted as a crawler parses the page (comments removed). Two
      // canonicals that disagree tell a search engine nothing; Google then picks its own.
      expect(
        canonicalHrefs(await response.text()),
        `${page.path} carries more than one canonical tag`,
      ).toEqual([canonical])
      const suffix = page.path === '/' ? '' : page.path
      expect(
        new URL(canonical).pathname.replace(/\/$/, ''),
        `${page.path} canonical points somewhere else`,
      ).toBe(suffix)
    })
  }

  // The family-filtered views had their own titles and descriptions until polish S3 (2026-10-05):
  // their addresses forward to the families' own pages now (e2e/oneListPerFamily.spec.ts), so a
  // search engine consolidates each onto the page that lists the family.
  test('a family-filter address is no page of its own: it forwards, permanently', async ({
    request,
  }) => {
    const response = await request.get('/products?family=teamwear-uniforms', { maxRedirects: 0 })
    expect(response.status()).toBe(308)
    expect(new URL(response.headers().location ?? '', 'http://localhost').pathname).toBe(
      '/custom-teamwear-manufacturer',
    )
  })
})

test.describe('FA-N-06 — nine real crawlers get a card, in the head', () => {
  /**
   * MEASURED 2026-09-06 by changing nothing but the `User-Agent`: `og:title` appears
   * before `</head>` for every one of these agents. "In the head" is the whole assertion
   * — FA-N-05 records that `/products` streams its metadata into the BODY for an ordinary
   * browser, which unfurlers that stop at `</head>` never see.
   *
   * ⚠️ THIS IS THE `Sec-Fetch-Mode` CLASS OF BUG, WHICH THIS DOMAIN HAS ALREADY HAD
   * TWICE. A request header nobody thinks about decides which branch renders, so the
   * page a developer loads and the page a crawler gets are different documents — and the
   * only way to find out is to send the header. `curl` reported one of those fixed while
   * it was still broken.
   */
  const CRAWLERS = [
    'facebookexternalhit/1.1',
    'WhatsApp/2.23.20.0',
    'Slackbot-LinkExpanding 1.0',
    'Twitterbot/1.0',
    'LinkedInBot/1.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15 facebookexternalhit/1.1 Facebot Twitterbot/1.0',
    'Discordbot/2.0',
    'TelegramBot (like TwitterBot)',
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  ]

  for (const path of ['/', '/products'] as const) {
    test(`${path} unfurls for all nine`, async ({ playwright }) => {
      const missing: string[] = []
      for (const agent of CRAWLERS) {
        const context = await playwright.request.newContext({
          baseURL: test.info().project.use.baseURL,
          extraHTTPHeaders: {
            'user-agent': agent,
            // The header that decides the branch on this domain. A crawler fetching a
            // link sends `navigate`, and that is the case that has broken before.
            'sec-fetch-mode': 'navigate',
          },
        })
        const head = headOf(await (await context.get(path)).text())
        for (const property of ['og:title', 'og:description', 'og:image']) {
          if (!head.includes(`property="${property}"`) && !head.includes(`"${property}"`)) {
            missing.push(`${agent.slice(0, 28)} → ${property}`)
          }
        }
        await context.dispose()
      }
      expect(missing, `${path} did not unfurl for every crawler`).toEqual([])
    })
  }
})

test.describe('FA-N-07 — the social card resolves and is the right size', () => {
  /**
   * MEASURED 2026-09-06: `og-default.png` → 200, `image/png`, 64,448 bytes, **1200 × 630**,
   * matching the declared `og:image:width`/`og:image:height`, with `og:image:alt` present.
   *
   * ⚠️ THE DECLARED SIZE AND THE REAL SIZE ARE ASSERTED AGAINST EACH OTHER, because
   * either one can move alone. A card whose declared dimensions do not match the file is
   * cropped or letterboxed by every platform, and the person who replaces the artwork is
   * not the person who wrote the meta tags.
   *
   * Since polish X14 (2026-10-05) every page type shares its own JPEG under `/share/`, so this
   * asks every public page, and the declared type is held to the file's too.
   */
  // A `:slug` source (a Journal post, a case study) is many pages, each sharing its own CMS
  // picture; `journal.spec.ts` asks a real post for its card. Here, every fixed page.
  const filmWatchByPath = new Map(
    FILM_WATCH_PAGES.flatMap((watch) => [
      [watch.path, watch],
      [`/ru${watch.path}`, watch],
    ]),
  )
  for (const path of PUBLIC_PAGE_SOURCES.filter((source) => !source.includes(':'))) {
    const filmWatch = filmWatchByPath.get(path)
    if (filmWatch) {
      /*
       * A 360° ball film watch page shares its ball's dedicated 1080 × 1080 studio still on
       * `media.wear-run.com` (`filmWatchMetadata`) rather than falling back to `/share/home.jpg`.
       * `offlineMedia.ts` keeps this suite off the live media host, so we assert the exact still
       * URL, dimensions, alt text, and Twitter card match here without fetching R2.
       */
      test(`${path}: its card is the ball's 1080 x 1080 studio still as declared`, async ({
        page,
      }) => {
        await page.goto(path)
        const declared = await page.evaluate(() => {
          const meta = (key: string) =>
            document
              .querySelector(`meta[property="${key}"], meta[name="${key}"]`)
              ?.getAttribute('content') ?? ''
          return {
            url: meta('og:image'),
            width: meta('og:image:width'),
            height: meta('og:image:height'),
            alt: meta('og:image:alt'),
            twitter: meta('twitter:image'),
            twitterAlt: meta('twitter:image:alt'),
          }
        })
        expect(declared.url, 'watch page does not share its studio still').toBe(
          filmWatch.film.still,
        )
        expect(declared.alt, 'the card has no alt text').toBeTruthy()
        expect(declared.twitter, 'X is shown another picture').toBe(declared.url)
        expect(declared.twitterAlt, 'X is told another alt text').toBe(declared.alt)
        expect(Number(declared.width), 'og:image:width disagrees with the studio still').toBe(
          PRODUCT_FILM_SIZE,
        )
        expect(Number(declared.height), 'og:image:height disagrees with the studio still').toBe(
          PRODUCT_FILM_SIZE,
        )
      })
      continue
    }
    test(`${path}: its card is there, a JPEG, and 1200 x 630 as declared`, async ({
      page,
      request,
    }) => {
      await page.goto(path)
      const declared = await page.evaluate(() => {
        const meta = (key: string) =>
          document
            .querySelector(`meta[property="${key}"], meta[name="${key}"]`)
            ?.getAttribute('content') ?? ''
        return {
          url: meta('og:image'),
          width: meta('og:image:width'),
          height: meta('og:image:height'),
          type: meta('og:image:type'),
          alt: meta('og:image:alt'),
          twitter: meta('twitter:image'),
          twitterAlt: meta('twitter:image:alt'),
        }
      })
      // `?v=<n>` only where a link previewer kept a bad copy (ShareCard.version: /community,
      // 2026-10-07, LinkedIn stored it at 160 px); the file fetched below is the same.
      const isRu = path === '/ru' || path.startsWith('/ru/')
      expect(declared.url, 'no og:image at all').toMatch(
        isRu
          ? /^https?:\/\/[^/]+\/share\/ru\/[a-z0-9-]+\.jpg(\?v=\d+)?$/
          : /^https?:\/\/[^/]+\/share\/[a-z0-9-]+\.jpg(\?v=\d+)?$/,
      )
      expect(declared.alt, 'the card has no alt text').toBeTruthy()
      expect(declared.twitter, 'X is shown another picture').toBe(declared.url)
      expect(declared.twitterAlt, 'X is told another alt text').toBe(declared.alt)

      /*
       * ⚠️ THE PATH IS FETCHED FROM THIS SERVER, NOT THE DECLARED ABSOLUTE URL. The tag
       * correctly names the production origin, which this fixture is not; fetching it would
       * make the gate depend on the live site being up, and CI has already learned that a
       * `wear-run.help` fetch from a runner can 403 for reasons that are not a defect.
       */
      const response = await request.get(new URL(declared.url).pathname)
      expect(response.status(), `${declared.url} does not resolve on this origin`).toBe(200)
      expect(response.headers()['content-type']).toContain('image/jpeg')
      expect(declared.type, 'og:image:type disagrees with the file').toBe('image/jpeg')

      // JPEG frame header (SOF0-SOF15, less DHT, JPG and DAC): height then width, big-endian.
      const bytes = await response.body()
      let size: { width: number; height: number } | null = null
      for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff; ) {
        const marker = bytes[at + 1] ?? 0
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          size = { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) }
          break
        }
        at += 2 + bytes.readUInt16BE(at + 2)
      }
      expect(size, 'the social card is no longer 1200 x 630').toEqual({ width: 1200, height: 630 })
      expect(Number(declared.width), 'og:image:width disagrees with the file').toBe(size?.width)
      expect(Number(declared.height), 'og:image:height disagrees with the file').toBe(size?.height)
    })
  }
})

test.describe('FA-N-08 — the structured data parses and says what it should', () => {
  /**
   * MEASURED 2026-09-06: every block parses; `/` carries `Organization`, `/contact` adds
   * a `ContactPage` whose `mainEntity` `@id`-references it, `/products` adds an
   * `ItemList`.
   *
   * ⚠️ JSON-LD FAILS SILENTLY AND COMPLETELY. One unescaped quote in a CMS-authored
   * field — an address, a company name with an apostrophe — makes the whole block
   * unparseable, and the page looks perfect. `structuredData.test.ts` covers the builder;
   * this covers what the server actually emitted, which is where the escaping happens.
   */
  for (const page of PAGES) {
    test(`${page.name} emits parseable ${page.ld}`, async ({ request }) => {
      const html = await (await request.get(page.path)).text()
      const blocks = [
        ...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
      ].map((match) => match[1] ?? '')
      expect(blocks.length, `${page.path} emits no JSON-LD at all`).toBeGreaterThan(0)

      const types: string[] = []
      for (const [index, block] of blocks.entries()) {
        let parsed: unknown
        expect(
          () => {
            parsed = JSON.parse(block)
          },
          `${page.path} JSON-LD block ${index} does not parse: ${block.slice(0, 80)}`,
        ).not.toThrow()
        const collect = (node: unknown) => {
          if (Array.isArray(node)) return node.forEach(collect)
          if (node && typeof node === 'object') {
            // One type, or several: the company node is ['Organization', 'LocalBusiness'] since
            // 2026-11-16 (schema.org and Google's LocalBusiness guide both allow an array), and a
            // reader that took only a string stopped seeing Organization on `/`.
            const type = (node as Record<string, unknown>)['@type']
            for (const name of Array.isArray(type) ? type : [type]) {
              if (typeof name === 'string') types.push(name)
            }
            if (Array.isArray((node as Record<string, unknown>)['@graph'])) {
              collect((node as Record<string, unknown>)['@graph'])
            }
          }
        }
        collect(parsed)
      }
      expect(types, `${page.path} no longer declares ${page.ld}`).toContain(page.ld)
    })
  }

  test('home names the website for search results (FI-10)', async ({ request }) => {
    const html = await (await request.get('/')).text()
    const nodes = [
      ...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
    ].map((match) => JSON.parse(match[1] ?? 'null') as Record<string, unknown>)
    const site = nodes.find((node) => node?.['@type'] === 'WebSite')
    expect(site, '/ has no WebSite node').toBeDefined()
    expect(String(site?.url)).toMatch(/^https:\/\/.+\/$/)
    expect(String(site?.name).length).toBeGreaterThan(0)
    expect((site?.publisher as Record<string, unknown>)?.['@id']).toMatch(/\/#organization$/)
  })
})

test.describe('FA-N-11 — the heading outline is real', () => {
  /**
   * MEASURED 2026-09-06 in the SERVER-RENDERED HTML: exactly one `<h1>` per page with
   * sensible `h2`/`h3` beneath — `/` = h1 + 4×h2 + 6×h3, `/products` = h1 + 11×h2,
   * `/contact` = h1 + 2×h2 + h3.
   *
   * The counts are not asserted — they move whenever the catalogue does. The two
   * properties that must not move are: one h1, and no level skipped. A jump from h1 to
   * h3 is how a screen-reader user loses the structure of a page that looks fine.
   */
  for (const page of PAGES) {
    test(`${page.name} has one h1 and skips no level`, async ({ request }) => {
      const html = await (await request.get(page.path)).text()
      const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((match) => Number(match[1]))
      expect(levels.filter((level) => level === 1).length, `${page.path} h1 count`).toBe(1)
      expect(levels[0], `${page.path} starts below h1`).toBe(1)
      let previous = 1
      const skips: string[] = []
      for (const level of levels) {
        if (level > previous + 1) skips.push(`h${previous} → h${level}`)
        previous = level
      }
      expect(skips, `${page.path} skips a heading level`).toEqual([])
    })
  }
})

test.describe('FA-P-02 / FA-W-04 — the pages work with scripting off', () => {
  test.use({ javaScriptEnabled: false })

  /**
   * MEASURED 2026-09-06: all three real pages render fully with JavaScript disabled, and
   * navigation works. This is the CONTROL that made FA-P-01 a finding rather than a
   * property of the framework — the branded 404 rendered nothing at all without scripts,
   * at 1/10, while these three were fine.
   *
   * ⚠️ THIS IS ONE `'use client'` AWAY FROM UNTRUE, and nothing about that diff looks
   * dangerous. navbar.spec.ts already covers the two nav links at two widths; what is
   * added here is that the page CONTENT survives — the gallery, the structured data, and
   * the footer's routes out — because a page that renders its chrome and none of its
   * substance still passes a link check.
   */
  for (const page of PAGES) {
    test(`${page.name} renders its content and its structured data`, async ({ page: browser }) => {
      const response = await browser.goto(page.path)
      expect(response?.status()).toBe(200)

      await expect(browser.locator('h1')).toHaveCount(1)
      const text = (await browser.locator('main').innerText()).trim()
      expect(text.length, `${page.path} rendered almost nothing without scripts`).toBeGreaterThan(
        200,
      )
      await expect(browser.locator('.site-footer')).toBeVisible()
      // The structured data is markup, not script execution — it must be there too.
      expect(
        await browser.locator('script[type="application/ld+json"]').count(),
        `${page.path} lost its JSON-LD without scripts`,
      ).toBeGreaterThan(0)
    })
  }

  test('the footer tab and the gallery are reachable without scripts', async ({ page }) => {
    // The one call to action in the footer is a real link with a real href; the home page's №05
    // asks in a real link too.
    await page.goto('/products')
    const tab = page.locator('.site-footer__tab')
    await expect(tab).toHaveAttribute('href', /\/contact#inquiry$|^mailto:/)
    await page.goto('/')
    await expect(page.locator('.works-ask .btn--primary')).toHaveAttribute(
      'href',
      '/contact#inquiry',
    )

    // and a link out of the home page navigates for real: the hero's way to the 3D garments, named
    // "See products in 3D" since 2026-10-17 (D45; "Browse in 3D" from polish X20, "See the 3D
    // references" before that)
    await page.locator('.site-hero a.btn', { hasText: /^See products in 3D$/ }).click()
    await expect(page).toHaveURL(/\/products$/)
    await expect(page.locator('h1')).toHaveCount(1)
  })
})

/**
 * FA-N-16, FA-N-17, FA-N-18 — what a machine reader gets.
 *
 * The unit suites already pin the CONTENT of `/robots.txt`, `/llms.txt` and the
 * `htmlLimitedBots` pattern. What they cannot say is that any of it is SERVED: a route
 * handler under a route group would answer the same URL wrapped in the site's HTML
 * document, and `robots.ts` in the wrong directory serves nothing at all with no error.
 * This is the half that only a request can answer.
 */
test.describe('FA-N-16 / FA-N-17 — the machine-readable files are served as text', () => {
  for (const [path, expectedType] of [
    ['/robots.txt', 'text/plain'],
    ['/llms.txt', 'text/markdown'],
  ] as const) {
    test(`${path} is ${expectedType}, not a web page`, async ({ request }) => {
      const res = await request.get(path)
      expect(res.status(), `${path} did not answer`).toBe(200)
      expect(res.headers()['content-type']).toContain(expectedType)

      const body = await res.text()
      /*
       * ⚠️ THE ASSERTION THAT MATTERS. apps/viewer/public/robots.txt carries the account:
       * with no file present, the SPA fallback answered /robots.txt with index.html as
       * `text/plain` — 46 lines of markup that a crawler parses line by line as
       * directives. A 200 and a content-type prove nothing on their own.
       */
      expect(body, `${path} is serving HTML`).not.toMatch(/<\/(html|body|div)>/i)
      expect(body.length).toBeGreaterThan(80)
    })
  }

  test('robots.txt names the AI crawlers AND still refuses them the admin', async ({ request }) => {
    const body = await (await request.get('/robots.txt')).text()
    /*
     * ⚠️ CASE-INSENSITIVE, BECAUSE A CRAWLER IS. Field names in robots.txt are
     * case-insensitive per RFC 9309, and the spelling here has already changed once:
     * Next's `robots.ts` convention emitted `User-Agent:` and the hand-built file that
     * replaced it writes `User-agent:`, which is the spelling the RFC and Google's own
     * documentation use. A literal match failed against a file no crawler would read any
     * differently.
     */
    expect(body).toMatch(/^user-agent:\s*GPTBot$/im)
    expect(body).toMatch(/^user-agent:\s*ClaudeBot$/im)
    // The two sides of the owner's decision, on the served file.
    expect(body, 'the training-only crawlers are no longer refused').toMatch(/^disallow:\s*\/$/im)
    expect(body, 'OAI-SearchBot must stay welcome — it is what cites you in ChatGPT').toMatch(
      /^user-agent:\s*OAI-SearchBot$/im,
    )

    /*
     * A named group REPLACES the wildcard group for that agent, so every group must carry
     * the refusals. This is what catches the welcoming, wide-open version of this file.
     *
     * ⚠️ SPLIT ON THE BLANK LINE, NOT ON `User-Agent:`. Per RFC 9309 a run of consecutive
     * user-agent lines forms ONE group covering all of them, which is exactly the shape
     * Next emits for a `userAgent` array. The first version of this test split per line,
     * decided `User-Agent: GPTBot` was a group with no rules in it, and failed against a
     * file that is correct — a parser bug reported as a policy bug.
     */
    const groups = body.split(/\n\s*\n/).filter((block) => /^user-agent:/im.test(block))
    expect(groups.length, 'expected a wildcard group and a named AI group').toBeGreaterThan(1)
    /*
     * The garment pages fetch their data from /api/public/viewer/, and a renderer obeys
     * robots.txt for that fetch. Without this line on the SERVED file Google drew every
     * garment page in its did-not-load state, which carries `noindex` (measured 2026-09-30;
     * the account is in lib/robotsTxt.ts).
     */
    expect(groups[0], 'a crawler can no longer read the garment data').toMatch(
      /^allow:\s*\/api\/public\/viewer\/$/im,
    )
    for (const group of groups) {
      /*
       * ⚠️ THE REFUSED GROUP IS THE EXCEPTION, AND IT IS EXEMPT FOR A REASON RATHER THAN
       * BY OMISSION. The training-only crawlers get `Disallow: /`, which already covers
       * the admin and the API — and it must NOT carry an `Allow:` line, because most
       * crawlers resolve a conflict by longest match and `Allow: /` ties with
       * `Disallow: /`, quietly re-opening the crawl in a file that still reads as a
       * refusal. Asserted here rather than skipped.
       */
      if (/^disallow:\s*\/$/im.test(group)) {
        expect(group, `a refused group that also allows:\n${group}`).not.toMatch(/^allow:/im)
        continue
      }
      expect(group, `a group with no admin Disallow:\n${group}`).toMatch(/^disallow:\s*\/admin$/im)
      expect(group).toMatch(/^disallow:\s*\/api\/$/im)
      /*
       * ⚠️ THE REUSE POLICY IS PER GROUP TOO, AND ITS ABSENCE IS SILENT. A named group
       * replaces the wildcard one, so a `Content-Signal` written only in `*` never
       * reaches the AI crawlers it is addressed to — the file still parses, still allows
       * what it should, and simply stops carrying the owner's objection to training
       * (decision 2026-09-07).
       */
      expect(group, `a group with no Content-Signal:\n${group}`).toMatch(
        /^content-signal:\s*search=yes,\s*ai-input=yes,\s*ai-train=no$/im,
      )
    }
  })

  test('llms.txt names the garment pages and states the real capacity', async ({ request }) => {
    const body = await (await request.get('/llms.txt')).text()
    expect(body).toContain('100,000')
    // Each family by its one list since polish S1, never the filter address that now forwards.
    expect(body).toContain('/custom-outerwear-manufacturer')
    expect(body).not.toContain('?family=')
    // One host since the domain move (2026-09-28): the garment pages are this site's own.
    expect(body).toContain('/products/<product-code>/<colorway>')
    expect(body).not.toContain('viewer.wear-run.help')
  })
})

/**
 * IM-04 — card sizes, and only where Cloudflare resizes.
 *
 * (Rewritten again the same day: CI's first run showed its seeded posters ARE on
 * media.wear-run.com, so the test below judges each picture by its own address.)
 *
 * Until 2026-09-29 the decision was "one poster size for every screen": the pipeline emits one
 * 1200x1500 WebP per colourway, and a second size cost a pipeline change or paid resizing. The
 * owner reversed it on 2026-09-29, once the cards' 365–791 KB studio renders (PR #80) took
 * /products to 0.67 on a phone: pictures on media.wear-run.com now carry a `srcset` of
 * Cloudflare-resized card sizes (`lib/cardImage.ts`, on the free plan's 5,000 a month).
 *
 * ⚠️ THIS FIXTURE CANNOT SHOW THE PRODUCTION SHAPE, SO IT PINS THE OTHER HALF. Its pictures are
 * same-origin by design (`e2e/serve.mjs`), outside the resizing zone, so here every card must
 * keep its one file and no `srcset`: a card that resized a picture from ANY host would ask
 * Cloudflare to fetch someone else's image. The production URL shape is proven in
 * `src/components/site/CardGallery.test.ts`, with its own negative control.
 */
test.describe('IM-04 — card sizes only where Cloudflare resizes, and the size a card reserves', () => {
  test('every card picture is resized, or outside the zone and plain', async ({ request }) => {
    const html = await (await request.get('/products')).text()
    // The class is matched as a WORD inside the attribute, here and below. An exact
    // `class="product-card__img"` would stop matching the day a second class is added,
    // and both tests would then take the skip below and read "no garment has a
    // poster" instead of failing.
    const images = [
      ...html.matchAll(/<img[^>]*\bclass="[^"]*\bproduct-card__img\b[^"]*"[^>]*>/g),
    ].map((m) => m[0])
    test.skip(images.length === 0, 'no garment with a poster in this database')
    for (const img of images) {
      const src = img.match(/\ssrc="([^"]+)"/)?.[1] ?? ''
      // ⚠️ CI's seeded posters ARE on media.wear-run.com (the production shape, via
      // `onSiteMedia`), a local database may hold only relative ones — so each picture is
      // judged by its own address, never by what the fixture is assumed to be.
      expect(src, `a media.wear-run.com picture escaped resizing:\n${img}`).not.toMatch(
        /^https:\/\/media\.wear-run\.com\//,
      )
      /*
       * ⚠️ CASE-INSENSITIVE, MEASURED. React's SSR string renderer serialises `srcSet`
       * camelCase (`srcSet="…" fetchPriority="high"`) while `loading="eager"` on the same tag
       * is lowercased; a case-sensitive `/\bsrcset=/` would never match the real attribute.
       */
      if (src.startsWith('/cdn-cgi/image/')) {
        expect(img, `a resized card picture offers no sizes:\n${img}`).toMatch(/\bsrcset=/i)
        expect(img, `a resized card picture has no sizes hint:\n${img}`).toMatch(/\bsizes=/i)
      } else {
        expect(img, `a picture outside the resizing zone carries srcset:\n${img}`).not.toMatch(
          /\bsrcset=/i,
        )
        expect(img, `a picture outside the resizing zone carries sizes:\n${img}`).not.toMatch(
          /\bsizes=/i,
        )
      }
    }
  })

  /**
   * Asserts the DECLARED contract (the `width`/`height` markup attributes,
   * `ProductPoster.tsx`'s own `1200`/`1500`), not the real file's bytes — deliberately.
   *
   * ⚠️ THIS FIXTURE'S POSTERS 404 BY DESIGN, SO A LIVE BYTE-PARSE HAS NOTHING TO READ
   * HERE. `apps/cms/e2e/serve.mjs` documents at length why: `PUBLIC_MEDIA_BASE_URL` is
   * same-origin (`http://localhost:<port>`) on purpose, to match production's URL SHAPE
   * (off Payload's authenticated API route) without triggering the CSP/CORP failures a
   * cross-origin or `media.wear-run.help` URL would hit locally — and "the seeded files
   * are not served from this origin either, so each poster 404s and the DESIGNED
   * placeholder renders" is the file's own words. `composition.spec.ts`'s "IM-05 / PF-20"
   * test hits the identical wall. So the REAL bytes are never fetchable from this suite,
   * in CI or locally, by construction — not a flake to route around.
   *
   * The declared attribute is still worth pinning: it is what a browser reserves layout
   * space for before the file arrives, and it is a plain string in the SAME markup this
   * test already parses for `srcset`, so a regression here (someone changing the
   * component's `width={800}` without touching the pipeline, or the reverse) is exactly
   * as visible as the `srcset` regression above. Proving the FILE ON DISK still matches
   * is `scripts/poster-sizes.mjs`'s job (its poster content check), against live production — see the PR
   * report for today's live confirmation.
   */
  test('the gallery reserves a 4:5 box for every card picture: 1200 x 1500', async ({
    request,
  }) => {
    const html = await (await request.get('/products')).text()
    const images = [
      ...html.matchAll(/<img[^>]*\bclass="[^"]*\bproduct-card__img\b[^"]*"[^>]*>/g),
    ].map((m) => m[0])
    test.skip(images.length === 0, 'no garment with a poster in this database')
    for (const img of images) {
      expect(img, `a gallery poster no longer declares width=1200:\n${img}`).toMatch(
        /\swidth="1200"/,
      )
      expect(img, `a gallery poster no longer declares height=1500:\n${img}`).toMatch(
        /\sheight="1500"/,
      )
    }
  })
})

test.describe('FA-N-18 — an AI crawler gets a finished head', () => {
  /*
   * ⚠️ THIS PASSES WITH AND WITHOUT THE FIX TODAY, AND IS KEPT ANYWAY. Measured
   * 2026-09-07: metadata currently resolves before the shell flushes, so every user agent
   * receives a complete head regardless of `htmlLimitedBots`. The guard that can fail is
   * `src/htmlLimitedBots.test.ts`, which asserts the contract through Next's own decision
   * function and against the built config. This one asserts the OUTCOME a crawler cares
   * about, so that if the mechanism is ever replaced the requirement still has a witness.
   */
  const CRAWLERS = {
    GPTBot:
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot',
    ClaudeBot: 'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
    PerplexityBot:
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
  }

  for (const [name, ua] of Object.entries(CRAWLERS)) {
    test(`${name} receives a title and a canonical inside </head>`, async ({ playwright }) => {
      const context = await playwright.request.newContext({
        baseURL: test.info().project.use.baseURL,
        extraHTTPHeaders: { 'user-agent': ua },
      })
      try {
        for (const page of PAGES) {
          const html = await (await context.get(page.path)).text()
          const head = headOf(html)
          expect(head, `${name} got no <title> in the head of ${page.path}`).toMatch(/<title[^>]*>/)
          expect(head, `${name} got no canonical in the head of ${page.path}`).toContain(
            'rel="canonical"',
          )
        }
      } finally {
        await context.dispose()
      }
    })
  }
})

test.describe('CO-05 — the phone browser bar follows the page', () => {
  /**
   * The viewer has declared `theme-color` since 2026-08-18; this site declared nothing, so
   * Safari guessed a bar colour (audit CO-05). Asserted on every page's SERVED HTML, the 404
   * included, because `viewport` is exported per page and a page that forgets it still
   * renders perfectly. The colours themselves are pinned to the tokens by
   * `src/lib/themeColor.test.ts`. Since VA-50 a phone gets the bar's colour from two tags of
   * its own, which must come FIRST: the first tag whose media matches wins.
   *
   * ⚠️ THE WHOLE DOCUMENT, NOT `headOf()`. On 2026-09-11 this site's streamed metadata was
   * measured landing in the body on 1 fetch in 6; that is its own finding, and a test about
   * whether the tag is DECLARED must not flake on it.
   */
  for (const path of ['/', '/products', '/contact', '/definitely-not-a-page']) {
    test(`${path} declares the phone's and the page's theme-color, phone first`, async ({
      request,
    }) => {
      const html = await (await request.get(path)).text()
      const tags = [...html.matchAll(/<meta[^>]*name="theme-color"[^>]*>/g)].map((m) => m[0])
      // The served HTML escapes the media query's `<` as `&lt;`; a browser reads it back.
      const media = tags.map(
        (tag) => tag.match(/media="([^"]*)"/)?.[1]?.replaceAll('&lt;', '<') ?? '(none)',
      )
      expect(media, `${path} theme-color tags: ${tags.join(' ')}`).toEqual(
        THEME_COLOR.map((t) => t.media),
      )
      for (const tag of tags) expect(tag).toMatch(/content="#[0-9a-f]{6}"/i)
    })
  }
})

/**
 * IM-01 — every picture on the gallery has alt text, and a garment poster says WHICH
 * garment. Live on 2026-09-25 all 16 read "<PRODUCT NAME> in <Colour>" (e.g. "X-MILO PRO
 * SKIN-SUIT in Wine"). The colour half is not pinned: the seeded fixture uses the documented
 * fallback "<name> — 3D product reference" (src/lib/projectPublic.ts). What is pinned is
 * what a screen-reader user needs from a card: the picture names the product the card is
 * about, and no <img> is missing the attribute (an empty alt is a deliberate "decorative";
 * a missing one reads the file name aloud).
 */
test.describe('IM-01 — gallery pictures have alt text that names the garment', () => {
  test("every <img> carries alt, and every poster names its own card's product", async ({
    page,
  }) => {
    await page.goto('/products')
    const cards = await page.locator('.product-card').evaluateAll((nodes) =>
      nodes.map((card) => ({
        name: card.querySelector('.product-card__name')?.textContent?.trim() ?? '',
        alt: card.querySelector('img.product-card__img')?.getAttribute('alt') ?? null,
        hasPoster: card.querySelector('img.product-card__img') !== null,
      })),
    )
    // The control that there is something to judge: an empty gallery passes everything.
    expect(
      cards.filter((card) => card.hasPoster).length,
      'no card on the gallery shows a poster, so this checks nothing',
    ).toBeGreaterThan(0)

    const missing = await page
      .locator('img')
      .evaluateAll((images) =>
        images.filter((img) => !img.hasAttribute('alt')).map((img) => img.getAttribute('src')),
      )
    expect(missing, 'pictures with no alt attribute at all').toEqual([])

    const unnamed = cards
      .filter((card) => card.hasPoster)
      .filter(
        (card) =>
          !card.alt || !card.name || !card.alt.toLowerCase().includes(card.name.toLowerCase()),
      )
      .map((card) => `"${card.name}" shows a poster with alt "${card.alt}"`)
    expect(unnamed, 'posters whose alt text does not name the garment on their card').toEqual([])
  })
})
