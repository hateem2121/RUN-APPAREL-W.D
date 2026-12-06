# Football kit page and streetwear block — plan

Date: 2026-12-06. Owner: Hateem. Status: BUILT on 2026-12-06 (decision D55 in
`docs/DECISIONS-BETA-WEBSITE.md` records what changed at the build). Risk group 2: Hateem reviews
the result before it is merged.

**Goal behind it:** get RUN APPAREL named in Google and AI answers for football kit and streetwear,
the two product families with no page of their own, without making pages Google would count as
doorways.

**Outcome in one line:** one new buyer page, `/custom-football-kit-manufacturer` (with its Russian
twin), and no streetwear page: a streetwear block on the existing casual-wear page instead.

## 1. What was checked (2026-12-06)

| Source | What it showed |
|---|---|
| Live `https://wear-run.com/products` and `GET /api/public/viewer/<product>/<colour>` for each card | 48 live garments: Sportswear 11, Teamwear & Uniforms 19, Casual Wear 7, Outerwear 7, Sports Accessories 4 |
| Live `https://wear-run.com/llms.txt` | Lists the five families and six buyer pages; no football kit or streetwear line |
| Search Console, `sc-domain:wear-run.com`, 7 Sep to 5 Dec 2026 | "street": 1 query, 1 impression ("private label streetwear manufacturer pakistan", casual-wear page, position 38). "football": 1 impression (teamwear page, position 86). "kit": none. "soccer": 26 queries, all to the soccer-ball guide. The site barely ranks for either topic yet, so this is no measure of demand |
| `docs/superpowers/specs/2026-11-15-russian-section-design.md` | Yandex Wordstat, 10 Sep to 9 Oct 2026: "custom football kit" 2,521 searches a month in Russian, the largest term measured |
| Google, "Spam policies for Google web search" (developers.google.com, last updated 2026-11-23, read 2026-12-06) | Doorway abuse includes "pages targeted at specific regions or cities that funnel users to one page" and "substantially similar pages". So: no separate UK page and no EU page; one football page whose UK and EU value is real content |
| `docs/`, `.agents/`, past sessions | No earlier decision about a streetwear or football kit page. The only mentions are this week's planning sessions |
| Google Search volumes | Not checked (no free source used) |

### The garments behind each idea

**Football (soccer), all in Teamwear & Uniforms, five tops in 3D:**

| Code | Name | Type | Fabric, weight | Print on the reference |
|---|---|---|---|---|
| R-CVN | Chevron V-Neck Soccer Jersey | V-neck soccer jersey | 100% polyester, 140–180 GSM | DTF |
| R-CSS | Classic Soccer Shirt | Polo-collar soccer jersey | 50/50 polyester and cotton, 160–220 GSM | Digital sublimation |
| R-VPJ | Velocity Performance Jersey | Soccer jersey | 90% polyester, 10% spandex, 150–180 GSM | Sublimation, sponsor logo zones |
| R-SRS | Short Raglan Sleeve | Raglan soccer tee | 100% recycled polyester, 140–180 GSM | none stated |
| R-FFT | Flex Fitted Training Vest | Training bib | 100% polyester, 80–100 GSM | Screen printing |

Plus the four soccer balls (Kaizen, MaxFly, KURA, ORBX) in Sports Accessories, which already have
their own page. No shorts, socks or goalkeeper kit has a 3D reference yet.

**Streetwear, all in Casual Wear, three pieces:** R-CSO Core Slogan Oversize (cropped long-sleeve
tee, "modern streetwear fit"), R-XMC X-Milo Core Oversize (oversized tee, "contemporary street
fit", enzyme wash), R-CCH Capsule Core Hoodie (women's crop hoodie; its description names
streetwear). Three references are too few for a page of their own; Hateem chose a block on the
casual-wear page.

## 2. Hateem's answers (2026-12-06, asked in this session)

1. RUN also makes **football shorts, football socks and goalkeeper kit** for clubs.
2. A football kit has a **lower minimum: 20 kits**, where **one kit is a shirt and shorts**.
   **Socks: from 20 pairs**, ordered with the kits. Everything else stays at 50 pieces per style.
3. The page leads with **"football kit"** and says "soccer" in the text.
4. English search title: **"Custom Football Kit Manufacturer for Clubs"**.
5. The teamwear page's "Soccer" line **links to the new page**, and the soccer jersey question
   **moves** there, so nothing is said on two pages.
6. On the teamwear page, "football" that means American football **says "American football"**.
7. **No streetwear page.** A streetwear block on the casual-wear page, naming: heavyweight hoodies,
   sweatpants and joggers, graphic and oversized tees, and special prints and washes (puff print,
   acid or enzyme wash, distressing).

