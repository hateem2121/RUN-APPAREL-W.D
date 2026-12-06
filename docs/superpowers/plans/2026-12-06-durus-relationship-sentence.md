# One fixed sentence on how RUN APPAREL relates to DURUS INDUSTRIES (plan, 2026-12-06)

**Status: PLAN ONLY. Nothing here is built.** The owner chose the wording on 2026-12-06 (question
tool); the build waits for his go-ahead on this document.

**Risk group 2** (page copy a buyer reads, and the company data search engines read): the checks
pass, then the owner reads the result and says yes. One step would be **group 3** if it were done
the wrong way: changing the live journal post with a script writes production data. This plan
uses the CMS admin for that step instead (section 6).

**The goal behind it.** When a buyer, a search engine or an AI answer says how RUN APPAREL and
DURUS INDUSTRIES relate, it says what is true: two sister companies of one family, each its own
company, and not a new, untested company. The 2026-12-06 search and AI check found Claude calling
RUN "a division of Durus Industries" and Google AI Mode calling it "recently formed (launched in
January 2025)".

## 1. What the owner chose (2026-12-06)

| Question | Choice |
|---|---|
| The one sentence | Keep the live one, word for word |
| The January 2025 date | Family first: the 1889 line comes before the date, the title stays |
| Where | About, Press and the company data (not the home page) |
| Off-site profiles (LinkedIn and other sites) | Answered in the same session. Kept in a private note outside this public repository, because the repository rules ban audits (Claude's call, not the owner's) |

## 2. What was checked, and what it showed

Read on 2026-12-06 with a plain GET, one page at a time (every page of the sitemap, 229 of 229
answered 200, plus `llms.txt` and `llms-full.txt`):

1. **The sentence already exists** as `RELATIONSHIP` in `apps/cms/src/lib/companyFacts.ts` and
   `RELATIONSHIP_RU` in `apps/cms/src/lib/faqs.ru.ts`. The owner chose "sister company" on
   2026-11-04 after a legal review (commit a086aeb9), and `apps/cms/src/lib/companyRelationship.test.ts`
   holds it at reading grade 5 or below (measured 4.0, names counted as names).
2. **It is whole on only these live English pages:** `/faq/working-with-us` and
   `/guides/how-to-vet-a-clothing-manufacturer`, plus `llms.txt` and `llms-full.txt`. The Russian
   FAQ has it whole; the Russian guide differs in its third sentence:
   «отдельная компания» in `apps/cms/src/lib/guideLibrary.ru.a.ts` against «самостоятельная
   компания» in the constant. That is already two Russian wordings.
3. **Two copies are typed by hand, not imported:** `apps/cms/src/lib/guideLibrary.ts` and
   `apps/cms/src/lib/guideLibrary.ru.a.ts`. A third place, the AI-instructions list in
   `apps/cms/src/lib/llmsFullTxt.ts`, paraphrases it ("two separate companies of one family") and
   adds "Never call DURUS INDUSTRIES RUN APPAREL's owner or holding company". That last clause
   already tells AI crawlers what the owner chose not to add to the sentence, so it stays as it is.
4. **`/about`, `/press` and the home page say "sister company" in other words**, never "each one is
   its own company" and "the same family is behind both" together.
5. **Until 2026-11-04 the site said it itself.** `aboutPages.ts` called RUN "the OEM/ODM apparel
   division of" DURUS, the timeline said "Durus spins off RUN APPAREL as an apparel division of its
   own", and the company data carried `parentOrganization`. So the AI's "division" can come from
   old copies of RUN's own pages still held in search indexes, as well as from other sites. Which
   one Claude read: **not checked** (Claude reads Brave's index; the check of 6 Dec saw an old
   home-page title there).
6. **The company data is clean today.** No page of the 229 carries `parentOrganization` or
   `subOrganization`; `structuredData.test.ts` refuses both. The 96 garment pages carry no
   Organization data in their server HTML (checked), so the company data sits on the other 133
   pages at most (the count is to be taken again before the build, section 8).
7. **The 2025 date** is in the journal post (title, first line) and in the profile fields kept in
   the private note. The post's description already puts the family first: "Our family has been in
   manufacturing in Sialkot since 1889. In January 2025 we started RUN APPAREL…". It is in English
   only: `/ru/journal` is a hub with no Russian post.

## 3. Which schema.org property could say "sister company"? None, and why

Read today from schema.org's own vocabulary file (the version its property pages show: V30.1,
2026-09-16) and from Google's Organization guide (page says "Last updated 2026-09-08 UTC"). 1,694
properties; **13 can sit on an Organization and take an Organization as the value**:

| Property | Says | Fits a sister company? |
|---|---|---|
| `parentOrganization` | "the larger organization that this organization is a subOrganization of" | **No.** DURUS is not RUN's holding company. Refused by test. |
| `subOrganization` | "the first includes the second, e.g., as a subsidiary" | **No**, the same. |
| `department`, `branchOf` (superseded) | a part of, or branch of, the organization | **No.** |
| `owner`, `founder`, `funder`, `sponsor`, `brand` | owns, founded, pays for, backs, is a brand of | **No.** None of these is what the owner told us. |
| `member`, `memberOf` (`members` superseded) | membership, as of a program | **No.** DURUS is not a body RUN belongs to. |
| `authorizedRepresentative` | acts on behalf of a manufacturer | **No.** |

Also checked: `affiliation`, `sibling` and `relatedTo` exist but only for a **Person**. `sameAs`
means "a reference Web page that unambiguously indicates the item's identity", so putting a DURUS
page there would say RUN *is* DURUS: never. `knowsAbout` is a topic of expertise, not a relation.
There is **no sister or sibling property for organizations** in the vocabulary.

**What fits:** `disambiguatingDescription`, defined as "a short description of the item used to
disambiguate from other, similar items" (on any Thing, text). That is the job here. Google's
Organization guide does not list it (0 mentions of it, of `parentOrganization` or of `memberOf`),
so **expect little from Google**: the 2026-12-06 search and AI check quotes Google saying "Structured
data isn't required for generative AI search" (quoted there; not re-opened for this plan). The value is that any program reading the data gets the same words as the page.

## 4. The sentence

**English (unchanged, word for word, 181 characters):**

> RUN APPAREL and DURUS INDUSTRIES are sister companies. The same family is behind both. Each one is its own company. We make our clothes in the DURUS INDUSTRIES buildings in Sialkot.

**Russian (unchanged, word for word, 178 characters):**

> RUN APPAREL и DURUS INDUSTRIES — родственные компании. За обеими стоит одна семья. Каждая из них — самостоятельная компания. Мы шьём одежду в зданиях DURUS INDUSTRIES в Сиалкоте.

Rules for using it:

- **It is imported, never retyped.** Every place reads `RELATIONSHIP` / `RELATIONSHIP_RU`.
- **The words stay refused:** parent, division, spin-off, GOTS (existing), and from this plan
  also **subsidiary** in English and «дочерн-», «материнск-» in Russian. A search of
  `apps/cms/src/lib` and `packages/shared/src` found "subsidiary" only in comments (checked).
- No "does not own" and no "agreement" or "contract" in it (the owner declined the first on
  2026-12-06; the second is an existing rule).

**The companion line for the journal post (the owner picked this, 252 characters):**

> The family behind RUN APPAREL has made and exported from Sialkot since 1889. In January 2025, members of that family started RUN APPAREL to make clothing. Since then we have made orders, and re-orders, for brands and sports clubs in the USA and Europe.

Its third sentence is the post's own approved line (owner, 2026-11-28), moved up, not new. It reads
at grade 5.5 with names counted as names; a plainer version, "…the family started RUN APPAREL to
make clothes", reads at 4.9. The owner reads the final words when the post is edited (section 6).
It is not held to the grade-5 test, which belongs to the relationship sentence.
Russian, for when a Russian post exists (none today):

> Семья, которая стоит за RUN APPAREL, производит и экспортирует из Сиалкота с 1889 года. В январе 2025 года члены этой семьи основали RUN APPAREL, чтобы шить одежду.

## 5. Where it goes

| # | Place | Today | Change | Where in the code |
|---|---|---|---|---|
| 1 | `/faq/working-with-us`, `/ru/faq/working-with-us` | Whole | Nothing | `faqs.ts`, `faqs.ru.ts` |
| 2 | `llms.txt`, `llms-full.txt` (top) | Whole | Nothing | `llmsTxt.ts`, `llmsFullTxt.ts` |
| 3 | The vetting guide, English and Russian | Typed copy; the Russian one differs | Import the constant | `guideLibrary.ts`, `guideLibrary.ru.a.ts` |
| 4 | `/about`, `/ru/about` | "sister company" in other words | The timeline's last entry ("RUN.") swaps its two sentences about DURUS for the sentence; the rest of the entry stays | `aboutPages.ts`, `aboutPages.ru.ts` |
| 5 | `/press`, `/ru/press` | "…in the buildings of its sister company" | That block becomes the sentence; the next block says what is made and that all steps happen in the six buildings | `companyPages.ts`, `companyPages.ru.ts` |
| 6 | Journal post | "We make our clothes in the buildings of our sister company…" | That sentence becomes the whole sentence; the opening gets the companion line (section 6) | the CMS admin, and `scripts/journal-posts/why-we-started-run-apparel.json` |
| 7 | Company data on each page that carries it | No relation stated | `disambiguatingDescription` = the sentence (Russian pages: the Russian one) | `structuredData.ts` |

