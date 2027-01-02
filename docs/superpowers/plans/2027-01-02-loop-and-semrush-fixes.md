# Loop and Semrush Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status: PLAN ONLY.** Nothing here is built until the owner says yes to this document.

**Goal:** Resolve every true finding of 2 January 2027 from Stitch Loop (7 suggestions) and Semrush (18 ideas), including the optional ones the owner chose.

**Architecture:** Eight small changes on one branch and one pull request. Each reuses what the site has: the browser's own dialog for the sample cards, the guides' shrink-to-fit heading for every section heading, and the existing sitemap helper.

**Tech Stack:** Next 16, React 19, plain CSS, Vitest, Playwright.

**Spec:** the owner's answers below. The measurements were made on the live site on 2 January 2027.

**Risk group 2:** the checks pass, then the owner reviews the result. No migration, CMS write, price or legal text.

## The owner's answers (2 January 2027, question tool)

| Question | Answer |
|---|---|
| Headings at large text | Every page, not only the guides |
| Sitemap | Add all 113 material and fit pictures |
| Client quotes | Leave them as they are |
| Wear testing | Buyers test the sample, the team tests too, and the guide explains both |
| Who wears it | Own staff, athletes or players, fit models |
| When | Every new style, a new fabric, and when a buyer asks |
| How long | It varies by garment |
| What is checked | Fit and movement; seams and stretch |

## Global Constraints

- At normal text size nothing moves, on any page at any width. The only exceptions are the FAQ topic columns (Task 1) and the new words (Tasks 7 and 8).
- Large text: "Yes, grow, never split" (D76).
- A sample card still opens and closes with scripting off (D75).
- No new dependency. No `data-open` in the site's CSS (`publicSite.test.ts`).
- The home stylesheet may not grow: its compressed size after Task 5 is at most its size before.
- "Sportswear manufacturer" stays the home page's phrase. Never write "starts at 50": 250 is the standard and 50 the first-order test run.
- Each new browser test is shown failing on the old code.
- The repository is public: no supplier, customer or picture-source detail in code, tests or commit messages.

## Review Focus

1. A browser without `command`/`commandfor`: the card still opens as a popover. Tested in Task 3.
2. A sample card's guide link, pressed inside the open card: the guide opens and the page is not left inert. Tested in Task 3.
3. A Russian heading whose letters have no measured width: never smaller than today at normal text. Tested in Task 5.
4. A garment with no fabric or fit text: the sitemap is still valid and lists no wrong picture. Tested in Task 6.
5. First load of `/products`: the new status line stays empty until the visitor filters. Tested in Task 4.

---

### Task 1: FAQ topics at large text

**Files:**
- Modify: `apps/cms/src/app/(frontend)/faq.css` (the `width >= 1200px` block)
- Test: `apps/cms/e2e/bigText.spec.ts`

- [ ] **Step 1: Write the failing test** `the FAQ topics keep apart, and no topic is split`, on `/faq` and `/ru/faq` at 1200, 1280, 1440 and 1920px with `html { font-size: 200% !important }`. For every `.faq-topics__link`, measured from text rectangles:

```ts
expect(count.left - questions.right, `${path} ${width}`).toBeGreaterThanOrEqual(32)
expect(questions.left - name.right, `${path} ${width}`).toBeGreaterThanOrEqual(32)
expect(splitWords(nameElement)).toEqual([])
```

Lift the word-split reader out of the title test in the same file into `splitWords`, a function the page evaluates. Tasks 1 and 5 both use it.

- [ ] **Step 2: Run it.** `pnpm --filter @run-apparel/cms exec playwright test bigText.spec.ts --project=chromium`. Expected: FAIL (the gap is -49px on `/faq` at 1200px).
- [ ] **Step 3: Implement.** In the 1200px block: `grid-template-columns: minmax(min-content, 5fr) minmax(0, 6fr) auto`, and `overflow-wrap: normal` on `.faq-topics__name`. Both are needed: the columns alone leave "CERTIFICATIONS" split.
- [ ] **Step 4: Run it again.** Expected: PASS. The prototype measured gaps of 64px or more at all eight page and width pairs.
- [ ] **Step 5: Commit** `Website — the FAQ topics keep apart at large text`.

### Task 2: The remove button names the colour

**Files:**
- Modify: `apps/cms/src/components/site/GarmentQuotePicker.tsx` (`removeRow` and the remove button)
- Test: `apps/cms/e2e/garmentQuotePicker.spec.ts` (new test, and line 316)

- [ ] **Step 1: Write the failing test** `two colours of one garment have two remove buttons`, on `/contact` and `/ru/contact` with `?garments=n001:wine,n001:black#inquiry`:

```ts
await expect(remove.nth(0)).toHaveAccessibleName(/N001 Wine$/)
await expect(remove.nth(1)).toHaveAccessibleName(/N001 Black$/)
await remove.nth(0).click()
await expect(picker.locator('[role="status"]')).toContainText('N001 Wine')
```

- [ ] **Step 2: Run it.** Expected: FAIL, both are "Remove N001".
- [ ] **Step 3: Implement.** Pass `` `${item.productCode} ${colour.name}` `` to `copy.removeLabel` and `copy.removedStatus`, as `copy.quantityLabel` already does. Change line 316 to the garment and colour its own test removes. The copy functions stay as they are.
- [ ] **Step 4: Run the whole file.** Expected: PASS.
- [ ] **Step 5: Commit** `Website — the quote list's remove button says which colour`.

### Task 3: The sample card holds the keyboard

**Files:**
- Modify: `apps/cms/src/components/site/SampleBoard.tsx` (`SampleTile`)
- Modify: `apps/cms/src/app/(frontend)/samples.css`
- Modify: `docs/DECISION-UI-LIBRARIES.md` (the sentence on the buyer pages' samples)
- Test: `apps/cms/e2e/familyLength.spec.ts`

The card becomes a native `<dialog>` that the browser opens as a modal from the HTML alone. Proven on 2 January 2027 in Chromium 161, WebKit 27.2 and Firefox 162, with scripting on and off: the focus moves in, Tab never reaches the page behind, and Escape, Close and a tap outside all close it. Loop's two fixes both needed a script.

- [ ] **Step 1: Write the failing tests** on `/custom-activewear-manufacturer`:
  - `an open sample holds the keyboard`: focus the first `.sample`, press Enter, then Tab six times (`Alt+Tab` in WebKit). After each press `document.activeElement` is inside the card or is `body`. Escape closes it and the focus is back on the tile.
  - `without invoker commands the card is still a popover`: an `addInitScript` deletes `commandForElement` from `HTMLButtonElement.prototype`, and a capture listener strips `command` and `commandfor` from `.sample` before the click. The card still opens and Close still closes it.
  - `the guide link inside an open card works`: press it, the URL is the guide's, and the guide's menu button can be clicked.
- [ ] **Step 2: Run them.** Expected: the first FAILS, the other two pass.
- [ ] **Step 3: Implement.**

| Element | Attributes |
|---|---|
| Tile button | keeps `popoverTarget={id}`; adds `command="show-modal"`, `commandfor={id}` |
| Card, now `<dialog>` | keeps `popover="auto"`, `id`, `aria-labelledby`; adds `closedby="any"`; loses `role="dialog"`, which the element has by itself |
| Close button | keeps `popoverTarget` and `popoverTargetAction="hide"`; adds `command="close"`, `commandfor={id}` |

If React's types lack an attribute, spread it from an object literal; add no type file. In `samples.css`, `.sample-card:popover-open` becomes `.sample-card:is(:popover-open, [open])`. Update the component's "NO SCRIPT" comment and the decision document: a modal the browser opens without a script is allowed.

- [ ] **Step 4: Run the file in Chromium, WebKit and Firefox.** Expected: PASS, with the "scripting off" test unchanged.
- [ ] **Step 5: Commit** `Website — an open sample card keeps the keyboard inside it`.

### Task 4: Filter results are announced on phones too

**Files:**
- Modify: `apps/cms/src/components/site/CatalogFilterBar.tsx`, `apps/cms/src/components/site/GlossaryFilter.tsx`
- Test: `apps/cms/e2e/catalogFilter.spec.ts` (new test, and lines 89 to 90)

- [ ] **Step 1: Write the failing test** `clearing the filters on a phone with the bar folded is announced`, at 390px on `/products` and `/ru/products`:

```ts
const status = page.locator('.catalog-filter > [role="status"]')
await expect(status).toHaveText('')            // nothing is said on load
await filterThenFoldTheBar(page)               // type a word, press the toggle
await expect(status).toHaveText(/^\d+ /)
await page.locator('.catalog-filter__summary-clear').click()
await expect(status).toHaveText(/^(\d+) .*\1/) // every garment again
await expect(page.locator('.catalog-filter [aria-live], .catalog-filter [role="status"]')).toHaveCount(1)
```

Write the two patterns to match the real English and Russian count strings (`RU_CATALOG_FILTER.count`).

- [ ] **Step 2: Run it.** Expected: FAIL, there is no such element.
- [ ] **Step 3: Implement.** One `<p className="visually-hidden" role="status">` as the last child of `.catalog-filter`, always mounted. It is empty until a filter has been used once, then holds `countText`, followed by the empty-state title when `shown === 0`. Remove `aria-live` from the two visible counts and `role="status"` from `.catalog-filter__empty`. In the glossary, only remove `role="status"` from the empty line: its count is always mounted and already says "0 of 73 terms".
- [ ] **Step 4: Point lines 89 to 90 at the new element, then run the file and `learnPages.spec.ts`.** Expected: PASS.
- [ ] **Step 5: Commit** `Website — a screen reader hears the filter result on a phone`.

### Task 5: Section headings grow with the reader's text, on every page

**Files:**
- Create: `SectionHeading.tsx` and `SectionHeading.test.ts`, in the folder of `GuidePage.tsx`
- Modify: `apps/cms/src/components/site/GuidePage.tsx` and its test (the measuring code moves out)
- Modify: `site.css`, `editorial.css`, `guides.css`, `company.css`, `family.css` in `apps/cms/src/app/(frontend)/`
- Modify: the files in the table below; `apps/viewer/src/styles/tokens.test.ts` (`DISPLAY_RANGES`); `docs/DESIGN.md` §3
- Test: `apps/cms/e2e/bigText.spec.ts`

**Interfaces:**
- Consumes: `splitWords` from Task 1.
- Produces: `SectionHeading({ as = 'h2', className, children, ...rest })`, which draws `<h2 class="display display--section fit-heading …"><span class="fit-words" style="--fit-letters:N">…</span></h2>`. `ADVANCE_EM`, `wordEm`, `longestWord` and `fitLetters` move here unchanged and stay exported.

- [ ] **Step 1: Write the failing tests.**
  - Unit: the words are read from nested children (`Made <span>in&nbsp;Pakistan.</span>`), and a non-breaking space does **not** end a word: `fitLetters('in\u00a0Pakistan.')` is greater than `fitLetters('Pakistan.')`. The prototype split words until this was right.
  - Browser, `section headings grow and are never split`: pages `/`, `/about`, `/contact`, `/glossary`, `/custom-teamwear-manufacturer`, `/inside-the-factory`, `/careers`, `/guides/stitch-and-seam-types` and their Russian twins, at 320, 390, 768, 1280, 1440, 1920 and 2560px. At 200%, `splitWords` of every `main .display--section.fit-heading` is empty, no heading is smaller than at 100%, and at 1440px the median growth is at least 1.5.
  - Browser, `nothing moves at the usual size`: for the same pages and widths, each heading's font size equals the plain rule's own value (base.css: `clamp(26px, 4vw, 46px)`, from 1920px `max(46px, min(2.3958vw, 92px))`) within 0.3px. Guide headings with a word of 11 or more letters already shrink today and are left out.
- [ ] **Step 2: Run them.** Expected: FAIL. Growth is 133% at 1440px, and 162 words are split at 320px over the 28 pages measured.
- [ ] **Step 3: Implement the style.** `.fit-heading` and its `.fit-words` move from `editorial.css` to `site.css`, with:

```css
.fit-heading > .fit-words {
  font-size: min(1em, max(var(--usual, 0px), calc(100cqi / (var(--fit-letters, 14) * 0.9))));
}
.display--section.fit-heading {
  --usual: clamp(26px, 4vw, 46px); /* the size at normal text: never shrink below it */
  font-size: clamp(1.625rem, 4vw + 3 * (1rem - 16px), min(2.875rem, 8vw));
}
@media (width >= 1920px) {
  .display--section.fit-heading {
    --usual: max(46px, min(2.3958vw, 92px));
    font-size: max(2.875rem, min(2.3958vw, 5.75rem) + 3 * (1rem - 16px));
  }
}
```

In `guides.css`, the guide heading gets `--usual: 0px`, so its long words keep shrinking as today, and `font-size: clamp(1.375rem, 1.9vw + 3.05 * (1rem - 16px), max(1.375rem, min(3.5rem, 3.8vw)))`.

- [ ] **Step 4: Use the component for these headings.**

| File | Headings |
|---|---|
| `AboutPage.tsx` | 5 `h2` |
| `FamilyLanding.tsx`, `FactoryPage.tsx` | 4 each |
| `PolicyIndex.tsx`, `HomePage.tsx`, `GuidePage.tsx` | 3 each (in `GuidePage`, the section, garments and sources headings) |
| `FaqPages.tsx`, `ArticleParts.tsx`, `ContactPage.tsx` | 2 each |
| `AboutSection.tsx`, `CompanyParts.tsx`, `TemplateShelf.tsx`, `CaseStudyPage.tsx` (the first story), `OrderTimeline.tsx`, `FamilyGroup.tsx`, `GlossaryPage.tsx`, `SampleBoard.tsx` | 1 each |
| `OrderSteps.tsx` | 1 `h3` |

Left as they are, because they are not section headings or have a size of their own: fact values, the About figures, the marquee, `factory-run__stat`, the film page's `h1`, journal card titles, `.faq-topics__name` (Task 1), and `.works-ask__heading`, whose box takes its width from its words, so the container would collapse.

- [ ] **Step 5: Pay for the bytes.** Move `.company-head` and its rules from `site.css` to `company.css` (community, press) and `family.css` (the buyer pages), the only pages that use it. Build before and after and compare the home page's compressed stylesheet. Expected: not larger. On 30 December 2026 it sat about 80 bytes under a step that costs 140 to 200 ms.
- [ ] **Step 6: Run** the new tests, `bigText.spec.ts`, `composition.spec.ts`, `headlineLeading.spec.ts`, `firstPaint.spec.ts` and `fontSwap.spec.ts` in Chromium, and the unit tests of both apps. Expected: PASS. Fix any test that reads the old class string from the source; do not loosen it.
- [ ] **Step 7: Commit** `Website — section headings grow with the reader's text and never split a word`.

### Task 6: The material pictures join the sitemap

**Files:**
- Modify: `apps/cms/src/lib/searchVisibility.ts`, `apps/cms/src/lib/familyPages.ts`, `apps/cms/src/components/site/FamilyLanding.tsx`
- Test: `apps/cms/src/lib/searchVisibility.test.ts`

**Interfaces:**
- Consumes: `samplesOf`, `fitSamples`, `guideSamples`, `ALL_MATERIALS`, `GLOSSARY_TERMS`.
- Produces: `NOT_ABOUT_FIT` exported from `familyPages.ts`; `SitemapGarment` gains optional `shortDescription`, `fabricComposition`, `performanceFeatures` and `garmentFit`, which `sitemap.ts` already passes in.

- [ ] **Step 1: Write the failing tests.**
  - `/custom-teamwear-manufacturer` with a garment of "mesh" and "Compression fit" lists `/materials/mesh-640.webp` and `/materials/compression-fit-640.webp`, and so does its Russian twin.
  - The two pages in `NOT_ABOUT_FIT` list no fit, and a cross-family page lists at most 18 materials.
  - Each guide lists exactly the 640px file of every sample `guideSamples` gives it.
  - `/glossary` lists the 320px files, because those are the ones it shows.
  - A garment with none of the four fields adds no `/materials/` entry.
  - Every listed `/materials/` file exists in `apps/cms/public/materials`.
  - `slugsOf` now reads only `/factory/` addresses.
- [ ] **Step 2: Run it.** `pnpm --filter @run-apparel/cms exec vitest run src/lib/searchVisibility.test.ts`. Expected: FAIL, no `/materials/` address anywhere.
- [ ] **Step 3: Implement** in `familyPictures`, `guidePictures` and the glossary's entry, through the existing `withImages`. A page lists what it shows: use the same functions and the same limit of 18 as `FamilyLanding.tsx`, and only entries with `photo: true`.
- [ ] **Step 4: Run it again.** Expected: PASS.
- [ ] **Step 5: Commit** `Website — the sitemap lists the material and fit pictures`.

### Task 7: Two small wordings

**Files:**
- Modify: `apps/cms/src/lib/guides.ts`, `apps/cms/src/lib/guides.ru.ts` (soccer ball guide, "What soccer balls are made of", and its `sources`)
- Modify: `apps/cms/src/lib/familyPages.ts` and `apps/cms/src/lib/familyPages.ru.ts` (4 table rows each)
- Modify: `apps/cms/src/lib/bylines.ts`, `apps/cms/src/lib/pageDates.ts` (fingerprints and times)

- [ ] **Step 1: Add the sentence** after the one about the three kinds of cover. The fact and its source are already in the printing guide; copy that source entry.
  - English: `In 2018 FIFA wrote that almost every football then made had a cover of synthetic leather, which varies far less in thickness than real leather.`
  - Russian: `В 2018 году FIFA писала, что почти у всех футбольных мячей того времени покрышка была из синтетической кожи: её толщина колеблется гораздо меньше, чем у натуральной.`
- [ ] **Step 2: Rename the row.** `Standard minimum` becomes `Standard minimum order`; `Стандартный минимум` becomes `Стандартный минимальный заказ`. All eight rows, so sister pages match.
- [ ] **Step 3: Run the CMS unit tests.** Expected: only the fingerprint tests fail, each printing its new value. Set those, with the time from `date`. Run again. Expected: PASS.
- [ ] **Step 4: Run** `node scripts/check-russian-text.mjs --changed-since=origin/main`. Expected: no finding in the new sentences.
- [ ] **Step 5: Commit** `Website — synthetic leather in the ball guide, and "minimum order" in the buyer pages' tables`.

### Task 8: Wear testing in the fabric testing guide

**Files:**
- Modify: `apps/cms/src/lib/guideLibrary.ts`, `apps/cms/src/lib/guideLibrary.ru.b.ts` (new section after "Will the seams hold?"), `apps/cms/src/lib/bylines.ts`

The title, H1 and description stay on fabric and apparel testing. The claims about RUN APPAREL are the owner's answers above and nothing more.

- [ ] **Step 1: Add the section** `What is wear testing?` / `Что такое испытание ноской?`, three text blocks:

| English | Russian |
|---|---|
| In a wear test, people wear the garment the way your customers will, and then you look at what changed. A lab method measures one property. A wear test shows how the whole garment holds up in use. ASTM D3181 is a guide to planning one. | При испытании ноской люди носят изделие так, как его будут носить ваши покупатели, а затем смотрят, что изменилось. Лабораторный метод измеряет одно свойство. Испытание ноской показывает, как ведёт себя всё изделие. Как его спланировать, описывает ASTM D3181. |
| We wear-test every new style and any fabric that is new to us, and we add a test when a buyer asks for one. Our own staff, athletes and fit models wear the garment. How long depends on the garment. We then check the fit and movement, the seams and the stretch. | Мы испытываем ноской каждую новую модель и каждую новую для нас ткань, а также проводим испытание по просьбе покупателя. Изделие носят наши сотрудники, спортсмены и модели для примерки. Срок зависит от изделия. Затем мы проверяем посадку и свободу движений, швы и растяжимость. |
| You can do the same with your sample: wear it, wash it and tell us what you find. Nothing goes into bulk until you sign the sample off. | То же можно сделать с вашим образцом: поносите его, постирайте и расскажите нам, что заметили. Серийный пошив не начинается, пока вы не утвердите образец. |

- [ ] **Step 2: Add the source** `ASTM D3181, Standard Guide for Conducting Wear Tests on Textiles`, `https://store.astm.org/d3181-15r19.html`, date `2027-01-02`, kind `read`, in both languages as the other sources are. That page shows the 2019 edition as historical and a newer one as active, so the text names no year.
- [ ] **Step 3: Run the CMS unit tests, set the fingerprints, and run the Russian text check** as in Task 7. Expected: PASS, including the guide's repeat check.
- [ ] **Step 4: Commit** `Guides — what a wear test is, and how we run one`.

### Task 9: Record, release, close

- [ ] **Step 1: Write D77** in `docs/DECISIONS-BETA-WEBSITE.md`: the owner's answers, the numbers before and after, why Loop's heading, dialog and quote fixes were not used, and the guards.
- [ ] **Step 2: Run** `node .claude/skills/gates/run-gates.mjs --quick`. Expected: PASS. GitHub runs the rest.
- [ ] **Step 3: Open one pull request**, with the `## 🧪 Planted fault` section CI asks for and the group named. Auto-fix and auto-merge on, as is the owner's standing choice. Take the D1 backup and the `rxps/wine` capture first, because the merge touches the CMS.
- [ ] **Step 4: Measure live** in Chromium, WebKit and Firefox with the checks of Tasks 1 to 6. Report the numbers, including any miss.
- [ ] **Step 5: Close Loop's seven suggestions**: six as fixed and live, and the client quotes as not a fault.
- [ ] **Step 6: Show the owner** the new words and the changed pages for the group 2 review.

## Not in this plan, and why

| Idea | Why not |
|---|---|
| Stack the client quotes | The owner's answer. W3C's own guidance passes a strip whose panels fit 320px; ours are 224px |
| "Make your page crawlable" (2) | False. The free Semrush plan stops at 100 pages; Google has indexed both pages |
| "private label sportswear manufacturer pakistan" on the activewear page | It would compete with the home page (an earlier owner decision) |
| "wearing test" in the title, H1 and description | 2 searches shown in 90 days; "fabric testing" and "apparel testing" bring far more |
| "bulk orders", "turnaround times", "team uniforms", "duties and taxes", "starts at 50" | Already covered, belong to another page, or untrue |
| Links from the suggested sites (3) | None has a buyer reason to link to us |
| "47 broken external links" | The rows read were the WhatsApp link refusing a robot; it opens normally |