## 3. Page A: the football kit page

### Address and titles

| | English | Russian |
|---|---|---|
| Address | `/custom-football-kit-manufacturer` | `/ru/custom-football-kit-manufacturer` |
| Search title | Custom Football Kit Manufacturer for Clubs (42 characters, 56 with " \| RUN APPAREL") | Пошив футбольной формы на заказ для клубов (42 characters, within the 47 the Russian file allows) |
| Eyebrow | `[ Football Kit · From 20 kits ]` | the same, in Russian |
| H1 | "Custom football kits," + serif accent "made to your spec." | «Футбольная форма на заказ,» + «по вашему ТЗ.» |

Draft description (160 characters, the limit): "Custom football kits for clubs: match
shirts, shorts, socks and goalkeeper kit, made under your label in Sialkot, Pakistan, from 20 kits.
See the jerseys in 3D."

The address follows the six existing pages (`custom-…-manufacturer`) and cannot sit under
`/products/`, which the viewer Worker answers (`apps/cms/src/lib/familyPages.ts`).

### How it is built

The soccer-ball page is the model: a **product line page inside a family** (`productLine` in
`apps/cms/src/lib/familyPages.ts`, `PRODUCT_LINE_PAGES` in `packages/shared/src/categoryPages.ts`).
The football page belongs to Teamwear & Uniforms and shows the teamwear garments whose type says
soccer: the words `/\b(soccer|scrimmage)\b/i` pick exactly the five garments above out of the 19
(checked against the live garment types). No database change and no new family.

### Sections (the same layout as every buyer page, `apps/cms/src/components/site/FamilyLanding.tsx`)