**Not changed:** the home page's family section and "sister company" lines, the footer, every page
title and meta description, the garment pages.

## 6. The January 2025 date next to the 1889 record

- **What is true and already approved:** the family has made and exported from Sialkot since 1889
  (`LINEAGE`); RUN APPAREL was started by members of it in January 2025; orders and re-orders for
  brands and clubs in the USA and Europe since (journal, 2026-11-28); DURUS INDUSTRIES holds the
  SEDEX registration and SMETA audit (`CERTIFICATION`).
- **Rule:** the date never appears without the 1889 family line before it. The journal's opening
  becomes the companion line of section 4. The title stays "Why we started RUN APPAREL in January
  2025" (the owner's choice).
- **No `foundingDate` anywhere.** Google's guide recommends it "if applicable", but 1889 is the
  family's start, and 2025 as a company date would make the "new company" reading machine-readable.
  Existing tests refuse it.
- **How the journal post is changed:** by the owner in the CMS admin (group 2: he sees it), then
  the JSON file in the repository is updated to the same words, and `journalPostFiles.test.ts`
  checks it. `scripts/publish-journal-post.mjs` refuses an address that exists, so a script would
  need new code that writes production data (group 3: independent review first). Not planned.

## 7. Tests that guard it

Each is written first and shown failing on today's code (negative control), then passing.

1. **Carriers.** In `companyRelationship.test.ts`: the whole sentence must be in each body that
   should carry it. English: FAQ answer, vetting guide, `/about`, `/press`, `llms.txt`,
   `llms-full.txt`, the journal JSON. Russian: the same, minus the journal and llms files.
   Today it fails on the vetting guide (Russian), `/about` and `/press`.
2. **No retyping.** No source file except `companyFacts.ts` and `faqs.ru.ts` (and tests) may contain
   "The same family is behind both" or «За обеими стоит одна семья». Today it names
   `guideLibrary.ts` and `guideLibrary.ru.a.ts`: that failure is the negative control.
3. **More refused words, over more text.** Add "subsidiary" (English) and «дочерн», «материнск»
   (Russian) to the refused list, and run the refusal over the Russian bodies and the journal JSON
   files, which the list does not read today (its text list is English constants only). Run it
   first and read what it flags before keeping each word.
4. **The date rule.** Any published body that says "January 2025" must say "since 1889" earlier in
   the same body. Planted text proves it fails both ways (date alone; date after the family line).
5. **Company data.** `disambiguatingDescription` equals the sentence in each language; no
   `sameAs` entry names a DURUS address; existing "no `parentOrganization`" and "no `foundingDate`"
   stay.
6. **The page itself.** Browser tests in `apps/cms/e2e/aboutFactory.spec.ts` and
   `apps/cms/e2e/pages.spec.ts`: the visible text of `/about`, `/ru/about`, `/press` and
   `/ru/press` contains the sentence, and the page's JSON-LD carries it. Prove with `CI=1` after
   planting a wrong word.
7. **Kept as they are:** the grade-5 reading test and the "sister companies / same family / own
   company" pins.

## 8. Build order, and the check that is neither Claude nor the owner

1. Branch from `main`. Before the first edit read `.claude/rules/cms-site.md`,
   `.claude/rules/docs-and-instructions.md`, `apps/cms/CLAUDE.md` and
   `.claude/rules/tests-and-fixtures.md`.
2. Write tests 1 to 5; show them red.
3. Make the changes of section 5 (rows 3, 4, 5, 7). **Page dates:** `/press` is fingerprinted in
   `apps/cms/src/lib/pageDates.ts` and `/about` in `apps/cms/src/lib/bylines.ts`; their tests fail
   until the dates are set to the time of the change, as those files' headers say.
4. Gates, in the order of the root `CLAUDE.md`, with the output shown; then the two browser specs.
5. Owner reads the pages (group 2) and says yes. Only then merge; deploy is automatic.
6. Owner edits the journal post in the admin; the JSON file is updated; checked by a GET.
7. **Live check after deploy, by plain GET of every sitemap page** (as done on 2026-12-06):
   pass means the whole sentence is on exactly these sitemap pages: English 5 (FAQ, vetting guide,
   `/about`, `/press`, the journal post) and Russian 4 (the same four without the journal), plus
   the two text files `llms.txt` and `llms-full.txt`, and nowhere altered; `parentOrganization` on 0 pages; every page that carried the
   company data before still carries it, now with the sentence; "since 1889" before "January 2025"
   wherever the date appears. Report real counts, including a miss.

## 9. Not checked

- Which page the AI read for "division" (section 2, item 5).
- Whether `disambiguatingDescription` changes any AI answer. No source says it does.
- Search-engine caches of the old pages: they refresh on their own; no way to force it here.
- Crunchbase (answered 403 to a plain request).