1. **Opening paragraph.** RUN makes football kits under the club's label in Sialkot; a kit is a
   shirt and shorts, from 20 kits; socks from 20 pairs; sizes can be split; names and numbers count
   toward the same minimum (Hateem's answer of 2026-10-26, already on the teamwear page); sample time
   from `FACTS` as on every clothing page.
2. **What we make** (each line opens its garment, or jumps to the cards, as `makesHref` does):
   - Match shirts: V-neck, polo-collar and sublimated jerseys (jumps to the cards: three garments).
   - Training: raglan tees and training bibs (jumps to the cards: two garments).
   - Shorts: match shorts in your club colors (plain line: no 3D reference yet).
   - Socks: match socks, from 20 pairs (plain line).
   - Goalkeeper kit: goalkeeper shirts and shorts (plain line).
   - Match balls: links to `/custom-soccer-ball-manufacturer`.
3. **The five jerseys in 3D**, with their own short paragraph over the cards.
4. **How an order works**: the link to the order guide, as on every page.
5. **Questions** (each answer uses words already on the site, or Hateem's answers above):
   - What does a kit order start from? (20 kits of shirt and shorts; socks from 20 pairs.)
   - What should a club send first? (Moved from the teamwear page and reworded for football:
     team sheet, number font, sponsor artwork, a kit to match.)
   - Can each shirt carry its own name and number? (Moved: Hateem's answer of 2026-10-26.)
   - What are the jerseys made from? (Moved from the teamwear page: the fabric line per jersey.)
   - Which printing suits a football shirt? (Sublimation for all-over designs, heat transfer vinyl
     for names and numbers, embroidery for crests: the printing guide's words, as the teamwear page
     uses them.)
   - Have you made kit for a club in Europe? (The Dutch sports club case study, already public, 250
     to 500 pieces of team kits and windbreakers. This is the real EU proof.)
   - Can you ship to the UK and the EU? ("Worldwide", plus a link to the duty figures for the EU and
     the UK in the country guide, which D48 added.)
   - The two shared clothing questions (3D reference of your design, how an order is checked), the
     files question, and the two shared questions every page ends with.
6. **Closing band**: "Have a club that needs kit?" and the one action, "Start a conversation".

### Internal links

- To it: the teamwear page's "Soccer" line (Hateem's answer 5); the ball page's makes list (a new
  line "Football kits"); each soccer garment's 3D page, beside "See all teamwear in 3D", the way the
  balls link their page (`PRODUCT_LINE_PAGES`); the guide `/guides/how-to-order-team-kits`.
- From it: the order guide, `/guides/how-to-order-team-kits`, `/guides/garment-printing-methods`,
  `/guides/sportswear-fabrics-and-weights`, `/guides/pakistan-vs-china-vs-turkey`, the ball page,
  and the Dutch club case study.

### Changes on the teamwear page (same pull request)

- Its "Soccer" line opens the new page; the soccer questions move there (answer 5).
- "What should a football program send first?" and "On football jerseys, silicone printing…" say
  "American football" (answer 6). The Russian page already says «американскому футболу».
- Its search title and opening paragraph do not change.

## 4. Page B: streetwear, as a block on the casual-wear page

No new address. On `/private-label-casual-wear-manufacturer` and its Russian twin:

- **What we make** gains a "Streetwear" line: heavyweight hoodies, sweatpants and joggers, graphic
  and oversized tees, puff print and acid or enzyme washes. It jumps to the cards.
- **One new question**, "Do you make streetwear?", answered with the same list and the three 3D
  references by name (two oversized tees, the crop hoodie).
- **The description** names streetwear, so the one search that already found this page for
  "private label streetwear manufacturer pakistan" matches its snippet.
- **The search title stays** "Private Label Casual Wear Manufacturer" (approved; not asked to change).
- **Later, not now:** if Search Console shows streetwear impressions growing and 3 to 5 more
  streetwear references are in 3D (a heavyweight hoodie and joggers first), revisit a page of its own.

One thing to check at the build: the casual page already says "heavyweight tees", and the two tees
are 140–190 and 160–200 GSM. Whether that counts as heavyweight is Hateem's call at review.

## 5. What else changes when this is built

| Where | Change |
|---|---|
| `apps/cms/src/lib/familyPages.ts` and `apps/cms/src/lib/familyPages.ru.ts` | The new page's words; the teamwear and casual changes |
| `apps/cms/src/app/(frontend)/custom-teamwear-manufacturer/page.tsx` | Model for the new route folder (the folder name is the address), and its `/ru` twin |
| `apps/cms/publicViewerHeaders.mjs` (`FAMILY_PAGE_SOURCES`) | The new address, for its security header and the admin-host redirect |
| `packages/shared/src/categoryPages.ts` (`PRODUCT_LINE_PAGES`) | The football line, so garment pages link it |
| `apps/cms/src/lib/pageDates.ts` | The new page's date |
| `scripts/ping-indexnow.mjs`, `scripts/public-security-probe.mjs`, `apps/cms/e2e/csp-nonce-edge.mjs` | The new address in each list |
| Sitemap (`apps/cms/src/lib/searchVisibility.ts`) and `llms.txt` / `llms-full.txt` (`apps/cms/src/lib/llmsTxt.ts`, `apps/cms/src/lib/llmsFullTxt.ts`) | Both read the page list, so the page appears in each without a separate edit |
| `llms.txt` "Confirmed numbers" | A new line: football kit minimum 20 kits (shirt and shorts), socks 20 pairs, confirmed 2026-12-06 |
| `apps/cms/src/lib/faqs.ts` | The minimum-order answer gains one sentence on football kits, so the FAQ and the page agree |
| `docs/DECISIONS-BETA-WEBSITE.md` | A new decision entry recording the answers in section 2 |

### Tests that must change, and why

- `apps/cms/src/lib/familyPages.test.ts` requires every clothing page's description to say "from 50
  pieces per style". The football page says "from 20 kits" by Hateem's decision, so the test gains
  one named exception for that page, with a negative control: "20 kits" on any other page fails.
- The same file's "no sublimation outside the printing questions" rule: the description draft above
  avoids the word, so no change is needed there.
- New checks: the line words pick exactly the five soccer garments and no American football one; the
  teamwear page no longer says "football" alone where it means American football; no question is
  asked on both the teamwear and the football page.
- Russian parity (`apps/cms/src/ruParity.test.ts`) and the browser tests in `apps/cms/e2e/pages.spec.ts`
  pick the page up from the list; check that each covers the new address.

## 6. Checks the build needs (the gates in the root `CLAUDE.md`)

Run with `node .claude/skills/gates/run-gates.mjs`, then the website's browser tests
(`pnpm --filter @run-apparel/cms test:e2e`), and the Cloudflare build
(`pnpm --filter @run-apparel/cms exec opennextjs-cloudflare build`) because a new route touches
routing and headers. A pass is every gate green. After deploy: the live page answers 200 with its
title, the sitemap and `llms.txt` list it, and Search Console's URL inspection can fetch it.

## 7. Risk and order of work

- **Risk group 2** (visitor-facing copy and page). Hateem reviews the built page and its words
  before merge; auto-merge stays off for it.
- One pull request: the football page and its Russian twin, the teamwear edits, the casual-wear
  streetwear block, the FAQ and `llms.txt` lines, and the tests.
- Not in scope: new 3D references for shorts, socks, goalkeeper kit or streetwear (each would need
  a CLO export and the pipeline), and any separate UK or EU page.
