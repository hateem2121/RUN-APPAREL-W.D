# Settled decisions — the beta website

**In plain words:** The choices already made for our public website, so nobody re-decides them.

Every row here is an **owner decision**, taken on the date shown, with the evidence
that was in front of them at the time. They are recorded for the reason
`docs/DECISION-UI-LIBRARIES.md` exists: on 2026-08-15 a session researched a
question from scratch that had already been settled, because the answer was
written somewhere nothing loaded. A decision nobody can find is a decision that
gets re-taken.

**Read this before "fixing" anything below.** Several of these look like defects
and are not. Each carries the guard that stops it drifting, so a change that
contradicts one goes red rather than shipping.

The findings referenced (`FA-…`) are from the 2026-09-06 beta-website audit, kept
privately since 2026-09-10.

---

## 2026-09-07 — the thirteen re-opened after the full-site audit

The audit scored 236 checks and flagged twelve settled trade-offs whose *premise*
had changed since they were taken — most often because the catalogue grew from 11
products to 67. Each was put back to the owner individually with what had changed.
A thirteenth (`FA-Q-07`) was a factual confirmation rather than a trade-off.

### D1 · The gallery gets filters, and stays on one page — `FA-I-08`

**Decision: add family filters. No pagination, no "load more".**

The original choice — one ungated list — was correct at 11 products. At 67 the
page measures **45.8 phone screens**, so a buyer looking for one jacket scrolls
past 66 other garments.

Filters were chosen over pagination because every garment stays in the HTML: a
crawler still sees all 67 on one URL, and the page still works with scripting
off. Pagination or a "load more" button would have traded that away for a faster
first paint the page does not need — it already paints in **720–724 ms** on a
throttled connection (`FA-L-61`).

**Guard:** a browser test asserts every published product is present in the DOM
on `/products` regardless of the active filter, and that the page renders its
full list with JavaScript disabled.

**Amended by D27 (2026-10-04):** the filters are gone; their addresses forward to the families'
own pages, and `/products` groups every garment under its family's heading. The reason above —
every garment in one document — still holds, and `apps/cms/e2e/oneListPerFamily.spec.ts` checks it
with scripting off.

### D2 · The 3D viewer stays the product detail page — `FA-I-07`

**Decision: no per-product page on the marketing site. Keep linking out to
`viewer.wear-run.help`.**

*Update 2026-09-28: the public site moved to `wear-run.com`. Garment pages are now `wear-run.com/products/<product>/<colour>`; `viewer.wear-run.help` forwards there for ever, because printed QR tags carry it.*

The viewer already is the detail page: it renders the garment in 3D, carries the
fabric, GSM, fit and customisation copy, and is the address printed on physical QR
tags. Duplicating it on the marketing site would mean two pages describing one
garment, which is worse for search engines than one, and two places for the copy
to drift.

What the audit correctly flagged was not the split but the *unsignalled* domain
change. That is treated as a defect and fixed (see `FA-N-09`, `FA-W-01`), not as a
reason to rebuild the page.

**Guard:** `apps/cms/src/publicSite.test.ts` asserts that the gallery's product links
resolve to the garment pages (`wear-run.com/products/…`, built from `GARMENT_PAGES`; a separate viewer host until 2026-09-28), and that every page building such a link renders the
caption once per link — **"Opens the 3D viewer ↗"**, the owner's wording of 2026-09-17.
`apps/cms/e2e/viewerCue.spec.ts` checks every such link on `/products` and `/`, in both
themes, the caption's contrast included. Until 2026-09-17 only the host was tested, so
the "marked as leaving the site" half of this guard existed here and nowhere else
(audit XS-09).

**Since polish D3b (2026-10-05) a product card's own caption shows when its ticket opens**
(the owner's X9: "the rest appears when the card opens"), and on a phone, whose sideways
ticket never opens, not at all (M1). Every link still carries the words in its accessible
name, so a screen reader hears them on every card either way, and `viewerCue.spec.ts`
measures each ticket's caption with the ticket open (closed, it is transparent).

### D3 · The contact page gets a form — `FA-I-06`

**Decision: add a form. Every submission is stored in the CMS first, then
emailed.**

Reversed from the audit's position. The audit scored "no form" an 8 and called it
defensible, on the grounds that a form with nowhere to send its contents is worse
than no form at all — that reasoning stands, and is why the delivery design is
part of this decision rather than an implementation detail.

**Store-then-notify, in that order.** The inquiry is written to the database
before any mail is attempted, so a mail outage costs a notification, never the
inquiry. This is the same discipline as
`apps/cms/CLAUDE.md`'s rule that a write is verified by reading it back rather
than by a status code.

Email and WhatsApp links stay. The form is an addition, not a replacement — a B2B
buyer who wants a record of what they sent still has one.

**Guard:** a test asserts the inquiry row exists after a submission whose mail
step is forced to fail.

**Amended 2026-10-01 (owner, visual audit VA-02): one step.** The two-step form with a
progress bar (2026-09-29) is replaced by one column with every field showing: name, email
and message first, then company, phone and files under "Optional details". Job title and
Subject left the form. After Send the form gives way to a confirmation that a reload clears
(VA-27). The rules above stand: store-then-notify, works with scripting off, email and
WhatsApp links kept. Guard: `apps/cms/e2e/inquiry.spec.ts`.

**Amended 2026-10-05 (owner, polish D7 with F10, X6 and MO5; answers Q15–Q17, Q43): the
owner's own layout.** Name + Job title, Company + Country, Email + Phone in pairs (side by
side wherever the form is 28rem wide, stacked on a phone), then Subject as six answers to tap
(the last, "Something else…", opens a box for the buyer's own words), Message, Files and Send.
Only Name, Email and Message must be filled, each with a red * that one line explains; the
word "optional" appears nowhere, which reverses W1's "Optional details" (the owner's choice:
three boxes to mark against six). One height for every box and button (48px). The country is
a box that suggests as you type and fills the phone's code; the files have a drop area, a
list with sizes and a × each, and the grey browser controls show only without scripting. The
box in use glows, a needed box rightly filled shows a tick, an early Send shakes the button
once, and the confirmation reads "Got it." under a tick that draws itself. Job title and
Subject are back on the page; the route never stopped accepting them (no migration). Guards:
`apps/cms/e2e/inquiry.spec.ts` and `apps/cms/e2e/inquiryLayout.spec.ts` (all three engines).

### D4 · The gallery grows to four columns above 1600px — `FA-E-04`

**Decision: a fourth column on wide screens. Nothing changes below 1600px.**

The three-column cap was deliberate and remains right for phones, tablets and
ordinary laptops. On a 1920px monitor it left the same three garments as a
1280px one, with empty space either side.

**Guard:** a layout test asserts three columns at 1280px and four at 1920px.

**Amended 2026-10-02 (owner, visual audit VA-42):** the fourth column now starts at **1440px**, so
the 40 garments fill ten rows of four on a 1440px screen instead of leaving one alone. 1280px keeps
three, so the guard above still holds; `apps/cms/src/productGridOrphans.test.ts` and
`apps/cms/e2e/productsGrid.spec.ts` check 1440px too.

**Amended 2026-10-04 (owner's polish plan, D1):** the page itself is wider, 1440px from a 1280px
screen and 1600px from 1920px (it was 1180px until 1600px), and a fifth column starts at **1920px**,
where five cards are about the width four have at 1440px. 1280px still has three, now wider; the
guard reads three at 1280px, four at 1440px and five at 1920px.

### D5 · The viewer wordmark becomes a link home — `FA-W-02`

**Decision: the company name in the viewer header links to `wear-run.help`.**

*Update 2026-09-28: the home address is now `wear-run.com`; `wear-run.help` forwards to it.*

Correct as plain text while there was nowhere to send anyone. There is about to
be. Someone who scans a QR tag on a garment currently reaches a page describing
that one garment with no route to the other 66.

**Guard:** a viewer browser test asserts the wordmark is an anchor pointing at the
site origin.

### D6 · The home page keeps its introduction first — `FA-I-18`

**Decision: section order is unchanged. The 3D pitch stays second.**

The audit argued the 3D viewer is the only real differentiator and should lead.
The owner's judgement is that for a manufacturer, credibility comes before
capability: a buyer needs to know who they are dealing with before being shown
what the workshop can do.

**Guard:** a test pins the section order, so a future "improvement" that reorders
the page has to argue with this record first.

**Amended by D23 (2026-09-29):** two sections were added and the 3D pitch is now third.
Credibility still leads.

### D7 · The footer's quiet band stays — `FA-B-03`

**Decision: keep the empty band (144–323px depending on width). Fix the
misalignment beside it.**

The space is from the approved footer design
([2026-09-05-site-footer-quiet-room.md](https://github.com/hateem2121/RUN-APPAREL-W.D/blob/bd384f3c0dc3df196047b1dd5e6d6b399bd3d4a1/docs/superpowers/plans/2026-09-05-site-footer-quiet-room.md)) and does its job.
The audit's real finding was next to it, not in it: the footer's left edge drifts
up to **370px** from the page's own left edge (`FA-D-01`). That is a bug and is
fixed; the space is not.

**Guard:** a test asserts the footer's content edge agrees with the page
container's at every audited width.

**Amended 2026-10-04 (owner's polish plan, X23 and F9):** the band stays; its range was measured
on a footer of one block. The facts gained "What we make" (four links, with every database) and
now run the column's width in up to five columns. Measured at 900px tall: with the test
database the band is 214, 208 and 126px at 768, 1024 and 1440px, so `e2e/footer.spec.ts` (DS-09)
holds it to 100–323px, a floor that still fails a band removed or squeezed to its 24px minimum.
With the live footer's five blocks the band was already at that 24px minimum at every width
before X23 (measured on wear-run.com: the slab 996–1,120px tall, past one screen), and with the
same values drawn into this build it is 24–59px, in a slab of 900–970px.

**Amended 2026-10-07 (D34):** the Company group reached five links with Press, and every footer
link is a 44px row, so the band lost 44px at every width: 170, 164 and 82px at 768, 1024 and
1440px with the test database. The floor in `e2e/footer.spec.ts` is now 48px, which still fails a
band removed or squeezed to its 24px minimum, and fails again if one more link joins the tallest
group.

**Amended 2026-12-17 (owner, visual audit of that day): not on an upright tablet.** As one full
1,024px screen the footer left a band of 208px live between "Reply within 24 hours" and the links.
From 768px wide in portrait the footer is now as tall as its content and the band is the 48px floor;
a computer, on its side, keeps the full-screen footer and the band as above
(`packages/ui/src/footer.css`; `e2e/footer.spec.ts` holds both).

**Not met from 2026-12-19 to 2026-12-24 (owner, 2026-12-24: "Links now, footer next").** Five
product-line links joined "What we make" that day (7 → 12), and from 1024px the live
footer outgrew one screen: 1,033, 998, 1,064 and 1,072px at 1024, 1279, 1440 and 1920px on a 900px
screen, the band at its 24px minimum. The test stayed green on a saved copy with 7 links; it now
takes the link groups from the build. The three video channels added on 24 Dec add 0px from 768px up
(132px on a phone), because "What we make" is the taller column. Once it is shorter, Elsewhere's
fourth row counts: with 7 links there it added 44px from 768 to 1079px.

**Met again, by the owner's choice from pictures (2026-12-24).** From 1024px "What we make" is two
columns read downwards, and the other groups fill the space beside it. With a mouse the links stand
32px apart; a touch screen keeps its 44px rows. No link, fact or group went. On a 900px screen the
footer is one screen from 1024 to 2560px in Chromium, Firefox and WebKit, on the website, its Russian
pages and the garment pages. The band there is 103px or more with a mouse and 56px or more with a
finger, Russian the least of both. The footer now also fits a window about 775 to 805px tall with a
mouse, where it needed 974 to 1,072px. Phones and tablets under 1024px are as they were. Turned down:
the same two columns with 44px rows everywhere. `e2e/footer.spec.ts` holds one screen again, for a
mouse and a finger, in English and Russian.

**What it cost.** About 80 bytes in the sheet every page waits for, one network packet more: on slow 3G
the home page's first paint went from 3,444 to 3,644ms in CI. The breadcrumbs and the factory photos' wipe
moved to the sheet their own pages load (`shared-article-parts.css`), and it was 3,436ms again on this
Mac. The sheet is 22,085 bytes; at 22,132 (D64) the next packet had started.

### D8 · The marketing site gets the viewer's entrance animations — `FA-H-11`

**Decision: add matching fade-ins, using the existing motion tokens.**

The two surfaces are one company and currently feel like two: the viewer reveals
its content gently, the site snaps it into place. The site's stillness was never a
recorded decision — it was simply never built.

Constraint: the existing tokens only. No new durations, no new easings, and
completely disabled under `prefers-reduced-motion`, which the viewer already
honours in full (`FA-H-07`, `FA-H-25`).

**Guard:** the existing reduced-motion tests are extended to the site's reveals,
with a negative control.

**Amended by D26 (2026-09-29):** one new duration, `--showpiece`, for three showpiece motions.

### D9 · Two-finger pan becomes zoom-proportional — `FA-H-29`

**Decision: 1:1 when zoomed out, damped when zoomed in.**

The constant damping was introduced for a real reason — at 1:1, a zoomed-in print
could be panned out of reach — and the audit measured its cost: a **120pt finger
movement moves the garment 37pt**, which breaks the sense of direct manipulation.

Scaling the gain with the zoom level gets both: direct at the default view, still
reachable at maximum zoom.

⚠️ **This must be measured on a real device, not an emulator.** The audit's own
touch findings were only trustworthy because they came from a real phone.

**Guard:** a test asserting the pan gain at both zoom extremes, with a negative
control at the constant-gain value.

### D10 · Structured data stays price-free, and says so — `FA-N-10`

**Decision: no `price` in the product structured data. Declare made-to-order and
quote-on-request explicitly.**

Every garment is made to order and quoted per inquiry, so there is no price to
publish, and inventing one to satisfy a search engine is not an option. The
correct expression of "price on application" is a declared availability and
business function rather than a number.

**Guard:** since D38 (2026-10-11), `apps/viewer/worker/preview.test.ts` → "no product
label for crawlers (D38)": no key containing `price` may reach any structured-data
block a garment page carries. Until D38 the same file asserted the offer said
`MadeToOrder`, and — separately — that the WHOLE serialised block matched neither
`"price…": <digit>` nor `"priceCurrency"` nor `"priceSpecification"`. The second
assertion was the one that mattered: the failure worth guarding is a number
appearing beside a garment in a search result that nobody chose, and it could
arrive as `price`, `lowPrice`, `highPrice` or one level down inside a
`priceSpecification` a later edit adds. Checking one property would pass while any
of the others shipped, which is why D38's test matches every key containing
`price`. Negative control observed: with `price: '49.99'` injected, the old test
failed and named the block.

⚠️ **The second sentence of this decision went unimplemented for a day, and the
code argued the opposite in prose.** `buildProductJsonLd` carried "NO `offers`,
DELIBERATELY", and its test asserted `offers` was *undefined*. That was a
defensible reading of the same decision — Google's Product docs want a price, and
a fabricated one on 55 public URLs is worse than a rich result you do not get —
but it is not what D10 says. Put to the owner again on 2026-09-07 with the price
risk stated plainly, and the answer was unchanged: declare made-to-order, no
numbers. Implemented that day.

**Amended by D38 (2026-10-11):** the made-to-order offer and the product label are gone,
because Google reads neither without a price. The no-price rule stands and keeps its guard.

### D11 · Two sitemaps stay, and point at each other — `FA-N-13`

**Decision: keep one sitemap per host. Cross-reference them.**

The marketing site and the viewer are genuinely two different origins, and a
sitemap listing URLs on another host is the thing search engines warn about.
The audit's concern was that the arrangement looks accidental — so each will
reference the other, and both will be registered in Search Console.

**Guard:** the existing sitemap test is extended to assert the cross-reference.

### D12 · `Stage.tsx` is not split — `FA-T-03`

**Decision: leave the file at its current size.**

1,491 lines (1,634 on 2026-10-24), roughly half of them comments recording incidents that each cost a
session. The file drives the live 3D garment on every QR scan. Splitting it trades
a real risk to a working production surface for a tidiness gain no visitor sees,
and the comments are load-bearing: the root `CLAUDE.md` explicitly records that
several traps in this repo are only discoverable from them.

**Guard:** none needed — this is a decision not to act. Recorded so the next
session does not re-litigate it.

### D13 · `partner@wear-run.com` is the correct address — `FA-Q-07`

**Confirmed, not decided.** The audit could not score this because it could not
tell whether the `.com`/`.help` split was intentional.

Measured 2026-09-07: **both** `wear-run.com` and `wear-run.help` carry live
Hostinger MX records (`mx1.hostinger.com`, `mx2.hostinger.com`) and the same SPF
record. The mail domain and the web domain differ on purpose.

**Guard:** a test asserts the address is identical everywhere it appears — the
site footer, the viewer's enquiry links, the shared defaults and the CMS setting —
so the two domains cannot drift apart in one place only.

**Amended by D37 (2026-10-11):** the site shows inquiry@wear-run.com now, an alias of team@;
partner@ is shown nowhere.

### D14 · "EST. LINEAGE 1889" is reworded, not removed — `FA-I-12`

**Owner's statement, 2026-09-07:** *"Our family start manufacturing and exporting
back in 1889. Since then we have been doing the same."*

The claim is stronger than the wording conveyed. "EST. LINEAGE 1889" could be read
as the company's founding date, which would be wrong and is the kind of thing a
serious buyer checks. The fact — an unbroken family manufacturing and export trade
since 1889 — is unambiguous and worth stating plainly.

**Guard:** the copy is a CMS-editable field, so the guard is this record rather
than a test.

---

## 2026-09-07, later — three more, after the fixes were visible

### D15 · The vertical rhythm becomes 10 / 16 / 24 — `FA-B-02`, `FA-B-72`

**Decision: tighten the headline-to-lede gap from 22px to 16px.**

The page's three vertical relationships measured **0 / 22 / 24** — eyebrow to headline,
headline to lede, lede to actions. The 0 was a defect and was fixed separately (now 10).
The other two are 2px apart, which no reader can distinguish, so a page needing three
levels of relationship had one gap and one collision.

22px had a defensible provenance — a 1.3× measure against 17px body type — but provenance
is not perceptibility. All three values are already on the twelve-step allowlist, so
`docs/DESIGN.md`'s locked scale is untouched and no thirteenth step is invented.

This supersedes the deferred `FA-B-73`, which asked whether the scale needed a new step.
It does not.

### D16 · The 3D page's floating pills stay — `FA-R-51`

**Decision: leave them, and record what the research says. Nothing to change.**

The audit found "two floating pills on top of the garment". Researched against current
guidance and then checked against the code, that description turns out to cover two
different things:

- **The interaction hint** ("DRAG TO ROTATE · PINCH TO ZOOM") is *transient*. It is
  once-per-visit, dismissed on the first real interaction, and
  `apps/viewer/e2e/motion-and-layout.spec.ts` already asserts that **it stays gone** —
  "a cue that returns punishes the buyer comparing five colourways".
- **The camera pill** (FRONT / BACK / SIDE) is a control, not a hint, and is persistent
  by necessity.

So one pill is permanent, not two — and the moment the audit measured is the one moment
the hint is *supposed* to be there. Current guidance for 3D commerce viewers is explicit
that a viewer with no visible affordance "often functions as an unusually heavy static
image", and that progressive disclosure should retire the hint once the visitor engages.
That is exactly what this already does. The icon paired with the word "Pinch" follows
Baymard's gesture research, for a catalogue sold outside the English-speaking world.

Every alternative placement was examined and each collides with something else;
`apps/viewer/src/styles/page.css` records the bottom-left corner being clipped by the hint
on a real iPhone. **Do not move these without a real device in hand.**

### D17 · Empty product families keep their filter, showing zero — `FA-I-03`

**Decision: leave Teamwear & Uniforms, Casual Wear and Sports Accessories in the gallery
filter with a count of 0.**

They are part of what the company makes, and the home page advertises five families —
hiding three would mean a visitor reads five and is offered three, which looks like a
fault. The count is honest, the chip is dashed rather than dimmed (dimming failed contrast
at 2.19:1), and clicking one gives a designed message offering to send what exists.

It resolves itself as references are built; nothing needs doing again.

**Amended by D27 (2026-10-04):** the chips jump to groups on the page instead of filtering it; an
empty family keeps its dashed chip and its 0, and its group carries the message.

---

### D18 · Camera momentum stays declined — `FA-H-22`, `FA-H-51`

**Decision: no momentum. Confirmed 2026-09-07, first taken 2026-08-21.**

A flick that keeps the garment spinning after the finger leaves. It was put to the owner
on 2026-08-21 alongside the Lenis glide and **declined then**; the full-site audit raised
it again as two separate findings because **that decision was never written down anywhere
a later session would find it.** That omission is the reason it resurfaced, and this entry
exists to stop a third pass.

The case against acting is not only the earlier decision. Momentum on a 3D camera has to
be tuned on a real device — an emulator's synthetic flick has no relationship to a thumb —
and the camera already comes to rest **437.9 ms** after a release (measured 2026-09-07,
`apps/viewer/e2e/camera-settle.spec.ts`, over 285 frames with the camera travelling 92.6°).
That is responsive rather than sluggish, which is the complaint momentum would answer.

**Guard:** none. This is a decision not to act, and the record is the point.

### D19 · AI crawlers are welcomed by name, and no reuse rights are granted — `FA-N-17`

**Decision: name them, allow them, and leave the training question to the owner.
2026-09-07.**

`robots.txt` said nothing about AI crawlers, so "are we open to them?" had no answer on
the site — and on this domain that question already has a history. Cloudflare's managed
robots.txt was prepending nine `Disallow` lines and a `Content-Signal: ai-train=no` to the
served file until the owner turned that feature off on 2026-09-04, so reading the file in
the repo told you nothing about what a crawler actually received.

Twenty-four AI crawlers (27 by 2026-10-24) are now named explicitly, with the same `Allow: /` and the same
two refusals as everyone else. The policy has not changed; it is now legible in the served
file rather than inferred from a wildcard.

**What was deliberately NOT done: a `Content-Signal` line.** Cloudflare's policy expresses
reuse preferences as `search=`, `ai-input=` and `ai-train=`. `ai-train` grants or refuses
permission to train models on this company's product photography and copy, which is a
business decision and not a developer's to make in a config file — and it is exactly the
line the owner removed three days earlier by turning the managed file off. Google and Bing
ignore the field in any case; its value is as a stated preference with possible future
legal weight, which is another reason it should be the owner's words. It is on
`docs/OWNER-CHECKLIST.md` §9 as a one-line yes/no. Omitting a signal is defined by the
policy as expressing no preference, which is the honest state today.

**Guard:** `apps/cms/src/lib/robotsTxt.test.ts` asserts every group — wildcard and named
— carries the same `Disallow` list, because a named group REPLACES the wildcard group for
that agent rather than adding to it. (It lived at `app/robots.test.ts` until D20 turned
`/robots.txt` into a route handler; the citation gate caught the move, which is what it
is for.) A tidy edit that
writes `User-Agent: GPTBot` + `Allow: /` and stops there hands every AI crawler the admin
panel while making the file read more welcoming than before.
`apps/cms/e2e/findability.spec.ts` re-checks it on the served file.

### D20 · AI may read and answer, but not train — `FA-N-17`

**Decision: `Content-Signal: search=yes, ai-input=yes, ai-train=no`. Owner, 2026-09-07.**

Asked as one question with the consequence of each answer stated. The owner refused
training on the company's photography and copy and put the objection on the record.

- `search=yes` — be findable. The point of the site.
- `ai-input=yes` — let an answer engine quote the real capacity figures to a buyer who
  asks, with a link back. This is what "make the site readable to AI" (D19) was for.
- `ai-train=no` — the objection.

⚠️ **It is a stated preference, not a block, and the owner chose it on that basis.**
Google and Bing ignore the field; a badly-behaved scraper ignores everything. What it does
is put a reservation of rights in machine-readable form, which carries weight in the EU.

**And the stronger move WAS then taken — same day, on evidence.** The owner asked what
best practice was rather than choosing from options, so it was researched and recommended:
`Disallow: /` for the five training-only crawlers — GPTBot, Google-Extended,
Applebot-Extended, CCBot, Bytespider — while every crawler that reads in order to ANSWER
stays welcome.

⚠️ **It costs nothing a buyer would notice, and that is measured rather than assumed.**
Blocking GPTBot has no measurable effect on ChatGPT citations, because `OAI-SearchBot` is
what produces them and the two are independent access decisions
(https://cloro.dev/research/ai-crawler-blocks/). Blocking `Google-Extended` affects neither
Search ranking nor AI Overviews eligibility, both of which run off Googlebot
(https://aicrawlercheck.com/blog/google-extended-vs-googlebot). Every one of the five has a
sibling that stays allowed.

⚠️ **`ClaudeBot` is deliberately NOT on the refused list.** It is plausibly a training
crawler by the same pattern, and that could not be established to the standard the five
above meet. An over-block costs a lead and is invisible.

⚠️ **The refused group carries NO `Allow:` line.** Most crawlers resolve a conflict by
longest match, and `Allow: /` ties exactly with `Disallow: /` — so adding one "for
consistency" with the other two groups quietly re-opens the crawl while the file still
reads as a refusal. Asserted in both the unit and the browser test.

The `Content-Signal` stays on the refused group too: the refusal and the reason are not
the same statement, and a crawler that ignores the `Disallow` should still meet the
objection.

**This forced a mechanism change.** Next's `robots.ts` convention emits only
`User-agent`, `Allow`, `Disallow`, `Sitemap` and `Host` — there is no representation for
`Content-Signal` and no escape hatch. `/robots.txt` is now a route handler over
`src/lib/robotsTxt.ts`, and the old `app/robots.ts` is **deleted**: both answer the same
URL, and leaving it would make which one wins a property of Next's internals.

**Guard:** `src/lib/robotsTxt.test.ts` parses the served text into groups the way a
crawler does — on blank lines, since a run of consecutive `User-agent` lines is ONE group
per RFC 9309 — and asserts every group carries the signal AND the disallows. That is the
failure worth guarding: a named group REPLACES the wildcard group, so a `Content-Signal`
written only in `*` never reaches the AI crawlers it is addressed to, while the file still
parses and still allows everything it should. Control observed: dropping it from the named
group alone fails exactly one assertion.

**Widened 2026-09-11, owner decision: eight crawlers, on both hosts.** `ClaudeBot`,
`meta-externalagent` and `Amazonbot` joined the five above. Each is documented by its
operator as a training crawler with a separate sibling that answers, and the siblings stay
welcome: `Claude-SearchBot` and `Claude-User`, `meta-externalfetcher`, and `Amzn-SearchBot`
and `Amzn-User`. So the rule above still costs nothing a buyer would notice (checked
2026-09-16). The viewer host serves the same refusal and the same `Content-Signal` from
`apps/viewer/public/robots.txt`, names the site's sitemap as well as its own, and
`apps/cms/src/viewerRobots.test.ts` fails if the two hosts drift.

**Narrowed 2026-12-06, owner decision: seven.** `Google-Extended` left the refused list,
because it does more than train. See D54.
**Added 2026-12-09, owner decision: the shared training token.** See D56.

### D21 · HSTS preload stays off — `FA-O-04`

**Decision: do not submit. Owner confirmed 2026-09-07, on my advice.**

The site already sends `max-age=63072000; includeSubDomains`. Preloading would put
`wear-run.help` on a list shipped inside Chrome, Firefox and Safari, so a browser refuses
plain HTTP before it has ever visited — protecting only the very first request a
brand-new visitor makes.

Against that: it is a one-way door. Removal takes months and ships in browser releases,
and for the whole time **every** subdomain must serve valid HTTPS — `media.`, `viewer.`,
`cms.` and anything added later. A misconfigured subdomain becomes unreachable rather than
merely insecure.

⚠️ **The header already says `preload` and that token is NOT on the wire.** Measured live
2026-09-07: `cms.wear-run.help` answers `max-age=63072000; includeSubDomains`, no
`preload`. Cloudflare owns this header at the edge and its switch is off. The declaration
in `next.config.mjs` is kept because the value and the intent are right; what would be
wrong is reading that line as evidence the site is preload-eligible. It is not, and will
not be until someone turns the Cloudflare switch on AND submits the domain.

**Guard:** none, and that is correct — this is a decision not to act on a setting that
lives outside the repository. `docs/OWNER-CHECKLIST.md` §8 carries it.

### D22 · The site smooth-scrolls like the viewer — `FA-F-06`, `XS-06`, `OI-2`

**Decision: one site, one feel. Owner's decision 5, approved with the fix plan on
2026-09-16; built 2026-09-25.** This REVERSES the 2026-08-21 and 2026-09-07 records that the
marketing site scrolls natively and Lenis is the viewer's alone.

The site now runs the viewer's smooth scroll: the same Lenis version, the same 1.1 s
ease-out glide and the same trusted-wheel predicate (`apps/cms/src/components/site/SmoothScroll.tsx`).
What made the old decision right still holds as guards, each proven by a planted fault in
`apps/cms/e2e/smoothScroll.spec.ts`: automation and reduced motion never load it; a wheel
event no person rolled is refused; touch stays the browser's own; End, Home and PageDown
stay the keyboard's; Back, Reload and the back-forward cache return to the same place.

⚠️ **Two bugs the viewer's version never showed, found by that spec on the first run.**
Lenis ignores native scrolling while it glides and writes its own position every frame, so
End pressed mid-glide was pulled back up, and a link clicked mid-glide left the NEW page at
the old page's target (Next put it at the top, the next frame put it back). The site's
version ends a glide at the moment of intent: a pointer press, a scrolling key, Back/Forward.

**Guard:** `apps/cms/src/auditGuards.test.ts` (FA-F-06 / XS-06: one file, dynamic import,
the viewer's version and duration, the predicate, no `scroll-behavior: smooth`) and the
browser spec above.

## 2026-09-29 — the owner's ten-point review of the home and contact pages

### D23 · The home page tells who, what, how, then proves it — amends D6

**Decision: hero → №01 Who we are → №02 What we make → №03 3D → №04 How an order works →
№05 The numbers → №06 Inside the factory → №07 Talk to us.** The owner asked for the page to
say who the company is, what it does and how an order runs, and delegated the order to the
research ("you decide according to the latest studies").

The research, in short: B2B visitors judge credibility first and fast
(https://www.kalungi.com/blog/your-homepage-is-a-trust-machine); a guide earns the right to
propose a plan by showing authority, then a short plan makes starting feel safe, then the
call to action (StoryBrand, https://www.impactplus.com/blog/what-is-the-storybrand-framework);
and 67% of B2B buyers prefer to research without a salesperson, so the page must answer "what
happens if I contact you?" on its own (Gartner, March 2026,
https://www.gartner.com/en/newsroom/press-releases/2026-03-09-gartner-sales-survey-finds-67-percent-of-b2b-buyers-prefer-a-rep-free-experience).
D6's point — credibility before capability — is kept; the 3D pitch moves from second to third.

Every section now carries its own media (the owner: "each section must also have their media"):
the hero is the stitching floor, №01 the building and its roof, №02 a real product per family,
№04 one factory photo per phase, and №06 keeps the full gallery.

The timeline says only what the owner confirmed for EVERY order: a free quote, the sample fee
credited back against bulk, and nothing into bulk before the buyer signs off the sample. No 3D
promise, no shipping regions, no fixed shipment window ("days may vary order to order").

**Guard:** `apps/cms/e2e/composition.spec.ts` (LA-01) pins №01–№07;
`apps/cms/src/lib/orderProcess.test.ts` refuses an unconfirmed promise.

**Amended 2026-10-02 (owner's choice, visual audit VA-29 with VA-34): one photo for every step,
and no factory strip.** №04 gives each of its eight steps its own photo, all cut to one square,
the words on the left and the photo on the right (above the words on a phone). The four phases,
the You / We markers and the drawn line stay. Every room the "Inside the factory" strip showed
was then pictured above it, so the strip (№06) and its lightbox were removed and "Talk to us"
became №06: the order is now №01–№06, and each of the ten photos is on the page once (№01 the
building and its roof, №04 the other eight). Steps 2 and 8 have no photo of their own subject, so
the testing lab and the tagging table stand in; the owner chose them. LA-01 now pins №01–№06.
**Guard:** `apps/cms/src/orderTimelinePhotos.test.ts` and `apps/cms/e2e/orderTimeline.spec.ts`.

**Amended 2026-10-05 (polish D4, the owner's answers Q14 and Q41 of 2026-10-03): stacking photo
cards, and one set of steps.** №04's eight steps are photo cards that stack as the page scrolls
(style B of the two the report showed): each step's own photo behind its words under the photo
hero's wash, with the stage and "You" or "We" on every card. The drawn line, the phase sub-lists
and the square frames went with the timeline. From 900px the heading stays beside the cards. The
order guide draws the same cards from `orderProcess.ts`, in place of the eight it had typed with
slightly different names (X21: the home page, the guide and the buyer pages had told the order
three ways; the buyer pages' own list went with polish S4). With motion allowed the cards stop
8px apart and the covered one sinks and darkens on a scroll timeline; Firefox stacks them without
the sink, and reduced motion, short screens and paper get a plain list. **Guard:** the same two
files, rewritten for the cards (`orderTimeline.spec.ts` runs in three engines).

**Amended 2026-10-16 (D40): №06 "Talk to us" merged into №05, so the home page runs hero →
№01 … №05 and ends on the works and their one ask.** **Guard:** the same LA-01 test, now №01–№05.

### D24 · The home page's garment turns in real 3D — reverses the 2026-09-07 still

**Decision: live 3D on scroll. Owner, 2026-09-29.** The owner asked for "more innovative and
creative ways to showcase that our products are truly 3D" and chose, of three options, the
model loading as the section nears the screen, turning slowly, draggable.

What made the still right on 2026-09-07 is kept as guards rather than discarded: nothing is
downloaded on the first screen (the model loads only within a screen of view); a data-saving
or 2G connection gets a "Turn it in 3D" button instead of a download; and the poster is still
what the server sends, so no JavaScript, no WebGL or a failed model leaves exactly the page of
2026-09-07.

⚠️ **It renders with the viewer's own print fixes, by exact copy.** The adaptive near plane
and the decal depth bias live in the viewer; an app may not import another's code, and moving
them to `packages/shared` would have dropped the viewer below its 58% coverage floor (58.68%
measured). `apps/cms/src/lib/render/viewerParity.test.ts` fails if either copy differs from
the viewer's file by one character, or if the lighting drifts.

**Guard:** `apps/cms/e2e/liveGarment.spec.ts` (a failed model keeps the picture; nothing loads
before the section is near; nothing loads on a data-saving connection until asked).

**Amended by polish D2 (2026-10-05): the section is a showcase.** The garment's column was 22rem
beside two lines and a button ("short words, tall picture", the polish report's D2). Now the
garment takes half the row, never wider than 64% of the screen's height, so its 4:5 frame fits a
laptop's screen; beside it, level with it, the words gain three points (turn it, zoom into the
print on its 3D page, share a colour's own link) and colour dots. A dot switches the live model to
that colour's variant inside the one GLB, the still under it, and the link, so a click lands on the
colour on show (`ProofShowcase.tsx`). New words for the owner's end-of-build approval.
**Guard:** `apps/cms/e2e/proofShowcase.spec.ts` (the size at four screens, the halves level, the
points, the dots without WebGL, axe in both themes) and `liveGarment.spec.ts` (a dot switches the
real model's variant).

### D25 · The footer shows the certification bodies' real logos — amends the 2026-09-16 ruling

> **Restored 2026-11-10 by the owner: all five marks are drawn again** (Sedex, SMETA, ISO 9001,
> OEKO-TEX, GRS; GOTS stays off). Asked with the rules below stated in the option itself ("Put all
> logos back … against the schemes' published rules"), the owner chose to put them back. The
> removal (#324) was undone file for file; the text beside each mark still names its real holder,
> and `packages/shared/src/standardsLogos.ts` records the rules and this choice beside the list.

> **Superseded 2026-11-05 (itself reversed 2026-11-10, above): no body's logo is drawn any more.** On the owner's go-ahead ("You do
> everything": check each scheme's own logo rules and remove any mark they forbid), each scheme's
> rule was read at its source that night. Every one gives the right to its mark to the
> organisation that holds the certificate or membership, and RUN APPAREL holds none in its own
> name: ISO forbids its logo "in connection with certification" (iso.org/certification.html);
> OEKO-TEX's logo is for certificate holders (Labelling Guide → Logo usage); Textile Exchange
> prohibits any Standard logo "without prior authorization" (TE-301 V1.3); Sedex's artwork is for
> members promoting their own membership (sedex.com/ambassador-toolkit), and DURUS INDUSTRIES is
> the member; SMETA, the least certain, is Sedex's audit brand under the same terms. GOTS left on
> 2026-11-04. The entries' TEXT stays, naming each holder; `STANDARDS_LOGOS` is empty and
> `apps/cms/src/lib/standardsLogos.test.ts` refuses all six coming back. The SME Climate Hub badge
> stays: that commitment is the company's own. What follows is the history.

**Decision: the footer draws the logos of the bodies its "Standards" entries name, in ONE row
of small marks under the facts, each body once; every entry keeps its text line. Owner,
2026-09-29**, after being told the marks' usage rules: GOTS, OEKO-TEX and Textile
Exchange each reserve the right to act on misuse of their marks; SMETA is an audit method, not
a certificate. That is why the heading stays "Standards" and every entry keeps its qualifier
text ("Parent: …", "Suppliers: …") — the picture says which body, the words say who holds it.

The artwork is the owner's own vector files, converted to plain SVG paths and trimmed to the
mark (`apps/cms/public/standards/`, 3.7–22.6 KB each; `packages/shared/src/standardsLogos.ts`
records each one's source file — in the shared package since 2026-10-02, when the garment pages
took the same footer, VA-31). Six marks, and only these:

- **Parent (DURUS INDUSTRIES):** Sedex, SMETA.
- **Suppliers:** ISO 9001, OEKO-TEX STANDARD 100, GOTS, GRS. amfori BSCI stays in the text only.
  (ISO 9001 was first recorded as the parent's; the owner corrected it the same evening and
  chose to keep the badge.)

**One row, not marks under each entry (owner, the same evening).** The first build drew each
entry's marks under its line; with the production entries that grew the footer slab from one
screen (900 px) to 1,173 px at 768 px wide, and centred the first two entries. One row of
28 px marks adds a single line.

Three of the owner's choices are rulings, not oversights:

- **ISO 9001 only.** The owner's file is a combined badge (9001 beside 22000); the 22000 half
  is not in the repository, and "ISO 22000" in an entry draws nothing.
- **SECP is text only.** It is a regulator, and its emblem beside a supplier list would read as
  an endorsement.
- **amfori BSCI is text only for now.** The only file on hand was the older mark (before the
  body became amfori), reading "Business Social Compliance Initiative" beside text that says
  "amfori BSCI"; the logo returns when the owner sends a current amfori file.

The folder holds other marks (ISO 22000, Made in Green, RCS/OCS, sgi). The company does not
claim them and none has a record. An entry that names no body draws no picture, and a word that
merely contains a body's name ("GRSX") does not count.

⚠️ **The chip is paper in BOTH themes.** The footer slab is ink in light mode and `--raised` in
dark, so the dark-on-transparent marks need a paper chip in each, not only in dark mode.

**Guard:** `apps/cms/src/lib/standardsLogos.test.ts` (whole words, order, no duplicates, no
22000, no SECP, no BSCI, each body once across entries, every file present at its recorded
size) and `SiteFooter.test.ts` (text kept, one row of marks after the blocks, images lazy with
a reserved size, no picture for an entry naming no body).

### D26 · One slower "showpiece" speed for three motions — amends D8

**Decision: `--showpiece: 1400ms` in `packages/ui/src/tokens.css`, used ONLY by the №05
count-up, the order timeline's draw and the contact globe's arcs. Owner, 2026-09-29.** D8 allowed
the existing tokens only, and the slowest, `--slow`, is a UI transition: a figure rolling to
100,000 or a line drawing down four phases at that speed reads as a flicker, not a flourish.
One named duration keeps the three in step and keeps "no new durations" true everywhere else.

What D8 guarded is unchanged: every one of the three is off under
`prefers-reduced-motion: reduce` (the final figure, the full line and a still globe are what
the server sends), and none animates text opacity.

**Guard:** `apps/viewer/src/styles/tokens.test.ts` (the token is documented in `docs/DESIGN.md`)
and `apps/cms/e2e/motion.spec.ts` (reduced motion shows the final state at once, with a
negative control).

**Amended 2026-10-05 (polish D4):** the order timeline's drawn line went with the timeline (D23's
amendment of that date), so two motions use `--showpiece`: the count-up and the globe's arcs.

**Amended 2026-10-16 (D40):** a third use, the №05 map pin's breathing ring, a loop like the 3D
button's glow (base.css `.btn--action-glow`), by scale and fade alone and off under reduced motion
(`e2e/worksSlab.spec.ts`).

## 2026-10-04 — the polish audit: one page per job

### D27 · A family has one list: its own page — amends D1 and D17

**Decision: the four buyer pages are the ONLY lists of their families' garments. `/products` shows
every garment under its family's heading, which opens that page; the old filter addresses
(`/products?family=…`) forward to it permanently; and the buyer pages stop copying the home page.
Owner, 2026-10-04 (Q24, Q25, Q26, Q28); built 2026-10-05.**

A family's garments were listed twice — on its buyer page and on its filtered gallery — and the two
pages linked to each other (visual audit VA-33). Two addresses for one list compete with each other
in search (Google, "Consolidate duplicate URLs", 10 July 2026), and a buyer could not tell which
was the family's page. The buyer pages keep their addresses, which Google already shows.

- **D1's reason holds.** Every garment is still in `/products`' HTML, grouped by family, so a
  crawler sees the whole catalogue at one URL and the page works with scripting off. The filter
  chips became a jump bar: plain links to the groups on the same page (Q28).
- **D17 now reads:** a family with no garments keeps its chip, dashed, with its count of 0, and its
  group on the page says so in its own words. Sports Accessories, which has no page, shows
  "[ soon ]" and "Ask what we make →" to Contact (Q21), and so does its home-page card, which
  opens Contact (polish F8, 2026-10-05). Both say it only while the family has neither a page nor
  a garment.
- **The old addresses forward** with Next's permanent redirect (308, which Google treats as a 301,
  "Redirects and Google Search", updated 14 April 2026): a family with a page to the page, Sports
  Accessories to its group, anything else to `/products`.
- **The buyer pages copy nothing:** no numbers, no factory photos, and none of their own five order
  steps (the third telling of the order process, audit X21). They link the order guide instead.
- **Everything that linked a family links its one list:** the home page's family cards (but the
  "[ soon ]" one, above), the footer's "What we make", the garment pages' trail and their "See all
  … in 3D", and `/llms.txt`.

**Guard:** `apps/cms/src/oneListPerFamily.test.ts` (every family link and forward, no `?family=`
link anywhere in the site's source with a planted-link control, no copied section on a buyer page)
and `apps/cms/e2e/oneListPerFamily.spec.ts` (each old address answers 308 to the right place, each
heading opens its family's page, every garment is in the page with scripting off, a chip lands its
group below the bar).

## 2026-10-05 — the polish build: a motion, and the colour names

### D28 · A product card's picture grows into the garment page — polish MO3

**Decision: tapping a product card grows its picture from the card to the whole screen while the
garment page's loading screen fades in over it. Owner's choice, 2026-10-05: "grow into the loading
screen".** The garment page always opens on that full-screen loading screen (`apps/viewer/index.html`,
RO-08), so the 3D window is not there yet to grow into; the loading screen then wipes away to the
garment as it always has.

It is a cross-document view transition, which has costs worth knowing before anyone touches it:

- **Both pages opt in, under `prefers-reduced-motion: no-preference`, and the opt-in covers every
  navigation.** So the website names ONLY the tapped card's picture (`CardOpening.tsx`) and skips the
  transition for every other link, and the garment page skips it on every link out
  (`apps/viewer/src/lib/pageTransition.ts`). Any other link just loads the next page, as before.
- **The garment page's opt-in is inline in `index.html`.** From `page.css` Chromium turned every
  arrival down (0 of 3, measured 2026-10-05); inline it paired the card's picture with the loading
  screen 3 of 3. Its note there is one line: a 1,066-byte note moved the slow-3G first paint from
  2,280 ms to 2,420 ms (median of 5) against `e2e/firstPaint.spec.ts`'s 2,400 ms ceiling, while the
  opt-in itself cost nothing.
- **Two elements with one name cancel the whole transition**, so the name `garment-opening` is
  never written in the website's stylesheet.

**Fallbacks:** reduced motion gets no transition at all; Firefox has no cross-document transitions
yet (5 Oct 2026) and simply loads the page, as it did before. Chrome, Edge and Safari 18.2+ get it.

**Guard:** `apps/cms/src/lib/cardOpening.test.ts` (both pages opt in under the reduced-motion guard,
one shared name, none in the website's stylesheet), `apps/cms/e2e/motion.spec.ts` (a card tap lets
the transition go, any other link cancels it, reduced motion offers none) and
`apps/viewer/e2e/page-transition.spec.ts` (the card's picture pairs with the loading screen, leaving
a garment page stays instant). The first two record a negative control run both ways. The motion is
described in `docs/DESIGN.md`, section 5.

### D29 · The live colours are renamed in their category's style; the addresses stay — polish N1, N2

**Decision: the 200 colourways on the 40 published garments were given new display names, in the
style the owner chose for each category. Owner's answer Q38; the owner approved all 200 new names
on 5 Oct 2026.** Q38 set each category's style: sport words for Teamwear, performance words for
Sportswear, nature words for Outerwear and easy fashion words for Casual Wear
(`packages/shared/src/colourNames.ts`; `.claude/rules/products-and-colours.md`).

- **Written to the live CMS on 5 Oct 2026**, as display names on the 40 published garments (200
  colourways), each read back after the write. A nightly-backup run was taken first.
- **No address changed and no row was reordered.** Every colourway slug (the web-address word
  printed on QR tags) is unchanged, and so is the row order that decides the default colourway.
- **The hidden photo descriptions (`altText`, "<garment> in <colour>") were updated to the new
  names, at the owner's choice.**
- **A new garment arrives named in its category's style** (polish N2), from the same table, so it
  stays in step with the live ones.
- **Renamed again the same evening, so every name says its colour.** The owner: "the current names
  do not give a hint of what the garment is". Owner's choice: a themed word plus a colour word
  ("Pennant" became "Claret Red", "Varsity" "Varsity Navy"), keeping each category's own style
  and every name that already paints its colour ("Ice Rink", "Tennis Ball", "Strawberry"). The
  owner approved the whole second list on 5 Oct 2026: 103 of the table's 216 names changed, and 127
  of the 200 live colourways. Written the same way as the first, after a fresh backup run, each
  garment read back; still no slug sent and no row moved.

**Guard:** `packages/shared/src/colourNames.test.ts` (a name is unique inside its category, at most
12 characters, never a plain word such as "Pink") and `tools/asset-pipeline/src/colour-name.test.ts`
(fails if the namer gains a colour the table has no name for).

## 2026-10-07 — the company pages: policies, careers and community

### D30 · Policies, careers and community are pages in code, every word approved by the owner

**Decision: a policies hub at `/policies` with seven policy pages, plus `/careers` and
`/community`, written in code (not the CMS). The words were drafted from the owner's answers and
the owner approved every page on 7 Oct 2026, with changes.** Only the Journal (a later phase) goes
in the CMS; pages that state the company's commitments change rarely and are reviewed like code.

- **Addresses use the guides' "-and-" style**, so the vaccine page is
  `/policies/health-and-vaccination`. The words live in `apps/cms/src/lib/policies.ts` and
  `apps/cms/src/lib/companyPages.ts`.
- **The anti-harassment policy is held back on purpose**, until the complaints committee it
  describes exists (owner, 7 Oct 2026). It is absent from the hub, the sitemap and the footer, not
  a page saying "coming soon".
- **The careers page's words never type an email address.** Its "Write to us at" line names
  the applications inbox from one constant in code since Phase 2 (D32).
- **The company's structured data names its parent company** (`parentOrganization`), and still
  carries no `Product` schema (`apps/cms/src/lib/structuredData.ts` says why).
- **No new header-menu items**; the header stays as the owner approved it. The footer carries the
  new pages (D31).

**Guard:** `apps/cms/src/lib/siteFacts.test.ts` refuses the claims the owner has ruled out in any
new page's words; `policies.test.ts`, `companyPages.test.ts` and `apps/cms/src/newPagesWiring.test.ts`
fail when a page is missing from any list a public page must be in (the RUNBOOK section "The
company pages, FAQ and glossary").

### D31 · The footer gains a "Company" group; its layout was approved with the real footer facts

**Decision: a "Company" group (Careers, Community, Policies) after "What we make", on the website
and on the garment pages alike. The owner approved it on 7 Oct 2026, twice: first from pictures
drawn without the footer's facts, then — after a browser test showed the difference — from pictures
drawn with the real ones.** With all six groups filled, Standards takes a second row on a wide
screen and Elsewhere (LinkedIn, Instagram) starts its own row on a phone, where What we make and
Company share a row. The owner chose that layout over squeezing six columns into one row.

- **Live links only.** Press joins the group, and a "Learn" group arrives, only when those pages
  exist (later phases), so the footer never links to a missing page. Done 7 Oct 2026 (D34).
- **Not on paper.** Printed, the group's three lines pushed the fullest garment onto a second A4
  sheet, so the owner chose to leave it off paper (7 Oct 2026) and keep polish F14's one-sheet
  garment page. That print-only rule in `packages/ui/src/footer.css` is the group's only new style:
  the garment pages' stylesheets grew 9 bytes gzipped (13,777 to 13,786, measured 7 Oct 2026),
  within the bundle budget. Lighthouse's budget reads the TRANSFER size instead (headers
  included, uncompressed CSS): CI measured 62,613 B against 62,610, +23 B raw, so the owner chose
  to raise it by exactly that (62,610 to 62,633; `lighthouserc.json` has the dated entry, PR #141).
- **The standards logos stay exactly as they are.**

**Guard:** both footers are held to `siteFooterAriaSnapshot` (`packages/shared/src/siteFooter.ts`);
`apps/viewer/e2e/siteFooter.spec.ts` holds the phone layout with the real footer facts, and
`apps/viewer/e2e/print.spec.ts` the one printed sheet.

### D32 · Job applications go to hr@wear-run.com, fixed in code, and are kept 12 months

**Decision: the careers page carries an application form. Applications go to
hr@wear-run.com, an address fixed in code rather than a CMS setting, and the page's "Write to
us at" line names the same inbox. The owner chose both on 7 Oct 2026.** The fields (name, phone
and role required; email, years, a note and one CV optional), the "Send application" button,
the 12-month keep and the privacy notice's "Job applications" section were approved on the same
day, word for word.

- **One constant, two uses.** The form's recipient and the page's line both read
  `APPLICATIONS_TO` (`apps/cms/src/lib/application.ts`), so they can never disagree. Changing
  the inbox is a code change and a deploy, which the owner preferred to a setting someone
  could change by mistake.
- **Built like the contact form, kept apart from it.** Stored first and emailed second; a
  private bucket prefix for CVs (`careers`) with no public address; its own rate counters, so
  a burst of applications cannot block buyers' inquiries.
- **Twelve months, then the owner deletes.** The "Delete after" date is set once when an
  application arrives. No robot deletes applications; the owner does it monthly from the
  admin (RUNBOOK, "Job applications from the careers form").
- **No job listings and no `JobPosting` data**, as the plan for these pages set: the page
  takes applications; it does not advertise vacancies.

**Guard:** `apps/cms/e2e/careersForm.spec.ts` sends applications with and without a CV in
three browsers, refuses a renamed program, and checks that a stranger gets 403 for the
applications and their CVs; `apps/cms/e2e/privacyClaims.spec.ts` holds the notice's words.

### D33 · The privacy notice tells the people we email first, and claims nothing unconfirmed

**Decision: `/privacy` gains "When we write to you first" (`#outreach`), after "When you contact
us", in the owner's words, approved from a preview on 7 Oct 2026. Data requests go to
privacy@wear-run.com; partner@ stays the buyers' address.**

- **The right to object stands alone**, in its own paragraph and box, as the ICO's "What
  privacy information should we provide?" asks ("clearly and separately"; read 7 Oct 2026).
- **No safeguard is named for the transfers outside the UK and EU.** The same ICO page asks for
  one, or for a statement that there is none; the owner was told and chose to say nothing beyond
  the approved sentence, as no safeguard, certificate or contract is confirmed in writing.
- **No "no tracking" line.** The owner could not confirm that open and click tracking is off,
  so the sentence was left out, and on 7 Oct 2026 chose not to check it further.
- The box is a hairline on all four sides: `vibecodedRules.test.ts` (VC-07) refuses a thick
  coloured stripe down one side.

**Guard:** `apps/cms/e2e/privacy.spec.ts` checks the section's place inside the notice, its
"On this page" link and jump, the objection paragraph word for word, and the privacy@ link
under "Your rights".

**Amended by D37 (2026-10-11):** the buyers' address is inquiry@, not partner@; data requests
still go to privacy@.

### D34 · The Learn pages, the hubs and the press page

**Decision: the FAQ (with "Working with us"), the glossary, the Journal, case studies and a
press page ship together, every word approved by the owner on 7 Oct 2026.** Amends D31's "later
phases" bullet: Learn (Guides, FAQ, Glossary, Journal) and Company (Careers, Community,
Policies, Case studies, Press) are now complete.

- **Both hubs show from day one.** `/journal` and `/case-studies` are indexable and listed in the
  sitemap and `/llms.txt` before anything is published (the owner's choice); an empty Journal
  shows its five topics, and nothing reads "coming soon" (`JournalIndex.tsx`).
- **The FAQ quotes the owner, not an estimate.** Numbers in an answer come from the site's facts
  or `OWNER_FIGURES` (`apps/cms/src/lib/faqs.ts`); the under-50 answer stands beside the
  50-piece minimum, as the owner wrote it.
- **The press page names no founding year and no person.** The family year is read from the
  lineage line; every factory photo may be downloaded with the credit "RUN APPAREL", because the
  owner confirmed the people in them agreed to press use; journalists write to media@.
- **Every footer group link is 44px wide as well as tall**, as the legal links are: "FAQ" was
  21.6px. The garment pages' stylesheet grew 28 bytes, and the owner chose to raise its Lighthouse
  limit by exactly that (62,633 to 62,661; `lighthouserc.json` has the dated entry).

**Guard:** `faqs.test.ts`, `glossary.test.ts`, `press.test.ts` and `companyPages.test.ts`;
`apps/cms/e2e/pages.spec.ts` and `legibility.spec.ts` load every page.

**Amended by D37 (2026-10-11):** journalists write to press@, not media@.

### D35 · The website's CSS is one cached file again — reverses RO-08's inlined CSS

**Decision: `experimental.inlineCss` is off (7 Oct 2026, delegated by the owner to "the latest
best practices" after a live incident), and CI measures the CMS Worker's size before every
merge.**

- **The incident.** The pages PR (D34) took the CMS Worker to 64,905 KiB, 99% of Cloudflare's
  64 MiB limit (developers.cloudflare.com/workers/platform/limits, read 7 Oct 2026). One request at
  a time the site served; a burst of 16 or more simultaneous requests got Error 1101 for
  everything past the first ~10, because a fresh copy of the Worker failed to load. No Worker
  recorded an error (GraphQL analytics and a live tail both showed only successes), and the same
  probe had passed that morning on the 52,301 KiB version.
- **The cause.** With inline CSS, Next writes the whole minified stylesheet (124 KB) into every
  route's `page_client-reference-manifest.js`, four times, and the Worker bundles all 51 of them:
  22 MB. Each new page cost 0.5 MB and each 1 KB of CSS about 200 KB. Off, the Worker measured
  42,994 KiB and a manifest 14.6 KB.
- **Why off rather than fewer pages.** Next's page on the option (v16.4.0, updated 2026-03-03)
  calls it experimental and "not recommended for production", and says to skip it for "large CSS
  bundles" and "many pages sharing styles". Merging pages into templates would still have left
  the Worker near the limit and every new style multiplying.
- **What a visitor pays, measured.** On slow 3G the first paint waits for one stylesheet download
  again: 3.4-3.5 s on the local harness (1.1 s inline), past RO-08's 3 s target, because the sheet
  grew to 127 KB raw (22 KB gzip) while inlining hid it. On 4G or Wi-Fi the difference is tens of
  milliseconds, and every later page reads the sheet from the cache. `e2e/firstPaint.spec.ts`
  holds one shared, hashed sheet and today's number (4.1 s ceiling); a smaller stylesheet is
  what brings RO-08 back.

**Guard:** `scripts/check-cms-worker-size.mjs` in `verify` fails over 80% of the limit
(`apps/cms/src/cmsWorkerSize.test.ts`, with the incident's bundle as its negative control).

### D36 · The about and factory pages, moving with the scroll in the site's own motion system

**Decision: `/about` and `/inside-the-factory` are code pages like careers and press, every word
approved by the owner on 2026-10-09, and their motion is this site's own — scroll-driven CSS behind
the existing guards, no animation library.**

- **The pages.** Words in `apps/cms/src/lib/aboutPages.ts`, registered through `COMPANY_PATHS`;
  `/factory` forwards to `/inside-the-factory`, exact path only (the photos live under `/factory/`).
  The footer's Company group gains About and Inside the factory, in two short columns from 1280px
  so the slab stays one screen (owner's choice from pictures of the real footer, 2026-10-09; the
  garment pages' stylesheet budget rose 112 B for it, `lighthouserc.json`).
- **The floor area is 193,000 sq m, not sq ft** (owner, 2026-10-09): `FACTS`, the press page and
  `/llms.txt` say so.
- **Motion, under D8.** Every effect sits inside `prefers-reduced-motion: no-preference` and
  `@supports` for scroll timelines WITH ranges, as `card-rise` does; the larger layouts also need a
  screen at least 700px tall. Text moves by `translate` only; opacity changes only on pictures.
  Two additions to D8's rules: **movement that only tracks the scroll is `linear`** (the hero's
  card, the timeline's track, the word rows, the drifts) — an ease-out on a scroll timeline
  front-loads the travel, and the hero's words were 560px gone a tenth of the way in; and **the
  preloader's counter is the second use of `--showpiece`**, after the count-up it copies.
- **base-ui joins `apps/cms`** at the viewer's exact version (1.8.0) for the factory gallery's photo
  viewer, the use `docs/DECISION-UI-LIBRARIES.md` reserves it for. It keeps base-ui's own page lock
  rather than adding `holdPage`, because the smooth scroll already reads that lock and a second one
  can leave the page held.
- **The mission quote.** /about's mission sentence stayed word for word, in `[data-quote]`, which
  the readability test and the buzzword check skipped (owner, 2026-10-09). **Superseded
  2026-11-28:** the owner took the sentence off the page (look-and-feel audit), and both skips
  went with it. The readability test also
  reads a list item that holds paragraphs through those paragraphs, once (owner, same day): it had
  counted the factory's stages twice, once as a run-on line with no full stop.
- **The preloader stores nothing** (owner, 2026-10-09). It shows only to a visitor arriving from
  outside the site, so it needs no memory of having shown, and a plain visit still keeps nothing on
  the device (`apps/cms/e2e/headers.spec.ts`). It is the first thing cut if a speed check fails.
- **The byline sits under the opening paragraph** on /about, as on the guides, policies and careers.
- **Their styles are a sheet of their own** (`apps/cms/src/app/(frontend)/about-factory.css`, owner,
  2026-10-09), imported by the two pages only. Added to `site.css` they took the built sheet from
  127 KB to 143 KB minified, and Turbopack's default CSS chunking (Next 16.3.8) split it into two
  files on every page, against D35; `turbopackChunking.maxMergeChunkSize` did not bring it back and
  the `graph` strategy is newer than 16.3.8. Every other page keeps D35's one file, the size it was.

**Guards:** `apps/cms/e2e/aboutFactory.spec.ts` (in WebKit's file list as well as Chromium's and
Firefox's), `apps/cms/src/lib/preloader.test.ts`, `apps/cms/src/lib/photoViewer.test.ts`,
`apps/cms/src/hostRulesManifest.test.ts`.

## 2026-10-11 — the addresses the site shows

### D37 · Every address the site shows is an alias of team@ — amends D13, D33 and D34

**Decision: the website shows only aliases of team@wear-run.com, so mail that came from the site
is told apart from the rest. Buyers write to inquiry@wear-run.com, and the contact form's
messages arrive there too; journalists write to press@; data requests still go to privacy@ (D33)
and applications to hr@ (D32); security reports go to security@. partner@ is shown nowhere. The
owner chose each one on 11 Oct 2026.**

- **inquiry@ is the Site Settings email**, still one CMS box (Settings → Email): the footer on
  every page, the contact page, the "Email" buttons, the garment pages, Google's company data,
  and where the form's notifications go. The code default
  (`packages/shared/src/defaults.ts`) shows on the error and 404 pages and whenever the CMS
  cannot be read. The contact page keeps its "[ Partnerships ]" label (owner).
- **The saved box moves with the deploy**, by a guarded UPDATE
  (`apps/cms/src/migrations/20261011_120000_site_email_inquiry.ts`), as the footer tab's name
  did on 5 Oct: partner@ becomes inquiry@, and an address typed in the admin is left alone. The
  owner chose this over editing the admin after the deploy, so no page shows partner@ in between.
  The form's notification goes to exactly the address the site shows (`inquiryRecipient` reads
  it through `mergeSiteSettings`).
- **press@, not media@,** on the press page (`PRESS_EMAIL` in `apps/cms/src/lib/press.ts`).
  media@ still arrives, but no page shows it.
- **security@ in security.txt** on every host (`packages/shared/src/securityTxt.ts`): RFC 9116
  §2.5.3 points to RFC 2142's SECURITY mailbox. SECURITY.md names it too.
- **The GitHub pages changed as well** (owner's choice): the licence's "Enquiries" line and its
  picture say inquiry@; README, CONTRIBUTING, SUPPORT, the code of conduct and the "When
  something looks wrong" guide say info@, with SUPPORT's security route on security@; the
  outreach template's signature (`docs/BUYER-JOURNEY-PROTOCOL.md`) says inquiry@.
- **Left as they are, on purpose:** the addresses the form emails are sent FROM
  (`inquiries@` and `noreply@wear-run.help`, never shown to a visitor; a new sending domain
  needs its own DNS records), the CMS logins, the D1 column's own SQL default (still partner@,
  because changing a column default rebuilds the table), and dated records of what was true
  before.

**Guards:** `apps/cms/src/globals/SiteSettings.test.ts` holds the CMS defaults to
`DEFAULT_SITE_SETTINGS`; `apps/cms/src/migrationReplay/siteEmailInquiry.test.ts` holds the
guarded UPDATE; `apps/cms/src/lib/inquiry.test.ts` pins where the form's notification goes;
`packages/shared/src/securityTxt.test.ts`,
`apps/cms/src/lib/press.test.ts`, `apps/cms/e2e/press.spec.ts` and
`apps/cms/e2e/privacy.spec.ts` hold the other addresses.

## 2026-10-11, later — what the garment pages tell search engines

### D38 · Garment pages carry no product label for search engines — amends D10

**Decision: a garment page no longer labels itself a schema.org `ProductGroup` or `Product` with
an `Offer`. Its breadcrumbs, words, title, description and picture stay. D10's first sentence
stands: no price, ever. Owner, 2026-10-11 (question tool), after Search Console's "Merchant
listings" and "Product snippets" emails.**

D10's made-to-order offer was a true statement that Google cannot read:

- **Both rich results need a price, a review or a rating, and these pages have none.** Product
  snippets need a review, an aggregate rating or an offer with a price. Merchant listings are
  "Only pages where a shopper can purchase a product", with a price above zero. `MadeToOrder` is
  on neither list of availability values. (Google Search Central, product-snippet page updated
  2026-09-08 and merchant-listing page, both read 2026-10-11.)
- **So the label earned nothing and reported errors on every garment.** URL inspection of
  `/products/rxps/wine` (crawled 2026-09-30) showed, for product snippets, ERROR "Either "price"
  or "priceSpecification.price" should be specified" plus four warnings, and for merchant
  listings, ERROR "Either "price" or "priceSpecification" should be specified" plus three
  warnings. Google's Rich Results Test on the live page on 11 Oct: 3 items, the product snippet
  and the merchant listing invalid, the breadcrumbs valid.
- **No penalty either way.** Google's page describes missing fields only as making a page
  ineligible for the rich result. RUNBOOK already called the warning expected. What changes is
  that Search Console stops reporting it, and the owner stops getting the emails.
- **Nothing a buyer or a reading machine needs goes.** The fabric, weight, fit and colours are in
  the page's words (`buildCrawlerBody`), which every robot gets. The one thing no robot-visible
  output carries any more is the link to the 3D model file, which the label held;
  `apps/viewer/public/llms.txt` already tells AI readers that file is a rendering input, not a
  document. Lighthouse's agentic-browsing audits read no product markup (Lighthouse 13.5.0's
  default config).

**Guard:** `apps/viewer/worker/preview.test.ts` → "no product label for crawlers (D38)". It
requires that a garment page carry breadcrumbs at most, never a Product, ProductGroup or Offer,
and that no `price` key reach the structured data (D10). It failed on the old block. The
breadcrumb block now carries the escaping test the product block had, proven with a planted
fault. It also reads `apps/viewer/worker/index.ts` and `apps/viewer/index.html`: the Worker
appends one block, the breadcrumbs, and the static page carries none, so a block typed into
either fails it too (the Worker file from before D38 does). `apps/viewer/src/llmsTxt.test.ts`
holds llms.txt to the same list; the branch's review found it still describing the label.

## 2026-10-15 — what the works are

### D39 · Six buildings on one site, never "one building"

**Decision: the works are six buildings on one site, with 193,000 sq m under roof (the floor
area, not the land). No page says "one building", "under one roof", "the same floor" or "our
building". Owner, 2026-10-15 (question tool), with every new line approved word for word.**

Until that day the home page's №01 printed "ONE — Building, first stitch to sealed bag" beside an
aerial photo that shows the other buildings, and the same claim sat in the FAQ, the guides, the
order steps and the company pages. The new words say "on one site" or "on the same site" where a
sentence was about the work happening in one place, and "our works" where it only named the
place; the two lines beside a building photo say "our buildings", because those words must name
their photo (polish X22, C-8). The order steps still say "Pakistan", not "Sialkot" (the owner's
rule of 2026-09-29, kept). "The same building from above", the solar photo's description, stays:
it is the building in the photo before it. "200 people at the works" counts everyone on the site.

**Guard:** `apps/cms/src/lib/siteFacts.test.ts` → "six buildings on one site", which reads every
copy module and the home page's source, with a planted-line control run both ways.

### D40 · One closing section: №06 joins №05, and the home footer asks nothing — amends D23

**Decision: the home page ends on one section, №05 "The works": its five figures, its lede and its
dark slab (where we ship | certification) exactly as before, then one slim row under the slab that
holds the page's one closing ask. №06 "Talk to us" is gone into that row, and on the home page alone
the footer leaves out its question, tab and clock, as the garment pages' footer does. Owner,
2026-10-15/16.**

**Amended by D46 (2026-10-17):** the home page's footer has its question, tab and clock again; the
row under the slab stays.

The owner's rule from 2026-10-15 is that a page says nothing twice. №06 repeated №04's step 01 ("a
sketch is enough", "we reply within 24 hours") and the footer's contact block (its email and
WhatsApp buttons), and the footer's question asked a third time a screen later. A first build put
the ask in the slab's certification half and cut №05 to four figures; the owner kept the
certification half, the five figures and the full lede instead (2026-10-16: "I did like the
previous"), and chose a row under the slab for the ask. The row is №06's heading, the works' live
clock under it, "Start a conversation" (the hero's name for the same button: polish X20, and WCAG
3.2.4 holds within a page, so action names are the one thing the no-repeat rule lets repeat; owner,
2026-10-16) and "Or book a call" to the owner's booking page. It has no line of its own, because
the lede above already says "ask and we will put it in writing". The map's pin breathes (D26's
amendment).

**Guard:** `apps/cms/src/components/site/FactsBento.test.ts` and `SiteFooter.test.ts` (the row
under the slab, and the home footer's shape, each with a control run both ways), and
`apps/cms/e2e/worksSlab.spec.ts` and `footer.spec.ts` in all three browsers.

### D41 · №01 stands on the roof photo, and says the year once

**Decision: №01 "Who we are" sets its words and figures on the aerial photo of the works' solar
roof, under a dark wash: the words on the left, four figures on the right (1889, six buildings,
193,000 sq m under roof, about 80% of the electricity from the solar roof). The heading ends "for
generations." and №01's lineage sentence drops its year; the hero and the first figure say 1889.
Owner, 2026-10-15 (option C), words and figures 2026-10-16, built section approved as shown.**

The front of the building, which stood beside the roof photo, left the home page (the "Inside the
factory" gallery keeps it). The shared lineage sentence keeps its year, because the press page
reads 1889 out of it and the careers and community pages quote it whole; №01 has its own,
"…without a break since it began". 193,000 is also one of №05's figures: the owner chose to show it
in both, after being told it would repeat. The floor area and the solar share count up; the year
and "Six" do not. "Our story →" stays. The figures are off-white, not the lime of C's picture: X25
keeps lime for the big title, the buttons, the accent words and №05's featured figure, and the
owner chose off-white after seeing both side by side (2026-10-16). The accent "for generations." is
lime in both themes, as the hero's title is, because the section is dark in both.

The wash is 90% ink across the words' half and 70% at the right edge, where C's picture had 35%:
small text needs 4.5:1 over the brightest pixel a photo can put under it, and at 35% the labels
would be 1.80:1 over white. The section number keeps the site's muted grey, which nothing may
restyle, so the ground under it is darker instead (88% on a phone). The section borrows the photo
hero's dark token set, and its print rule.

**Guard:** `apps/cms/src/lib/aboutCopy.test.ts` and `apps/cms/src/components/site/AboutSection.test.ts`
(the words, the four figures and their order, one photo), and `apps/cms/e2e/aboutGround.spec.ts`,
which reads the wash back from the page and checks every word over white at three widths in both
themes, with C's 35% wash as its planted fault.

### D42 · №04 is four full-screen stage cards, two steps to a card — amends D23

**Decision: "How an order works" draws its eight steps as four cards, one per stage, each the
screen's full width and height. The stage is named once, in a pill ("Stage 1 · Talk"); each half of
a card is one step over the photo of the room it happens in, with its number and whose move it is
at the top and its title and two lines at the foot. The heading and its line sit in the page's
column above the cards. The order guide draws the same four cards. Owner, 2026-10-15 (option A3),
words 2026-10-15/16, built section approved as shown.**

**Amended by D46 (2026-10-17):** the cards stop under the condensed bar, reach the screen's foot,
rest a third of a screen each, and stack on every phone.

**Amended 2026-11-11 (owner: "Yes, tall copies", after being reminded of the softness accepted
below):** in the stack each step's photo now comes from its own crop of the original, cut to the
card's shape: 3:5 on a phone held upright, 9:10 on an upright tablet and in half a laptop's width.
Each crop is the window the card already showed, so the picture does not move; it is only sharper
(a site check of that day measured the old files stretched 2–3.5x on phones and tablets). The
crops are the window to within 0.9987 normalised correlation, measured on the built files. Under
reduced motion, on a screen wider than 8:5 and on a landscape phone, a step keeps its old file,
because there the box can be wider than a crop. The lab and tagging floor stay a little soft on the
sharpest phones: their originals are 1,205 and 896 px tall. **Guard:** `apps/cms/src/factoryPhotos.test.ts`
(the same window, as geometry, with a shifted crop as its planted fault) and
`apps/cms/e2e/orderTimeline.spec.ts` (which file each screen loads, and that no card is wider
than its crop).

Until then eight half-width cards passed on the right while the heading stayed on the left (polish
D4). Each step gains a second, smaller line, and every one is a line the site already states
elsewhere (an FAQ answer, the factory page, the packaging guide), approved word for word; two keep
their source's hedge, "typically" and "no set minimum" (owner, 2026-10-16). Step 4 is "Approval".
Step 2 no longer gives the minimum, because the hero does and the page says nothing twice; bulk
production reads its lead time from `LEAD_TIME`. "Start with step 1", the button after the cards,
went (owner, 2026-10-16): the hero's "Start a conversation" and the ask under №05 lead to the same
form. The photos are the site's own, so on a sharp full screen a half asks up to 2,560 px of a
1,200–1,600 px file; the owner chose them knowing they would be soft there (no new originals).

The cards stop under one another as the page scrolls, with no animation, for someone who allows
motion and only on a screen tall enough for the fullest card: 40rem from 900px wide, 50rem below
it. Measured in the build, the fullest card needs 666px at 360px wide, 626px at 375–390px, 601px
at 768px and at most 408px from 900px; a 360x780 phone was 1px short under 48rem. Below the line,
and for reduced motion and print, the cards are a plain list. The step text keeps the steps'
50-character measure, the smaller line included (FA-C-52).

**Guard:** `apps/cms/src/orderTimelinePhotos.test.ts` (four stages, their numbering, eight photos
and the stack's guard), `apps/cms/src/lib/orderProcess.test.ts` (the words, `LEAD_TIME`, no
minimum), `apps/cms/src/factoryPhotos.test.ts` (which photos may fall short, and by how much), and
`apps/cms/e2e/orderTimeline.spec.ts` in all three browsers: every step's words inside its card at
nine screen sizes, the plain list on four short ones, and every line's contrast read from the
pixels behind it, with the washes removed as its planted fault.

### D43 · №03 shows the Capsule Core Hoodie, its colours as a growing pill, and its own details

**Decision: №03 "See it before it exists" shows the Capsule Core Hoodie (`r-cch`), not the first
garment in the gallery's order. Its colours are a row of round buttons, the chosen one a pill in its
own colour with its name. Under them, the hoodie's details read from its CMS record: its type, fabric,
weight, fit and what it is built with. The sentence ends "…on request, before a sample is cut.", two of
the three points stay ("Share a link" went), "3D" keeps its capitals in the heading, and the button is
"Browse in 3D" with the live count beside it ("41 garments"). Owner, 2026-10-15 (option A and the
hoodie), the button 2026-10-16.**

The first garment was the X-Milo Pro Bib, which №02's Teamwear card also shows. If the hoodie is ever
retired, the section falls back to the first garment with a poster rather than going empty. The pill
is measured once and moved by `translate`, with a `clip-path` showing only the dot until it is chosen:
3 layout passes a change on the options page, against 199 for a view transition. On a phone the order
is the words, the garment, its colours, its details and the button, so the colours come after the
garment they change. Three things the options page did not show, handled in the build: a long name
wraps inside its pill rather than running off a 360px phone; the keyboard ring is drawn inside the
pill, which its own clip would otherwise cut; and a mid-tone colour that neither ink can reach 4.5:1
on gets an ink pill with paper words (the hoodie's five all clear it, the closest at 4.75:1). On a
phone the dots are 36px wide, still 44px tall, as the gallery's phone dots are (owner, 2026-10-16),
because five 44px dots left a 360px phone's pill about 52px for "Black Cherry / Cranberry"; a long
name takes up to three lines in its pill. The
pills are a radio group (WAI-ARIA APG): Tab lands on the chosen colour, the arrows move and choose.

**Guard:** `apps/cms/src/lib/proofShowcase.test.ts` (the garment, the count's wording, each pill's
contrast with a mid grey as the planted fault) and `apps/cms/e2e/proofShowcase.spec.ts` (the order,
the radio group and its keys, a 27-character name at 360px held inside its pill, axe in both themes), with
`e2e/liveGarment.spec.ts` for the live model's colour.

### D44 · №02's cards open beside the picture, on another colour, with each family's list from the CMS — amends polish D3

**Decision: the five family cards keep one link each and open as before (a resting pointer or the
keyboard, now from 1440px where a pointer can hover; open all the time everywhere else), but an opened
card's words slide out beside its picture instead of the row being laid out again. The picture turns
to another colour of the same garment (the Sports Bra to blush, the Pro Bib to mint, the Active Zip to
teal, the Windbreaker to fuchsia), the line under it names the garment, and the colour's name sits
over the garment's colour dots. Each card shows its family's list: what Sportswear and Teamwear are
made for, what the other three have in the range, the first six and "+ N more". Owner, 2026-10-15
(option C2, its lists, and "nothing said twice").**

Until then an opened card widened and its neighbours' grid tracks moved, 599 layout passes an opening
on the options page against 2–4 now: every card keeps its box, the cards move by `transform` (each
already rises into place by `translate`), and the words' sheet is revealed by `clip-path`. The words
themselves are not clipped, because the title's link stretches over the whole card from inside them.
The card no longer gives the minimum (the hero does), and its second picture is silent to a screen
reader (the first already names the garment). The lists live in Site Settings, one array per family,
so they change without a release; the owner asked Claude to keep them up to date through the API.
(Note, 12 Dec 2026, owner decision "All Settings, people only": API keys can no longer write Site
Settings, so these lists are now changed by a signed-in admin in the CMS admin.) They
arrive by migration `20261016_150000_family_lists` (five new leaf tables, no rebuild) and are written
into the live CMS after the deploy, after a D1 backup. A phone and a tablet keep the sideways card,
with no dots; one column now up to 900px (it was 560), because a two-up card's words would be about
145px wide. The row begins at 1440px, not 1180 (owner, 2026-10-16): beside a 4:5 picture an opened
card's words were up to 79px too tall below that, so a laptop narrower than 1440px gets the tablet's
two-up open cards. The tickets' notches and tear line went with C2's picture.

**Guard:** `apps/cms/src/components/site/FamilyCard.test.ts` (one link, nothing said twice, six and
"+ N more", the dots), `apps/cms/src/lib/families.test.ts` (each family's list field exists in Site
Settings; the colour an opened card shows), `apps/cms/src/lib/projectPublic.test.ts` (the lists as
read), `apps/cms/src/migrationReplay/replay.test.ts`, and `apps/cms/e2e/familyTickets.spec.ts` in all
three browsers: an opening leaves every card's box alone, the words fit beside the picture at 1440
and 1920px, a 1280px laptop gets the two-up cards, no sideways scroll, the keyboard ring in pixels,
and axe in both themes.

## 2026-10-17 — the first-glance check

### D45 · The hero says "Family-run since 1889", and the way to the 3D garments is "See products in 3D" — amends polish X20 (Q40)

**Decision: the hero's label reads "[ Family-run since 1889 · Start from 50 pieces per style ]", and
the site's one name for the way to the 3D garments is "See products in 3D", everywhere "Browse in 3D"
was: the home hero and №03, the family pages, the FAQ, the glossary, the 404 and error pages, and the
3D viewer's error screen. Owner, 2026-10-17, choosing between options drawn on the live phone screen.**

The owner did not want a team test, so five helper agents each answered the six approved questions about
the phone first screen: Haiku at low and medium thinking, Sonnet at high, extra-high and maximum. Every
helper said its context already described the company; the owner chose to go on with that marked. All
four scored questions passed at 5 of 5. Two things were named by four of the five: "since 1889" read
oddly, and what "Browse in 3D" would show was unclear.

The label had said "Private label manufacturer since 1889", which reads as the company itself being
that old. The site's own records put 1889 on the family: `LINEAGE` ("company names have changed over
that time"), `llmsTxt.ts`, and `structuredData.ts`, which leaves out a founding date for that reason. The
old label also repeated "private label … manufacturer" from the sentence under it. "Family-run" is the
owner's statement that the family runs the business today.

The button follows "a link is a promise" (NN/g, "'Get Started' Stops Users", 2017, read 2026-10-17):
the page it opens is headed "3D product references", and the menu already names it "Products". The
name is still one name everywhere, which is X20's rule; only the wording of Q40 changed, so "Browse in
3D" joins the retired names. "See garments in 3D" was the other option; it would have sat directly
above №03's live count "41 garments" on a phone.

**Guard:** `apps/cms/src/components/site/HomeHero.test.ts` (the label's words), `apps/cms/e2e/copy.spec.ts`
(one name for the way to the 3D garments on every page, "Browse in 3D" among the retired names),
`apps/cms/e2e/composition.spec.ts` (the label's two lines on a phone, one line from 40rem), and
`apps/cms/e2e/proofShowcase.spec.ts` and `findability.spec.ts` for the two home buttons.

### D46 · The home page audit's answers: the full footer again, №04 fills the screen and stacks on every phone, №03 zooms after a click — amends D40 and D42

**Decision: the home page draws the website's one footer, question, tab and clock included, and
№05's closing row stays too ("keep both"). №04's cards stop right under the condensed menu bar,
reach the screen's foot, rest a third of a screen each, and stack on every screen that allows
motion; a card taller than the screen scrolls until its last line shows, then stops. №02's cards
open without the 120 ms pause. №03's garment zooms only after a click on it, and its colours
cross-fade. The smooth scroll glides for 0.8 s. Owner, 2026-10-17, answering the home page audit.**

The footer: the owner asked for it "100% identical across the whole website", and accepted that
"Start a conversation" then shows three times on the home page and the works' clock twice, an
exception to the no-repeat rule. №04: the cards stopped 84px down under a 52px bar, leaving pale
strips, and from #197 stacked only on screens 800px tall or more, so no iPhone in Safari stacked.
The rest is the gap between cards, because the next card used to cover the last line being read.

The SME Climate Hub badge (owner, 2026-10-17): the company made the Hub's commitment (net zero
before 2050, signed 12 October 2026), so both footers end "Standards" with "SME Climate Hub:
Committed" and the marks with the "Committed 2026" badge, a link to the company's row in the Hub's
public list. "Committed", never "Certified". The badge is for one year; the 2027 one replaces it.

The footer is one screen from 768px with the real facts (owner: "fit every size"). It had passed
the one-screen tests on CI's empty footer while the live one measured 1,052–1,146px on a 900px
screen. Plain-text lines are no longer 44px touch rows, Standards takes two columns and the marks
sit beside it from 1280px, a tablet's question is smaller and its legal row one line, and the
outline wordmark stops growing at 1500px. The tests now measure the live facts. (Not met from
19 to 24 December 2026: D7's last two notes.)

The website may load two stylesheets, the same two on every page (owner, 2026-10-17): Turbopack
splits the shared stylesheet once it passes about 137 KB, and both are the layout's, so a second
page still reads them from the cache. `e2e/firstPaint.spec.ts` allows at most two, the same set on
every page. №04's stopped cards start at the screen's top edge with the menu bar floating over
them, so no pale page shows beside the bar.

Further answers the same evening (owner, 2026-10-17): the garment pages draw the whole footer too,
tab, question and clock, laid out identically, beside their own "Ask about this garment" (Q11; the
prompt loads lazily, and the garment pages' style budget rose 14,000 -> 15,706 bytes by the two
measured steps the owner approved); №04's step 05 shows the front of the works, so the hero's
stitching floor is not shown twice (Q12); Sports Accessories says "[ ask us ]", as they are made
today (Q13); the small repeats stay (Q14); the works' clock keeps Mon–Sat hours (Q15); the footer's
social links open in a new tab and say so; on a phone a strip down each side of №03's garment
scrolls the page; №05's figures count up without moving the page; and on a phone the colour behind
Safari's bar is the page's paper, the footer's only while the footer is on screen.

**Guard:** `apps/cms/src/components/site/SiteFooter.test.ts` and `apps/cms/e2e/footer.spec.ts` (the
home footer is the same footer), `apps/cms/e2e/orderTimeline.spec.ts` (13 sizes, three planted
faults), `apps/cms/e2e/familyTickets.spec.ts` (no pause), and `apps/cms/e2e/liveGarment.spec.ts`
(zoom after a click, the cross-fade); `standardsLogos.test.ts`, `SiteFooter.test.ts`, the viewer's
`Footer.test.tsx` and `e2e/siteFooter.spec.ts` (the badge); `footer.spec.ts` DS-09 and LA-13 with
`e2e/fixtures/live-footer-facts-2026-12-08.html` (one screen with the live facts; the October copy
it replaced had gone stale and hid a 928px slab at 768px).

## 2026-10-19 — the home page's motion

### D47 · №02 opens slower than it closes, №03's colour spreads like dye, №04 stacks one step to a card on a phone, the footer's wordmark is cut on an iPhone too — amends D42, D43 and D46

**Decision: №02's family cards open over `--settle` (0.5 s), the words arriving 40 ms apart, and
close over `--ui` (0.22 s); still no pause before the open. A colour picked in №03 spreads over the
garment from the chosen dot like dye, over `--slow`, and a garment still turning by itself turns a
little with it; with the 3D off the still picture is wiped the same way. Below 900px, for someone
who allows motion, №04's eight steps stack one by one, each sinking back to 94% and dimming as the
next comes over it; the computer keeps its four stage cards and they do not animate. The footer's
outline wordmark loses a quarter at the page's end on every browser, the iPhone included. The
phone's status bands stay as they were. Owner, 2026-10-19.**

№03: the owner watched two options recorded on the live hoodie (dye spread and turn; slow fade and
zoom) and chose the dye; the fade showed the turning garment twice at once. №04: the owner asked
for "single card stacking" on a phone and, asked whether D42's "nothing animates" should hold
there, chose the sink. The phone's bands: both other options were built and shown in the iOS 26.5
simulator (the top band following the section under it; always paper; the bottom band dark always),
and the owner kept both as they were ("Dark always" at the top). Reading WebKit's own source for
that showed how Safari really picks the top band's colour, now noted at the strip in
`packages/ui/src/notch.css`. The wordmark: a negative margin
cut it in desktop browsers, but iOS 26.5 Safari grew the footer around anything the wordmark let
spill, so the letters stood whole there. Moving the drawing (`translate`) cut them on the iPhone but
took the 0.2em out of the footer's quiet band, under D7's floor at 768px. The wordmark's box is now
its line less 0.2em and clips itself, which cuts 0.2em in every engine with the layout the footer
had (read in the simulator: box foot and slab foot both at 713.5px, the letters to 722.7px).
The owner then asked for the strip under Safari's pill to be part of the footer too. At a page's
end Safari brings its bar back and the page ends at its top edge; `viewport-fit=cover` changed
nothing in a Safari tab, so nothing on the page can draw there, and the strip already takes the
footer's colour. Shown four edges in the simulator (hard cut, soft fade, whole word, half cut and
fade), the owner chose the soft fade, on phones only: the slab's last 20px fade the grid and the
letters into that colour, and computers keep the hard cut.

**Guard:** `apps/cms/e2e/familyTickets.spec.ts` (both speeds and the stagger),
`apps/cms/e2e/liveGarment.spec.ts` and `apps/cms/e2e/proofShowcase.spec.ts` (the wipe's origin, its
edge, that the circle grows rather than cuts, the turn), `apps/cms/e2e/orderTimeline.spec.ts` (the
eight step cards at every phone size, the sink, the lists in Chromium's accessibility tree), and
`apps/cms/e2e/footer.spec.ts` (the wordmark's cut at three widths). Each had a fault planted and
failed on it.

## 2026-10-26 — the site check (Hallmark, Impeccable, claude-seo)

### D48 · The site check's answers: every finding fixed or decided, in one change

**Decision: the owner answered every finding of the 26 October check, section by section, and
asked for all of it in one pull request. Built: the order cards' last line clears the fade; the
factory gallery flows in two columns with The Building full width (sharp 2400 and 3200px files cut
from the original); each figure is said once per page (About's cards and table leave the count-up
band's figures to it, Factory's lines leave the solar share to its stat); the About bands merge
into one section; the contact hero has two plain buttons, "Email us" and "WhatsApp us"; the
products count is said by the family chip only; the guides' author is "M. Hateem Jamshaid,
Business Development Director", About included; the phone field shows a "Code" label; em dashes
in the site's own words are replaced, each shown first; titles end " | RUN APPAREL"; sixteen pages
get a search title of their own (`metaTitle`), the short title staying their breadcrumb, footer
link and `llms.txt` line; Factory and Careers link the policies; and every page the sitemap lists
now carries a measured `lastmod`. Owner, 2026-10-26.**

Kept as they are, by the owner's choice: the products film hero (decided 1 October); the factory
photos shown twice until new photos exist; №05's 100,000 as the bento's feature; the label-first
figure (VA-58); invented colour addresses answering 200, which protects printed tags; the
Hallmark word and fold budgets; the footer's columns on a phone; home №04, so the order guide's
steps still appear there too. Journal and Case studies keep their short titles until each has a
first post. Decided by the evidence and reported to the owner: the factory headline keeps its
no-swap font (`.hero-legal`, twelve page types, no layout shift); no `overflow-x: clip` guard (it
would hide an overflow the e2e suite measures); the sitemap's picture entries stay full size
(Google Images asks for a high resolution). A policy's "Last reviewed" date does not move for a
new search title (owner, asked the same day): the date check leaves `metaTitle` out.

The new dates (`apps/cms/src/lib/pageDates.ts`): the 22 pages without a byline are each dated by
the commit that brought their present words to `main`, found by fingerprinting each page at every
earlier `main` commit; a page that shows garments or posts takes the newest one's date when it is
later (`sitemapFor` in `apps/cms/src/lib/searchVisibility.ts`). A page drawn in JSX is fingerprinted
from its source without comments or spaces, so a markup change can move its date a little early;
the owner's rule is a date that never stands still while the words change.

The guides grew by the owner's approved sections, and each buyer page asks its own questions. The
payment terms are one sentence everywhere, "Production starts on a 50% deposit; the balance is due
before shipment" (the owner dropped "agreed with each buyer" the same day). The fabrics guide's
garment table is typed from that day's live garments (owner's choice) in two columns, because three
ran past a 320px phone. The country guide now gives the duty in six markets, the EU, the UK, the
US, Canada, Australia and New Zealand, each rate one an official page printed for the codes read
that day and nothing added up (owner: "research all the rates; for those you find nothing, do not
mention"); the US section includes the Section 301 duty of 24 July 2026.

Tried and taken out (owner, same day): a two-line name band (`min-block-size`) so the product
cards of a row end together (impeccable I-08). In CI's Linux WebKit it moved the row below 0.8px
while a ticket opened, and `apps/cms/e2e/productTickets.spec.ts` allows 0.5px; with the rule off the
test passed 3 of 3, with it on it failed 5 of 5 (`lh` or `em`, the same). Mac WebKit, Chromium and
Firefox showed no shift. I-08 stays open, to be tried another way.

Left for after the merge, each write approved first: five dots and 200 poster alt texts in the CMS,
49 em dashes in garment customization copy, and R-MM's literal asterisks.

**Guard:** `apps/cms/src/lib/searchTitles.test.ts` (the sixteen titles word for word, within 60
characters, none repeated), `apps/cms/src/lib/pageDates.test.ts` (every listed page dated, and its
words held to the date), `apps/cms/src/lib/searchVisibility.test.ts` (a newer garment dates the
home page, /products and its own buyer page only), `apps/cms/src/lib/aboutPages.test.ts` (a figure
said once per page), `apps/cms/src/factoryPhotos.test.ts` (the full-width photo is sharp) and
`apps/cms/src/lib/bylines.test.ts`. Each had a fault planted and failed on it.

### D49 · The cards of a row end together after all — amends D48

The two-line name band of D48 is back (impeccable I-08, owner's yes, 2026-10-26). The 0.8px that
took it out was not the band. Measured in CI's image: the row below never moved in layout
(`offsetTop` held), and its card's own `translate` went from `none` to 0.8px with no pointer
anywhere near it. That was the cards' scroll-in rise (`card-rise`, polish MO4) resolving about 600ms
after the test copied the cards, inside its 700ms watch. Without the band the same rise read 0.34px,
under the 0.5px allowed. Rounding the band to whole pixels changed nothing, which ruled out the
first suspect. `apps/cms/e2e/productTickets.spec.ts` now reads that test with the rise off and keeps
its 0.5px: with the band it passes 5 of 5, and a 1px growth planted in the ticket or in a neighbour
fails 5 of 5.

What the band costs (owner's call): a row whose names all fit on one line keeps the empty line,
28px a row. On the live page it took the rows that ended apart from 4 of 22 to 0 at 700px, 8 of 16
to 0 at 1000px and 3 of 12 to 0 at 1440px; at 1280px no row was uneven.

## 2026-10-26 — one colour change everywhere

### D50 · Every colour change soaks in from its dot like dye, on the site and the garment pages — amends D47

**Decision: wherever a garment changes colour, the new colour soaks in from the dot (or arrow) that
chose it, along an uneven front stretched up the cloth like dye wicking along a knit, with a darker
wet edge. One player draws it everywhere (`packages/shared/src/dyePlayer.ts`, its maths in
`packages/shared/src/dye.ts`): №03's 3D garment and still picture, the garment page's 3D garment
(a short dye on hover, the full one on a click), its HD picture in the 3D window and in the
full-screen view, the gallery cards' dots and arrows, and №02's family cards (full as a card opens,
short as it closes). Its length scales with the distance it travels, between `--dye-min` (320 ms)
and `--dye-max` (640 ms); a hover's is `--dye-short` (240 ms). Owner, 2026-10-26.**

It replaces D47's perfect circle (a CSS `radial-gradient` mask, which recorded as a screen wipe),
the garment page's 200 ms fade, the HD picture's instant swap, the cards' sideways glide on a dot
or arrow (a finger swipe still slides) and №02's cross-fade, which the owner had turned down as a
double image. A visitor who asks for less motion gets the new colour at once, everywhere.

On №03 the time from a press to the first visible change fell from 283 ms to 74–86 ms (median,
three runs at the reference machine's speed): the old picture is now copied straight from
model-viewer's canvas instead of encoded and decoded as a file, and the new colour is applied one
frame after the dye's first frame, behind it. The first pick of a visit still takes 142–170 ms.

The owner's calls on the recordings, the same day:
- **The wet edge fades on pale colours.** At one strength it left a tan ring on blush → butter (it
  moved the old cloth by 18.0, CIEDE2000); it now fades with the dye's OKLab lightness, so every
  light pair of the seeded colours stays at 8 or under while wine and black keep the full edge
  (`wetStrength`).
- **The full-screen HD view dyes too** (`apps/viewer/src/components/HdImageDialog.tsx`), from the
  arrow that asked. Zoomed in, it still swaps at once: its copy is screen-sized and fitted, and a
  colour change resets the view to fitted.
- **No colour dot changes.** `scripts/colour-accuracy.mjs` compares every live dot with its poster
  (read-only) and flagged 120 of 200 above 10, but set lightness aside and only 2 stay above 10;
  both are two-tone garments whose dot matches the stronger panel. The render's studio lighting is
  darker than the dot in 193 of 200.

Decided in the build and reported to the owner: a gallery card holds the old picture until the next
one has loaded (at most 1.5 s), because a clipped neighbour is often not fetched yet; a studio
render beside a poster still slides, because the two are framed differently; the dye on №03 waits
for model-viewer's `variant-applied` before it opens past a fifth (at most 1.5 s), so a heavy
garment is never swept over its old colour; and a change while a dye runs continues from what is
on screen.

**Guard:** `packages/shared/src/dye.test.ts` and `packages/shared/src/dyePlayer.test.ts` (the
front, the timing, the wet edge's strength, a change during a change, reduced motion);
`apps/cms/e2e/liveGarment.spec.ts`, `apps/cms/e2e/proofShowcase.spec.ts`,
`apps/cms/e2e/cardDye.spec.ts` and `apps/cms/e2e/familyTickets.spec.ts` on the site;
`apps/viewer/e2e/colour-dye-webgl.spec.ts` and `apps/viewer/e2e/hd-image.spec.ts` on the garment
pages; `packages/shared/src/deltaE.test.ts` (Sharma's 34 published pairs) and
`scripts/colour-accuracy.test.mjs` for the report. Each had a fault planted and failed on it.

## 2026-11-12 — every loading screen plays its whole show

The owner asked for every loader to be checked and fixed in one PR (plan
`docs/superpowers/plans/2026-11-12-loading-screens-fix.md`). Measured live first: the first-arrival curtain
showed 0.10–0.74 s on a fast line and never reached this year on Slow 4G; on a slowed phone it lifted
0.73 s before the hero painted, and the garment page's opening screen wiped onto an empty stage.

- **The curtain counts from its own first paint, rolls 1889 to this year over `--showpiece` and waits
  for the first-screen pictures**, at most 3 s from first paint; this year holds 150 ms before the lift.
  **The percent stays and rolls with the year** (owner, 12 Nov). A key or a tap finishes it at once.
  It no longer shows in a tab opened in the background.
  **Amended 17 Dec 2026 (owner, visual audit theme H): it lifts within 1 s of its first paint,
  whatever the page.** Real visitors saw it 1.56 s at the median (PostHog `loader_timing`, phone and
  computer alike), up to 3 s. The roll is 500 ms, the ceiling 560 ms; at the ceiling what is left of
  the roll plays in 220 ms and this year holds its 150 ms, so the latest lift is about 0.96 s
  (`PRELOADER_LATEST_LIFT_MS` in `apps/cms/src/lib/preloader.ts`). A first-screen picture still
  loading then is drawn by the page in sight, as on a visit with no curtain. The year is still this
  year, read in the page; a key or a tap still ends it at once. Guard:
  `apps/cms/src/lib/preloader.test.ts`, `preloaderSimulation.test.ts` and `apps/cms/e2e/firstArrival.spec.ts`
  (the 11 screen sizes, and a page whose photo is held back 3 s).
- **The page-to-page weave waits 0.4 s**, like the line (owner, 12 Nov): a quick tap is not woven.
- **A looping loader mark rests after five seconds** (owner, 12 Nov; WCAG 2.2 SC 2.2.2): the 3D
  download's mark and the weave's waiting mark. The numbers and words stay.
- **The garment page's opening screen waits for the garment's picture** (at most 1.5 s more) and wipes
  with two opposing slides instead of a clip, so it keeps moving while the 3D engine works.
- **How long each loading screen showed goes to PostHog after Accept only** (owner, 12 Nov):
  `loader_timing`. The privacy page's owner-approved wording was not changed; it describes PostHog
  recording how visitors use the pages.
- **Card pictures stay at quality 90** (owner, 12 Nov, after a side-by-side of zoomed chest crops):
  85, 80 and 75 would save about 21–28%, 33–40% and 40–50% of the bytes, but the fine diagonal weave
  of the RXPS wine fabric fades at 85 and is nearly gone at 80. Measured on a local AVIF stand-in
  calibrated against Cloudflare's own quality-90 file, because Cloudflare answers 403 for any other
  quality.
- **A tap on the curtain never reaches the page under it** (fresh review, 12 Nov): the curtain is
  `inert`, so the tap lands on what is under it, and the click that follows is now caught. A fault
  inside the curtain's own script ends it quietly instead of leaving it holding the page.
- Measured and left: the first draw of a 2.4-million-triangle garment (`docs/HARDENING-LOG.md`).

## 2026-11-29 — what crawlers spend their visits on

### D52 · Crawlers skip the contact page's per-garment copies

**Decision: `robots.txt` asks every crawler that may read the site to skip `/contact?…` and
`/ru/contact?…`; `/contact` itself stays open to all (owner, 29 Nov 2026: decide by the latest
best practice for Google and for the AI answer engines).**

Google had been asked to index nine sitemap pages 5 to 7 times each since 19 Nov, and its crawler
had fetched none of them: Cloudflare's log for 22–29 Nov shows no visit from Googlebot in the US to
any of the nine. That week Googlebot made 1,623 requests to the site, and 68 went to `/contact` (the
free plan hides the part after `?`), more than to any page; the home page had 28. Every garment
page's "Ask about this garment" opens `/contact?garment=…&colour=…`, one address per colour
(`packages/shared/src/contact.ts`), and the page store keeps no address with a query string
(`apps/cms/pageCache.mjs`), so each visit is drawn fresh: a cold one answered its first byte in
3.65 s, against 0.06–0.27 s for kept pages. Google's crawl budget guide (updated 22 Jul 2026) names
the set of addresses a site offers as the factor a site controls most, and its robots.txt
introduction names this use: to avoid crawling unimportant or similar pages.

**Why this and not one contact address.** Moving the garment after a `#` would end the copies, but
the form would then fill itself in by script instead of on the server, on the page every enquiry
passes through. The rule leaves the form as it is and is one line to undo. It is repeated in the
answer engines' group (a named group replaces the wildcard one), so their crawlers also spend
their visits on real pages.

**What this removes:** nothing a visitor sees. Crawlers stop fetching the copies, and Search
Console may file them as "Blocked by robots.txt" instead of "Alternate page with proper canonical
tag". Google's stated cost: a blocked address that pages link to can still be listed, without a
description.

**Guard:** `apps/cms/src/lib/robotsTxt.test.ts` takes the address from the button's own function,
so a button that opens another address fails it, and checks that both allowed groups still open
`/contact` and every real page. Three planted breaks, each run both ways, on 29 Nov.

## 2026-12-04 — the logo Google shows

### D53 · Google gets a solid square; the browser tab keeps the logo with no background

**Decision: the pictures Google may show for the company are solid squares, the RUN logo's dark
picture on the ink ground (`--ink`, `#1d1f1a`), the word 80% as wide as the square. The browser
tab keeps `icon.svg` with no background, as chosen on 15 Nov (owner, 4 Dec 2026).**

On 4 Dec Google's result for the site showed the logo as pale volt letters on a light grey circle.
Three causes, all measured that day. The word is 35% as tall as it is wide, so at Google's size
of about 28 px its letters were about 9 px tall. The icons were see-through, and Google's two
favicon services drew `icon.svg` differently: one as the volt picture, one as a solid black block.
And Google's favicon guide (updated 27 Oct 2026) lists no SVG among the formats it reads, while
the company logo in the structured data was `icon.svg`; Google's Organization guide asks for a
logo that "looks how you intend it to look on a purely white background".

**What changed:** `favicon-96x96.png` (96 px), `apple-touch-icon.png` (180 px) and the new
`logo-square.png` (480 px, the structured data's logo) are solid squares with no alpha channel,
drawn by `renderSolid` in `apps/cms/scripts/gen-icons.mjs`. The viewer's copies are copied, not
redrawn (`apps/viewer/scripts/gen-favicon.mjs`). Why 80%: Google draws the icon in a circle, which
at the word's top and bottom edges is about 94% of the square wide.

**What this removes:** nothing a visitor sees in a current browser, which draws the SVG in the
tab (caniuse `link-icon-svg`, read 4 Dec: Chrome, Edge, Firefox, Safari and iOS Safari all do). A
browser too old to read an SVG favicon shows the square; the iPhone home-screen icon becomes the
square (iOS filled the see-through one with black already). Google shows the new icon only after
it crawls the home page again, which its guide puts at days to weeks.

**Guard:** `apps/cms/src/publicSite.test.ts` reads each square's PNG header and fails on a
see-through or non-square one; the icon of before this change failed it when planted (4 Dec).
`apps/cms/src/lib/structuredData.test.ts` pins the logo address.

**Amended 11 Dec 2026 by D57:** the squares and the browser tab now show one picture, the owner's
full logo on the paper ground; the dark square and the see-through tab icon are gone.

## 2026-12-06 — Google's Gemini app

### D54 · Google-Extended is no longer refused — amends D20

**Decision: `robots.txt` on both hosts stops refusing `Google-Extended`. It is named in no group,
so the wildcard group applies to it: `Allow: /`, the admin and API closed, and
`Content-Signal: search=yes, ai-input=yes, ai-train=no` (owner, 6 Dec 2026). The other seven
training-only crawlers stay refused.**

**What the owner was told.** D20 refused `Google-Extended` on 7 Sep as a crawler that only
"trains Gemini". Google's own pages, both last updated 24 Nov 2026 and read 6 Dec, say more: the
token governs model training **and** grounding, which is Google reading a page live to answer a
question, in its AI products outside Search, such as the Gemini app
(https://developers.google.com/crawling/docs/google-extended,
https://developers.google.com/search/docs/fundamentals/gen-ai-controls). So refusing it kept
the site out of the Gemini app's answers. It never affected Search ranking, AI Overviews or AI
Mode, which run off Googlebot, and it does not now. Google's control page offers no setting
that allows grounding in the Gemini app while refusing training: one token covers both ("Limits
how your content is used to train and ground"). The same page says Google intends to support a
shared training-preference signal (`user-agent: __usage_ai-training`) in early 2027; once it
does, refusing training alone may become possible, and that would be a new decision.

**What the owner chose.** "Allow Google-Extended now", accepting the cost below. Not chosen, on
the same day: changing any of the other seven refused crawlers, and adding `MistralAI-Training`
or `KimiBot` to the refused list.

**What this removes:** the refusal of Google's training. Google may now train its models on the
site's copy and photography. The `ai-train=no` signal stays in every group as the owner's stated
objection, but Google ignores that field (D20), so in practice it does not stop Google. In
return, the Gemini app can read the site to answer a buyer and link to it. A page Google has
already crawled under the refusal may take until its next crawl to change status.

**Amended 9 Dec 2026 by D56:** `Google-Extended` is now NAMED, in a group of its own that allows;
it stays allowed. The guard sentence below describes 6 Dec and no longer holds.

**Guard (6 Dec; replaced by D56's):** `apps/cms/src/lib/robotsTxt.test.ts` and `apps/cms/src/viewerRobots.test.ts` each fail
if any group names `Google-Extended`, and pin the refused list to the seven. Planted on 6 Dec,
run both ways: putting it back in the website's list failed 3 tests, and putting it back in the
viewer's file alone failed 2. **Undo:** add `'Google-Extended'` back to `TRAINING_ONLY_UAS` in
`apps/cms/htmlLimitedBots.mjs` and its `User-agent:` line to `apps/viewer/public/robots.txt`,
and change the two tests back.

## 2026-12-06 — football kit and streetwear

### D55 · One football kit page; streetwear is a block on the casual-wear page

**Decision: a new buyer page, `/custom-football-kit-manufacturer`, with its Russian twin, and no
streetwear page: a streetwear block on `/private-label-casual-wear-manufacturer` instead. Owner,
2026-12-06; the plan with his eight answers is
`docs/superpowers/plans/2026-12-06-football-kit-and-streetwear-pages.md`.**

Why: AI answers for "custom football kit manufacturer" (UK) and "custom streetwear manufacturer"
named only other makers, and Yandex measured "custom football kit" at 2,521 searches a month in
Russian. Google's spam policy (read 6 Dec) counts "pages targeted at specific regions or cities that
funnel users to one page" and "substantially similar pages" as doorways, so there is one football
page and no UK or EU copy; the UK and the EU are answered by its content.

The owner's answers, as built:
- **The minimum is 20 kits, a kit being a shirt and shorts; socks from 20 pairs, ordered with the
  kits.** Everything else stays at 50 pieces per style. The figures live in
  `apps/cms/src/lib/footballKit.ts`, read by the page, the FAQ's minimum answer and `/llms.txt`.
- **Socks come from partner makers** (asked at the build): the team kits guide already said so, and
  the owner chose that over saying we make them. The page lists socks as supplied, never made.
- **"Football kit" leads; the text says "soccer".** Search title "Custom Football Kit Manufacturer
  for Clubs".
- **The page is a product line inside Teamwear** (`productLine`, as the soccer ball page is inside
  Sports Accessories): it shows the five teamwear garments whose type says "Soccer" or
  "Scrimmage". Shorts, socks and goalkeeper kit have no 3D reference yet, so their lines are words.
- **The teamwear page's "Soccer" line opens it, and the soccer jersey question moved there.** Where
  the teamwear page means the American game it now says "American football".
- **No printing method in the shirts line** (asked at the build): "V-neck, polo-collar and
  performance jerseys"; sublimation is named in the page's printing question only.
- **The streetwear block:** a "Streetwear" line (heavyweight hoodies, sweatpants and joggers,
  graphic and oversized tees, puff print and acid or enzyme washes), the question "Do you make
  streetwear?" naming the three references, and "streetwear" in the description. "Heavyweight"
  stays (asked at the build: R-XMC's own page calls it an ultra-heavyweight tee). The search title
  does not change.
- **Left for later, by the owner's choice:** the five soccer tops' own 3D pages still say an order
  starts at 50 pieces, which stays true for a shirt ordered alone; a change there is a scripted
  product write. A streetwear page of its own waits for more streetwear references and growing
  Search Console impressions.

Built with it: a line page draws no sport buttons and opens on its own first garment, never the
family's; a line page names its own guides (`LINE_GUIDE_PATHS`) and fails loudly without them; the
page links the Dutch sports club case study (case studies are English only, so the Russian page
links the same address and says so); each soccer top's 3D page links the page
(`PRODUCT_LINE_PAGES`); the team kits guide puts it first under "Read next"; and it has its own
share picture of four soccer tops.

**Guard:** `apps/cms/src/lib/familyPages.test.ts` ("the football kit page": the five garments the
words pick, "American football" on the teamwear page, no own question asked on both pages, the
guides, the case study, the socks; and the kit minimum on no other page), `apps/cms/src/footballKitPage.test.ts`
(the page drawn with the 19 live teamwear garments) and `apps/cms/e2e/footballKit.spec.ts` (390 and
1440 px, the Russian twin, and the pages that lead to it). Each was run with its defect planted.

## Closed since

**`FA-B-73` — RESOLVED by D15, and its premise was wrong.** The audit reported a gap
between 24px and 52px in the spacing scale. That 52px is a *measured median produced by
fluid `clamp()` values*, not a literal anyone typed, so there was no missing step to add.
The real problem sat next to it — two gaps 2px apart — and D15 fixes that with values the
scale already has. No thirteenth step.

**`FA-I-10` — ANSWERED 2026-09-07.** The owner supplied capacity, minimum order, sample
and shipment lead times, headcount, floor area, export markets and the certification
position. All of it is on the home page under N°03; nothing was published that they did
not confirm. The certification wording names the actual certificate holder — see the note
in that commit.

## Still open

**`FA-Q-07`'s sibling: the Resend domain — the DOUBT was unfounded, checked 2026-09-07.**
This said the domain "may not be verified for sending" because `wear-run.help`'s SPF names
Hostinger, Google and SendGrid and not Resend. The premise was a misreading: Resend sends
through Amazon SES, so SPF is evaluated against the ENVELOPE sender, not the `From:`
header. All three records Resend requires are present —
`send.wear-run.help` TXT `v=spf1 include:amazonses.com ~all`, `send.wear-run.help` MX
`10 feedback-smtp.us-east-1.amazonses.com`, and a 218-character key at
`resend._domainkey.wear-run.help`. DMARC is `p=quarantine` and aligns both ways: SPF
relaxed (`send.wear-run.help` and `wear-run.help` share an organisational domain) and DKIM
strict (`d=wear-run.help`).

⚠️ **Still not PROVEN, and the gap is named rather than closed.** DNS shows the records
exist; it cannot show that Resend's dashboard has ticked the domain Verified, nor that the
API key on the Worker is still valid. Both are behind a login. The cheap proof is one form
submission after launch — and the inquiry is stored before the email is attempted, with
the failure written onto the row, so a wrong answer costs a notification and never a lead.
`docs/OWNER-CHECKLIST.md` §7a.

### D51 · One woven loading system, starting with the garment page's Working block — amends D8

**Decision: the owner's seven loader picks of 29-30 Oct 2026 go live one at a time, each only when
its own checks pass (owner, 31 Oct).** One moving part, the pick: a band laid from its side and lifted
by passing on through. Existing tokens only (`--ui`, `--fast`, `--settle`, `--stagger`, `--ease`);
nothing moves under reduced motion. The one amendment to D8: `--stagger` also times the mark's picks.

**First piece, the garment page.** The readout becomes the Working block: S4 (the woven mark), %, MB
done, MB left, time left. It sits at the foot of the 3D window and the picture stands above it. The
picture is overlaid with a pattern piece in the colour's own dye and a stitch runs round its real
outline as far as the model has downloaded.

**What this removes:** the centred readout over the garment, "LOADING 3D MODEL", the blur being what
a visitor sees of the picture, and the "16.7 / 27.0 MB · ~2 MIN LEFT" line (the same figures stay,
apart).

**Two differences from the approved demo, both because the demo had no real data:** after the last
byte the block says "Preparing" at 100%, not "Ready", because the model is still being decoded; and
the block does not move beside the garment, because a fixed spot is what fits every screen (the demo's
fixed positions failed 50 of 162 plays across 27 screens, measured 31 Oct).

**Guard:** `apps/viewer/e2e/working-block.spec.ts`, 18 screen sizes with a control, and the seam on a
transparent and an opaque picture, run both ways.

**Second piece, the woven tap (T7).** A tap on a website link lays threads of the paper over the page
under the header, shows S4 and "Loading Home…" after 1 s, and passes on through when the page has
arrived. **What this removes, with motion allowed:** the 0.4 s line at the top of the screen. Every
tap now takes at least about 0.4 s longer to show its page, which the owner accepted on 29 Oct.
Under reduced motion the line stays. A card's picture still grows into its garment page (MO3, owner,
31 Oct). **Not done here:** the title rise and card rise still play on arrival (the demo's woven
arrival was to replace them), so `apps/cms/e2e/motion.spec.ts` stays as it is.
**Guard:** `apps/cms/e2e/navWeave.spec.ts`, 10 screen sizes.

**Third piece, dye first (R1).** Each card's colour sits behind its transparent picture until the
picture lands, then passes off in 24 px picks. **Guard:** `apps/cms/e2e/dyeFirst.spec.ts`.

**Fourth piece, the first-arrival curtain (P2 + N1).** On a visit from outside, every website page
opens on the RUN mark woven by the page's real files, with the year counting from 1889, for at most
3 s, and the paper passes off in picks. **What this removes:** /about's own 1889 curtain, and with it
its 0.8 s lift (now the same curtain as every page). **What differs from the approved demo:** the logo
does not fly into the header, because the live header shows the words RUN APPAREL, not the mark; and
the counter counts finished files, not bytes, because no page knows its byte total in advance. Google's
largest paint does not move: live Home on Slow 4G measured 1,268 ms with and without a curtain, against
4,104 ms when the page itself is hidden (control). **Guard:** `apps/cms/e2e/firstArrival.spec.ts`, 11
screen sizes.

## 2026-12-09 — the shared "no AI training" token

### D56 · robots.txt refuses AI training with the shared token, and names Google-Extended to keep it allowed — amends D54

**Decision: `robots.txt` on both hosts gets a group `User-agent: __usage_ai-training` with
`Disallow: /`, and an explicit `User-agent: Google-Extended` group that allows (it repeats the
wildcard group's lines). No `ai-grounding` refusal anywhere. The seven refused crawlers, the
`Content-Signal` and D54's choice (Google may use the site, the Gemini app included) are unchanged
(owner, 9 Dec 2026).**

**Why now (sources read 9 Dec 2026).**
- Microsoft: "Starting February 1, 2027, Microsoft will honor the new preferences as it crawls";
  whole-site training refusal is exactly this robots.txt group; the page has no temporary training
  setting in Bing Webmaster Tools, and asks for the robots.txt group by 1 March 2027
  (https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/,
  30 Oct 2026). The same page says there is no site-wide robots.txt grounding setting; grounding
  is a per-page tag, and none is added.
- Google: "We aim to support this new control along with other AI providers in 2027"; a site that
  opts out with the token, "and Google-Extended is not explicitly specified", is read as if it had
  disallowed Google-Extended; "Websites that specifically allow Google-Extended are eligible to
  appear in responses and receive clicks via grounding in Gemini Apps"
  (https://developers.google.com/search/blog/2026/10/ai-training-control, 30 Oct 2026). That is
  why `Google-Extended` has to be named: without its own group, the token alone would undo D54.
- Anthropic: "As of October 30, 2026, Anthropic has begun recognizing" the signal, rolling out
  "across all of our services over time"; a rule that names ClaudeBot still wins for ClaudeBot,
  and ClaudeBot is already refused (https://support.claude.com/en/articles/8896518).
- The token is an IETF AIPREF Internet-Draft, so its wording may still change.

**What this changes.** Any provider that reads the token (Anthropic now, Microsoft from 1 Feb 2027,
others later) is told not to train on the site, without a line per provider. Google keeps D54's
state: allowed for training and Gemini-app grounding. `ai-train=no` stays in every group as the
owner's stated objection. **What it does not change:** answering crawlers, AI citations and Search
ranking. Not chosen: an `ai-grounding` refusal (it would cut AI citations, and Microsoft's page
says there is no site-wide robots.txt grounding preference anyway).

**Spelling.** `User-agent:` as in the rest of both files (field names are case-insensitive;
Microsoft's page writes `User-Agent:`), and the token's own spelling `__usage_ai-training`.

**Order.** The token's group comes last, after the seven. `scripts/public-security-probe.mjs` used
to take the first group holding `Disallow: /` as "the refused seven"; it now skips the token's
group, so a file that wrote the token first still compares correctly.

**Guard:** `apps/cms/src/lib/robotsTxt.test.ts` (five groups; the Google-Extended group equals the
wildcard group line for line and allows; the token group refuses with no `Allow`; no line anywhere
mentions grounding) and `apps/cms/src/viewerRobots.test.ts` (the same on the viewer's file), plus
`src/publicSecurityProbe.test.ts` for the probe. Planted on 9 Dec, run both ways: 13 regressions
(Google-Extended group removed, token group removed or given an `Allow`, Google-Extended moved
into the refused list or its group dropping a wildcard line, a grounding refusal added, on each
host, and the probe's old first-match finder) each failed 1 to 16 tests, and the restored files
pass all 129 in those three suites. **Undo:** delete the token's group and Google-Extended's group
in `apps/cms/src/lib/robotsTxt.ts` and `apps/viewer/public/robots.txt`, and change the tests back.
**Revisit** when Google ships support (2027) or the IETF draft changes the token's name.

## 2026-12-11 — The site icon

### D57 · One icon everywhere: the owner's full logo on paper — amends D53

**Decision: the browser tab, Google's result, the iPhone and Android home screens, the company logo
in the structured data and the new web app manifest all show one picture: the owner's 2027 logo
(volt blocks, ink letters, the outline cut to the ground) on the paper ground (`--paper`,
`#f1efea`), the word 92% as wide as the square, the letters at full strength (owner, 11 Dec 2026,
option D1, chosen from drawings shown at Google's sizes).**

Why. On 11 Dec the owner found the Google icon "does not look good at all and is barely visible":
D53's dark square drew the word's letters as volt lines about 0.6 px wide at Google's 26 px, so
the word turned into a dim smudge. The owner was shown three new marks (bolder letters on volt or
ink, or the R alone), then picked his own full logo on paper, then four ways to make it stand out
(larger, thicker letters, a dark circle, both). He chose the larger logo with the letters at
full strength instead of 85%. Measured on the 96 px file shrunk to Google's 28 px: 58 pixels at
3:1 contrast or more against the ground, against 47 for the logo as first drawn and 56 for the
dark square; best contrast 8.7:1.

**What changed:** `apps/cms/public/icon.svg` is the square itself (no theme rule: a solid
ground looks the same on a light or a dark tab strip). `apps/cms/scripts/gen-icons.mjs` draws every
raster from it alone: `favicon.ico` (32 px), `favicon-96x96.png`, `apple-touch-icon.png`,
`logo-square.png`, and the manifest's `icon-192.png`, `icon-512.png` and `icon-maskable-512.png`
(the logo at 74% so its corners stay inside the 80% circle Android keeps; MDN "Define your app
icons", read 11 Dec). `apps/cms/public/manifest.webmanifest` is new, declared by both site layouts.
The garment pages carry the same mark inline (`apps/viewer/index.html`), and their raster copies,
`favicon.ico` now included, are copied from the website (`apps/viewer/scripts/gen-favicon.mjs`).
The front door's file rule (`apps/cms/door.mjs`) accepts an extension of up to 11 letters, or the
manifest's address would have been drawn as a page and answered 404, as every photo was on 21 Nov.
The small registered mark is left out of the icon: at 16 to 28 px it is under one pixel.

**What this removes:** the see-through tab icon of 15 Nov and its dark-theme colours, and D53's
dark square. Google shows the new icon only after it crawls the home page again, which its guide
("Define a favicon to show in search results", updated 27 Oct 2026, read 11 Dec) puts at several
days to several weeks; it suggests asking for the home page to be indexed with the URL Inspection
tool.

**Guard:** `apps/cms/src/publicSite.test.ts` (the icon is a solid paper square with no theme rule;
every square, the manifest's included, is RGB with no alpha at its declared size; the manifest lists
only icons the site holds, each at the size it claims, with a maskable one, and both layouts declare
it, with a negative control for each fault), `apps/cms/src/door.test.ts` (the manifest is handed to
the site, not drawn by the store), `apps/cms/src/viewerForward.test.ts` (both apps' raster copies
byte for byte) and `apps/cms/src/iconParityProbe.test.ts` (the tab icons of both apps draw the same
picture). Planted on 11 Dec: the door's old 8-letter rule failed 2 tests, a theme rule put back in
the icon failed 1. **Undo:** revert this change and run `node apps/cms/scripts/gen-icons.mjs --force`
then `node apps/viewer/scripts/gen-favicon.mjs --force`.

## 2026-12-17 — the home first screen says what we are

### D58 · The home title and first screen name the product and the place, with four facts — amends D45

**Decision: the home title reads "Private Label Sportswear Manufacturer in Sialkot, Pakistan | RUN
APPAREL" and its Russian twin "Производитель спортивной одежды СТМ в Сиалкоте, Пакистан | RUN
APPAREL"; under the slogan, which stays the headline, a plain line says "Private label sportswear
manufacturer in Sialkot, Pakistan." and four facts follow: a 50-piece first order (standard 250 per
style), a sample in usually 7 working days, bulk in usually 2–4 weeks from order confirmation, and
family-run since 1889, then the buttons and, under them, the paragraph (the buttons moved above it on
18 Dec: after it, on a 390 x 664 phone they started at 585px, behind the cookie card at 547px; live
they start at 401px; one size still puts the first button behind the card, the Russian home at 360 x
640, where it ends at 548px against the card's 506px). The bracket label above the headline (D45) leaves the home page (owner,
17 Dec 2026, visual audit theme I; the Russian title, the words and the label chosen from options
the next night).**

Why. In 10 buyer searches on 17 Dec wear-run.com did not appear, while the Sialkot makers that did
put "manufacturer" with the product and the place in their title and headline and showed three or
four numbers on the first screen. The home page showed one figure, in the 10px label. Google's
"Influencing title links" (updated 2025-12-10, read 18 Dec) sets no length limit and cuts a title
to fit the screen, so the title may run to 72 characters as long as the 58 before the bar fit the
60 a result usually shows whole; a cut then drops only the brand. The paragraph under the line no
longer repeats the definition: it starts at what we make. The label's two facts are now in the row,
each said once.

**What changed:** `apps/cms/src/lib/pageDescriptions.ts` and `pageDescriptions.ru.ts` (the titles),
`apps/cms/src/components/site/HomeHero.tsx` (the line, the row, the shorter paragraph, no label),
`apps/cms/src/lib/heroFacts.ts` (the four facts, each figure read from `companyFacts.ts`, none typed),
and `apps/cms/src/app/(frontend)/site-home-hero.css` (18px line and figures, 15px words, two by two
on a phone and one row from 48rem), @imported by `site.css` so that file stays under Turbopack's
64 KiB single-module threshold: inside it, the home page linked two stylesheets (measured 18 Dec,
65,551 bytes built). VA-43's two-line label split went with the label.

**Guard:** `apps/cms/src/lib/heroFacts.test.ts` (every figure from its source; a drifted or missing
one fails), `apps/cms/src/components/site/HomeHero.test.ts` (the words, the order, no label),
`apps/cms/src/lib/pageDescriptions.test.ts` and `searchTitles.test.ts` (both titles, the words
before the bar within 60), and `apps/cms/e2e/homeFirstScreen.spec.ts` (the title in a browser, and
the line and all four facts above the cookie card at six screen sizes from 360 x 640, at readable
sizes). **Search engines** see the new title only after they crawl the home page again: the home
pages, English and Russian, are to be resubmitted once this is live.

**Accepted, the owner's choice (18 Dec):** the new lines are body text, which swaps to the brand font
when it lands (polish D11, "always our font"). Russian body text is Roboto Flex over an Arial stand-in
matched in height, not width, so on a slow first visit the Russian home can re-wrap once: measured at
7 of 20 phone widths from 320 to 424px (the buttons moved 26px at 360px, a layout-shift score of
0.096), and the English one at 416px. Offered the no-swap rule the headlines use, he kept "always our
font". `apps/cms/e2e/fontSwap.spec.ts` holds the Russian home at 360px to Google's "good" 0.1 (web.dev
"Cumulative Layout Shift", updated 2023-04-12) and every other case to 0.002; the headline never moves.

## 2026-12-18 — the garment page opens on the garment

### D59 · Page first: the page file draws the garment's name, picture and buttons — amends 2026-11-12

**Decision (owner, 18 Dec 2026, theme F of the 17 Dec visual audit, "Page first"):** a garment page
whose data the edge had in time (`apps/viewer/worker/personPayload.ts`, 900 ms) no longer opens on
"PREPARING…". The Worker draws the garment's first screen into the page file itself
(`apps/viewer/worker/firstScreen.ts`): the bar, the name, the colourway's picture, the colours and
the Ask and WhatsApp buttons, with the app's own classes, and the app replaces it in place; the 3D
arrives into the page, as on the website's home page. The 12 Nov opening screen ("every loading
screen plays its whole show") stays for a page without its data, so a computer sees its wipe only
then. The website card's picture now grows into the garment's picture (`garment-opening`).

**Why:** measured 18 Dec on the live `rxps/wine`, Chrome's Slow 4G and a 4x slower processor,
3 runs each, the name and picture appeared at 3.28–3.54 s on a phone and 3.53–3.84 s on a computer,
whose opening screen left at 4.20–4.38 s. The page (20.7 KB, data included) was in at 0.96 s; the
rest was the app's 113 KB of code sharing the line with fonts and the 41 KB picture.

**Known:** beside the garment on a computer the app shortens the description to the sentences that
fit and adds "Read more", which only a browser can measure, so that column settles by about 13 px
when the app takes over (phones and the garment itself do not move). The colours and buttons are
pictures and plain links until the app runs. `loader_timing` `garment_opening` is now sent only by
pages that still show the opening screen.

**Guard:** `apps/viewer/e2e/firstScreen.spec.ts` (four engines: with the app's code held back 4 s,
the name, picture and Ask button are on screen within 2 s; the opening screen never comes back;
the garment, bar, name and button stay put when the app takes over; a control without the first
screen shows only the opening screen), `apps/viewer/src/components/firstScreen.test.tsx` (the
copy says and links what the app's components do, in English and Russian) and
`apps/viewer/worker/index.test.ts` (drawn when the data came in time, not when late).

**18 Dec 2026, follow-up (owner's choice):** on a phone the garment lost 3 px at the hand-over, and
11 px with the text at 125% (live `rxps/wine`, iPhone 15 WebKit), because the first screen reserved
a fixed 65 px for the contact bar, which grows with the text, and drew the controls row 2 px short.
It now reserves the room of a hidden copy of the bar, and the row's 46 px: on the iPhone project the
change is within 1 px at 100, 125 and 150% (was 3 / 11 / 18 px), and the test runs all three sizes
with a 2 px limit. At 150% on a 720 px computer the "Read more" settle above made the garment grow
12–13 px.

**18 Dec 2026, second follow-up (owner: "Bigger fix, measured first"):** that settle is gone. A
small inline script in `apps/viewer/index.html` (hashed into the CSP by `apps/viewer/scripts/csp.mjs` like the
others) ends the first screen's description at the app's full stop and adds its "Read more", using
`lib/sentenceCut.ts`'s rule (`apps/viewer/src/lib/firstScreenStatement.test.ts` keeps the two
equal). Measured on the fixture, four engines at 100, 125 and 150%: the garment, the Ask button and
"Read more" move 0 px at the hand-over (the phone's garment −1 px at 125%), against 12–13 px before.
A "Read more" pressed before the app arrives opens the text; the app then shows it shut again.

## 2026-12-18 — everything goes in the menu

### D60 · The bar is the name and the menu button on every screen; no pause button — amends 2026-09-11, 2026-09-17, VA-37 and polish D5

**Decision (owner, 18 Dec 2026, asked with the question tool):**

1. **On every screen** — phone, tablet and computer — the top bar shows only the RUN wordmark and
   the ☰ button, on the website and the 3D garment pages alike. Every link opens from ☰
   ("Everything goes in"). On a computer the open menu is the phone's: the bar widens into a panel
   under it, here capped at `--notch-menu-w` (24rem, 384px at the default text size) and centred
   under the name (`packages/ui/src/notch.css`).
2. **Contact is the last link in the open menu**, with the same look as the others: Products,
   Guides, Contact, then the light/dark switch. The second Contact beside the button on phones
   (#732, 14 Dec, back on 16 Dec after a revert) and the two-slot mechanism are gone.
3. **The Pause / Resume motion button is removed completely** from both apps (it came with #728,
   12 Dec). Its stored choice (`run-motion` on the visitor's device) is ignored and no longer read
   or written, so a visitor who once pressed it is not stuck without motion: only the system's
   Reduce motion setting counts, exactly as before #728. #728's other change stays: the "Ask"
   button's glow pulses 3 times, not for ever.

**What it changes.** 2026-09-11 gave phones a menu button and kept the links in the bar on wider
screens; now every screen has the button. 2026-09-17 put the theme switch "inside the bar"; it is
inside the menu on every screen now, as it already was on phones (2026-09-23). VA-37 (2026-10-01)
kept Guides to the phone menu; it is in every menu now. The Speed Lines icon (2026-09-23), the
popover that works with scripts off, Escape and a tap outside, and the Tab order (the list right
after its button) are unchanged.

**Known and accepted (owner, 18 Dec 2026).** The pause button was the only pause for the looping
film on `/products`, the embroidery film on the factory page and the 3D garments that turn until
touched: their own pause buttons went with polish D5 (4 Oct; `ProductsFilm.tsx`). So the site fails
WCAG 2.2 SC 2.2.2 Pause, Stop, Hide (level A) for those again, as it did from 4 Oct to 12 Dec. He was
told this with the evidence before choosing, and chose removal. Visitors whose system asks for
reduced motion still get none of that motion.

**Guard:** `packages/shared/src/siteBar.test.ts` (the bar's one accessibility tree, closed and open)
held by `apps/cms/e2e/siteBar.spec.ts` and `apps/viewer/e2e/siteBar.spec.ts` at 390 and 1440px;
`apps/cms/e2e/navbar.spec.ts` (scripts off at 320, 390 and 1440px, Tab order, the 44px floor and
the open menu's shape at every width); `apps/cms/src/auditGuards.test.ts` (neither header may bring
back `motion-toggle` or `notch__contact`); `packages/shared/src/motion.test.ts`,
`apps/cms/src/lib/themeBoot.test.ts` and the two `themeSwitch`/`siteBar` suites' "motion follows
the system setting only" (an old stored choice changes nothing, either way).

### D61 · A pinch grows the garment by what the fingers ask — completes theme B of 17 Dec 2026

**Decision (owner, 24 Dec 2026):** pinch zoom "feels too slow", so the garment grows and shrinks with
the fingers, on a Mac trackpad and on a phone, on the garment pages, on the website's live garments and
in the full-screen HD picture.

**What was measured on the live site that day**, fingers asking for 2.00x (garment `rxps`, real input):

| Input | Grew before | Grows now |
|---|---|---|
| Trackpad pinch, 1280 and 1440px | 1.12x | 2.00x |
| Phone pinch at 320 / 390 / 834px | 3.21x / 1.72x / 1.58x | 2.00x on each |
| Pinch in, then back | half the opening size | the opening size |
| Ctrl + one mouse notch | 1.17x | 1.25x |

**How.** `packages/shared/src/pinchZoom.ts`. model-viewer's own zoom is off (`zoom-sensitivity` 0) and
the zoom is written to `field-of-view`, as the + and − buttons already did. A trackpad pinch is read by
the browsers' own law (`scale = exp(-deltaY / 100)`, Chromium's `touchpad_pinch_event_queue.cc`), held to
1.25x an event so that a mouse notch does not jump, as Chromium's PDF viewer does. Two fingers are read as
the ratio of their distances, so the screen's size no longer matters.

**What it changes besides speed.** The camera no longer moves nearer while zooming, so the way back ends
where the way in began, and the furthest out is the opening view, where the − button stops too (a pinch
could shrink the garment to half before). The nearest view stays 1 degree; at that limit, far past the
print's own detail, the garment is drawn smaller than before because the camera stays back. The website's
garment now reaches the same 1 degree (model-viewer's own 12 stopped it at 2.5x). Page Up and Page Down
follow the same path.

**Unchanged:** a plain wheel scrolls the page, an up or down swipe scrolls on a phone, a sideways one
turns the garment, + and − step as before, and `CAMERA_DECAY_MS` stays 50.

**Guard:** `packages/shared/src/pinchZoom.test.ts` (the arithmetic);
`apps/viewer/e2e/pinch-zoom-webgl.spec.ts` (two real fingers at 320, 390 and 834px, a trackpad at 1280 and
1440px, there and back, and a pinch with the thumb held still); `apps/viewer/e2e/audit-guards.spec.ts` SC-08
and `apps/viewer/e2e/hd-image.spec.ts` (Chromium, WebKit and Firefox); `apps/cms/e2e/liveGarment.spec.ts`
(the website's garment). Each fails on the code before this one.

## 2026-12-24 — ten Stitch suggestions: what was built and what was left alone

### D62 · A made-up colour address stays as it is; two guides get a table, two do not

**Decisions (owner, 24 Dec 2026, asked with the question tool):**

1. **An unknown colour address (`/products/<garment>/<anything>`) keeps opening the garment, with a
   200.** Stitch called it a soft 404. Google's page (read that day) keeps that name for a page that
   "does not exist", or has no main content; ours shows the garment and names the real colour as its
   canonical address. Search Console had never met the address tried, and none of the 95 colour
   addresses it showed since 28 September was made up. A "not found" would also hit retired colours
   on printed tags: `requestedColourwayUnavailable` is the same for both.
2. **The cutting and 3D reference guides get one small table each, in the guide's own words. The
   packaging guide and "How we write our guides" do not:** they compare nothing, so a table there
   would be filler. Do not bring that back.
3. **The Russian home page's category words are in Russian** (`FAMILY_LIST_RU`, 38 words). The admin's
   list stays English; a word missing from the table shows in English with `lang="en"`.

**Decided from the evidence, not asked:**

- The English product list for Google keeps bare garment names. The page does not show the garment
  type, and Google's policy says "Don't mark up content that is not visible to readers of the page".
- PostHog needs no rule for AI assistants: its own "AI" channel already held 18 ChatGPT visits.
- Journal posts are linked only where a page already talks about the same thing, from words already
  there. "wear-run.com is live" has no such place and keeps its two lists.
- The two case studies keep sharing the hub's preview card. It is a picture saved in the CMS, and a card
  with a garment on it would need the "not the client's order" note drawn into it.

**Guard:** `apps/cms/e2e/turnstile.spec.ts` (a check of 3 s and 5 s, a blocked one, a press that touched
no field), `packages/shared/src/consent.test.ts` ("never lets PostHog name one of our own pages"),
`apps/cms/e2e/garmentQuotePicker.spec.ts` (the email links follow the list), `apps/cms/src/ruParity.test.ts`
(the 38 words), `apps/cms/src/lib/guides.test.ts` (each table says only what its guide says),
`apps/cms/src/components/site/caseStudyRenders.test.ts` (the sitemap lists the renders).

### D63 · The Training Trouser is a new design under the same name; its old colour links open the new colours

**Decision (owner, 24 Dec 2026):** "a completely new design that replaces the old one" (R-TT, `r-tt`).
Same name, code and address; new 3D, pictures, colours, fabric and text. He saw both pages in a private
preview and said yes to all of it that day.

| Old address | Opens | Name (the Teamwear style, 11 Dec) |
|---|---|---|
| `royal-blue` | `navy` (the page opens on it) | Varsity Navy |
| `charcoal` | `black` | Puck Black |
| `heather-grey` | `ash` | Stadium Grey |
| `crimson` | `burgundy` | Derby Red |
| `lilac` | `forest-green` (no natural match; his choice) | Baize Green |

**Fabric (his words):** 88% nylon / 12% spandex, 110–120 GSM. No knit or weave is named: he gave none.

**The cloth's colour was changed in a copy of the export.** CLO lights its pictures brightly and the file
holds the cloth dark, so the site drew navy, black and green almost black. Over the whole trouser the 3D was
9 to 33 (CIEDE2000) from his five pictures as exported, and is 0.4 to 1.2 with the two cloths' colours
matched. He chose that beside the plain export. `raw/CANONICAL.json` records both files.

**How the old links work.** `MOVED_COLOURS` in `packages/shared/src/slugs.ts`, read by the rule that already
tidies capitals and slashes, so an old link takes one hop, in both languages and from the old tag host. The
contact form reads it too, so a quote list saved before that day keeps the trouser, in its new colour. A
colour address is printed on tags: add a row there only on the owner's word.

**Also that day:** The Aggressor Uniform (R-AU) got its two missing studio pictures, `powder-blue` (his file
"Colorway 3") and `pebble` ("Colorway 4"), as they came: they are nearer to the 3D than the other three.

**Guard:** `packages/shared/src/slugs.test.ts`, `apps/viewer/worker/index.test.ts` and
`apps/viewer/worker/oldViewerHost.test.ts` (each fails without the rows);
`apps/cms/src/liveGarmentWrites.test.ts` (the save is refused while an old link leads nowhere).

### D64 · The menu opens and closes as one shape, and the bar leaves on a phone on both sites — completes VA-51, amends VA-40

**Decision (owner, 24 Dec 2026, "Same look, perfect motion"; picked with the question tool from a live
demo of today's motion beside three versions, at real and quarter speed):**

1. **Opening and closing: "Unfold".** One dark shape grows out of the bar, wider and longer together, and
   goes back the same way. Each link lights up as the lower edge passes it.
2. **The icon: "Gather and turn".** The three lines close into one, then that line opens into the X.
3. **The links: "Speed line".** A short volt line runs in and the word makes room for it, for a pointer
   and the keyboard; pressed, the word turns volt. The press no longer shrinks the row.
4. **The website's bar while scrolling: "One soft step".** It keeps still, takes its small size once,
   and grows back once at the top. The garment pages' bar never changes size, as before.
5. **On phones the bar hides on both**, down and up, from one shared script, with a softer slide
   (`--settle`, 500ms; it was 220ms).

The look at rest and open is D60's, unchanged: the name and the button, every link inside, Contact last.

**What was measured on the live site that day**, frame by frame, website and garment page alike:

| | Before | After |
|---|---|---|
| Closing at 1440px, the bar's widest (open it is 384px) | 1,404px | 384px |
| Closing at 1920px | 1,884px | 384px |
| Closing, Chromium | two of seven rows gone and the rest 8px shorter in the first frame | no row changes |
| Closing, WebKit 27 and Firefox | the menu gone in one frame | it goes back into the bar, 220ms |
| Opening at 1440px, the bar at its full width | in one 8ms step | over 500ms, 90% of the way at 200ms |
| Opening, the last row lit | 368ms | 176ms |

**Why it broke.** Each part had its own transition and its own end. The width limit lived on the open
rule and went at once while `flex-grow` ran back; the rows' look hung on `:popover-open`, which ends
first; and the exit relied on transitions of `display`, which Firefox has never had and Safari 27 switched
off for popovers (WebKit bug 311648; MDN's data, read 24 Dec 2026). Now every part is worked out from one
number (`--notch-open`), the rows look the same open and closed, and the page draws the exit itself while
`data-closing` is on.

**What it cost.** 377 bytes in the stylesheet every page waits for, and 130ms of first paint on slow 3G
(home page, CI and this Mac alike): the bytes arrive in packets, and that was one packet more. The byline,
the facts list, the factory photo and the form's chosen answer moved to the sheets of the pages that draw
them (`shared-article-parts.css`, `shared-inquiry-form.css`), and the first paint is where it was: 3,424ms
against 3,416 to 3,520 before. 30 full-page pictures, old beside new, show no change from the move.

**Known.** Without script the menu still closes at once. A CMS wordmark longer than "RUN APPAREL" would
start the panel a little narrower than the bar for the first frames (`--notch-rest`, `notch.css`).

**Guard:** `apps/cms/e2e/menuMotion.spec.ts` and `apps/viewer/e2e/menuMotion.spec.ts` at 320, 390, 834,
1440 and 1920px in Chromium, WebKit and Firefox (`scripts/menu-motion-probe.mjs`);
`apps/cms/e2e/barEdge.spec.ts` and `apps/viewer/e2e/barAutoHide.spec.ts` (the bar that leaves);
`apps/cms/e2e/motion.spec.ts` (the one step); `apps/cms/e2e/navbar.spec.ts` (the timing, reduced motion);
`packages/shared/src/barAutoHide.test.ts` (the script). Run against the old live site, 33 of these failed.

### D65 · A garment's kept copies are deleted when its 3D, colours or status change — amends the 25 October 2026 store plan

**Decision (owner, 24 Dec 2026, "Yes, build it"):** when a live garment's 3D file, colours (their
pictures included) or status change in the CMS, every kept copy of that garment's data is deleted. The
next visitor in each region waits about 1 to 3 seconds, once. Every other save keeps the 25 October plan:
the old copy is served once more while the new one is drawn, and nobody waits.

**Why.** Under the 25 October plan the first person in a region to open a garment after a save got the
garment from before it, for up to a week. On 24 December Portland served the Structure Polo Set without its
3D twelve hours after the file was attached, which stopped a release (issue #1085), and four minutes after
the Training Trouser's new design was saved, 4 of its 6 addresses still showed the old one from Singapore.

**How.** The endpoint labels its answer with the garment; the save deletes the shared R2 copies first, then
the copies under that label in every region. "Did it change" is the publish gate's own list of fields.

**Found on the way.** Cloudflare allows an account 25 of these calls, then 5 a minute, and answers a refusal
without an error. The polo set's launch on 23 December made 42 calls in 102 seconds, two for each of 16 uploads and
5 saves. The first 32 took 345 ms or more; nine of the last ten came back in 2 to 14 ms. Those nine were most
likely refused, but that is read from the timing: the code of that day threw Cloudflare's answer away and
reported every call as done. Now a refusal is tried again and then logged, and a file that is only
uploaded, on no page yet, makes no call.

**Proven live, 24 Dec 2026, 11:53 to 11:55 UTC.** A private note was written on one colour of the Structure
Polo Set in the CMS and then removed: a colour change to the site, and nothing a visitor sees. After each
save all six of its addresses had to be drawn again, 0.7 to 2.0 seconds to the first byte from Pakistan,
while the control, `rxps/wine`, was still kept. The log of the first save holds one deletion call, 1.5
seconds long, and no refusal. The six answers were the same bytes before and after.

**Not covered.** The website's own lists (Products, the category pages, "More from") still follow the
25 October plan. The garment page's own memory can hold the old data for up to a minute.

**Guard:** `apps/cms/src/forgetGarment.test.ts` replays the Portland case with the real serving code, with
a control that shows the old garment coming back when only the store is emptied.

### D66 · The About page shows today's works first, tells the family once, and holds nothing still — amends D36 and the rework of 28 November

**Decision (owner, 24 Dec 2026):** he found the page "incomplete" and chose all four reasons offered: too
empty with too much text, today's factory missing, proof and numbers missing, and "broken while
scrolling". From a private demo of three complete versions beside that day's page he picked **A, "The
factory today"**, and said yes to every changed word, English and Russian, old beside new.

**The page now, in order.** The front of the works. The answer and its byline. "On the floor today.": five
photos, each with the number it proves under it. "Four generations on.": a person at a time, picture, years
and story, then RUN APPAREL itself and the hall where balls are stitched. "What we make.": six garments,
each the way to its page. Audits and certificates, each mark beside its holder, on ink. "What a first
order takes.": the minimum, then sample, approval, order and shipping on one measured line.

**What stays out.** The mission quote, word strip, figures band, facts table and department cards he
removed on 28 November. The numbers came back as captions of photos, not as a band.

**His other answers that day**

- Of four details cut from the story, only the 200,000 footballs a day came back.
- Two small lines say what a picture cannot: "The building today", over 1992, and "An old leather
  football. Its date is not known." They are the only words on a photo, on a paper label.
- His own name and job title stay, without a photo of him: the picture there is the showroom.

**Decided from the evidence, not asked**

- The two portraits stand cut to one frame, 4:5 from 720px and a square on a phone, so the four generations line up. On 5 November he asked for
  them whole, one screen each; he chose this from the demo.
- "With their father, they start DURUS INDUSTRIES", not "they found": beside "they", "found" reads as the
  past of "find".
- IMAC is named in full. A buyer does not know the letters, and child labor is what it checks. *(The claim
  left this page and the ball guide on 25 December 2026: D68.)*
- Of his two old balls, the one without a maker's name: the other is stamped "ARIEL".

| | 24 Dec, live | Version A |
|---|---|---|
| Lines of text cut off while scrolling, 1440x900 / 390x844 | 11 / 4 | 0 / 0 |
| Screens more than half empty, of the five sizes together | 25 of 87 | 0 of 80 |
| Emptiest screen | 68% | 33% (Russian 40%) |
| Pictures | 3 | 19 |
| Length at 1440x900 / 390x844 | 9.4 / 8.6 screens | 6.5 / 11.2 screens |
| Largest paint on this Mac, phone (Lighthouse, each good run) | 2,265 and 3,008 ms | 2,181, 2,183 and 2,199 ms |
| Largest paint on this Mac, computer (Lighthouse, median of 3) | 667 ms | 526 ms |

**What it cost.** The page is heavier: a sharp phone scrolling to the end takes 820 KB of pictures where
it took 266, and Lighthouse's phone 696 KB in all against 517. Every photo therefore has an AVIF twin
(1,132 KB without them), sized for its place. The phone page is 2.6 screens longer.

**Guard:** `apps/cms/e2e/aboutScroll.spec.ts` in Chromium, WebKit and Firefox (all seven of its scrolls
failed on the live page of that day), `apps/cms/e2e/aboutFactory.spec.ts`,
`apps/cms/src/lib/aboutPages.test.ts` (the approved sentences, who founded what, no picture claiming a
year) and `apps/cms/src/factoryPhotos.test.ts` (every file and its twin).

## 2026-12-25 — every wait short, honest and calm

### D67 · Five waits fixed; the woven loading system stays — amends D51 and the curtain of 17 December 2026

**Decision (owner, 25 Dec 2026, picked with the question tool from films of the live site beside each
fix):** "Page taps", "Garment page box", "3D on home and family" and "Sending a form", all four; the
curtain: "Skip it for returners"; the new words: "Yes, use them".

| Wait, on the live site 24 Dec 2026 | Before | Now |
|---|---|---|
| A tap to another page: threads over a page that has arrived | 0.47 s, 0.76 s at worst | 0.22 s |
| A garment opened again: the "Working" box | flashed for 0.29 s, 6 of 6 | not shown under 1 s |
| 3D on home, family and guide pages, fast line / Slow 4G | 5 to 12 s / 21 to 22 s, no number; endless if the bytes stop | the true percent; after three tries, "Try again" |
| Sending a form that is never answered | no limit | 30 s of silence, then it says so |
| The curtain for somebody who has been here before (computers) | hid a page ready at 0.1 to 0.7 s until 0.75 to 1.4 s | no curtain |

**How each works.**

- **Threads:** when the page is there every thread lets go at once. Those still being laid go back the way
  they came; laid ones pass on through. They left one after another, and only once all were laid.
- **The box:** hidden, not absent, for its first second, so the picture keeps its place. A tap on the
  garment shows it at once.
- **The website's 3D** uses the garment pages' own download, shared as `@run-apparel/shared/download` (an
  entry of its own: the Workers compile the package's main one, which has no browser types). The total
  comes from the model's first 12 bytes. Carrying it in the garment data instead would have changed that
  data's fingerprint and left every region to draw every garment again. model-viewer's own bar is off: it
  jumped to 75% and stood there.
- **The curtain** reads whether the stylesheet came from the browser's own cache. Nothing is stored, as
  the owner ruled on 9 October 2026. A release that changes the stylesheet shows it once more. The first
  version missed Safari, which gives a kept file no size at all (found live on 25 December, fixed the same
  day). A private window keeps nothing, so it always gets the curtain.
- **The form's two messages** no longer speak of files: "Your files reached us" was said to a buyer who
  had sent none.

**Measured and left alone.** A tap on a garment card (name and buttons at 0.2 to 0.4 s), the HD picture
(0.1 to 0.5 s), About's photos at a normal scroll, the garment page's own download, which already said the
truth. **Tried and dropped:** asking for a garment's 3D earlier. It already starts as the picture lands, and
asking with the page itself made the picture 0.4 s later on Slow 4G.

**Known.** About's first photo comes about 4 s after its words on a phone on Slow 4G; it already has the
highest priority. The 3D files themselves are the rest of the wait, and none is made smaller for speed.

**Guard:** `apps/cms/e2e/navWeave.spec.ts`, `apps/cms/e2e/liveGarment.spec.ts`, `apps/cms/e2e/inquiry.spec.ts`,
`apps/cms/e2e/firstArrival.spec.ts`, `apps/cms/src/lib/preloader.test.ts`,
`apps/viewer/src/components/WorkingBlock.test.tsx` and
`packages/shared/src/browser/fetchWithProgress.test.ts`. Seven of the new tests ran on the old code first, and each failed there.

## 2026-12-25 — the soccer balls: new files, plain names, and TORO

### D68 · Five balls, each with plain colour names that are Russian on Russian pages — amends the names of 5 October, 23 December and D66

**Decision (owner, 24 Dec 2026, a package of files and approved texts; 25 Dec, picked with the question
tool).** The four balls get new 3D files, pictures, films, colour names, dots and texts, and TORO (R-TRO,
12 panels, five colours) becomes the fifth.

- **Plain colour names for the balls** ("Red / Maroon"), not the sport words of `colourNames.ts`: "Varsity
  Navy / Basketball" read like another sport. Addresses stay, so KURA's `/red-navy` is called Red / Plum.
- **Russian colour names for the balls only.** Garments keep English names on Russian pages, as decided on
  23 December. The names live in `packages/shared/src/balls.ru.ts`, keyed by the exact English.
- **A ball's title, search text and picture text have their own form** (`packages/shared/src/balls.ts`), held
  word for word to `packages/shared/src/balls.approved.json`, which a script copied from the owner's files.
- **The IMAC claim leaves the ball guide and the About page.** It can come back with a certificate that carries
  the company's name and a code. The history paragraph about the Atlanta Agreement stays.
- **"This color is not on our website"** replaces the QR message on every product. It is saved on each of
  them, so `retiredMessageOf` (`apps/cms/src/collections/Products.ts`) shows the new words for the old.

**The five 3D files are over the project's 256 MiB picture budget** (278 to 709 over all colours; one colour
needs 56 to 165, and the heaviest live garment, r-avn, 248 over all its colours). The owner's rule was not to compress them again. So each
is allowed by exact size (`REVIEWED_OVER_BUDGET`, #1102), and the garment page lets go of the colours a visitor
has left once a model is over the budget (`apps/viewer/src/lib/colourMemory.ts`). Measured in WebKit on the Mac
after tapping every colour three times, the middle of three runs: KURA 1,103 MB, the old KURA file 1,078 MB. One
run with the new file but without this gave 2,189 MB. The highest single reading in these runs was 1,234 MB
(Kaizen), against 1,183 MB for the old KURA. On an iPhone simulator all five balls went through it without a reload. No garment is over the
budget, so none changes.

**Kept by choice.** The films are larger than the November ones (AV1 up to 3.15 MB), and their likeness to the
masters is not measured: the masters are with the designer. The sports accessories description says "bags, caps
and socks" without gloves, because the whole line passes 160 characters. The shipping guide's
TARIC source line opens the tariff of 1 January 2027, read on 25 December 2026: that is the date the new sentence
speaks of.

**The way back.** `node scripts/update-balls.mjs restore <copy.json>` puts the four balls back from the copy the
script wrote before it changed them; the old files are all still on the media host. TORO goes back to draft in
the admin.

**Guard:** `apps/cms/src/ballsStayCurrent.test.ts` fails if an old file, count or claim returns;
`packages/shared/src/balls.test.ts` holds all 25 colours to the approved words;
`apps/viewer/src/lib/colourMemory.test.ts`.

## 2026-12-25 — twenty-seven Stitch suggestions: what was built and what was left alone

### D69 · Stronger edges, glossary links and guide answers yes; no picture download

**Decisions (owner, 25 Dec 2026, asked with the question tool, with a picture of the edges today beside the new ones):**

1. **The category buttons and "Ask about …" get the edge the outline buttons have** (`--line-control`, 3.6 to 1 in
   light and 5.1 in dark, where `--line` gave 1.43 and 1.66). WCAG 1.4.11 does not demand it, because their
   words already say what they are; he chose it because it is easier to see.
2. **The first GSM, tech pack, grading, MOQ and Incoterms in each guide links to the glossary**, English and Russian
   (`apps/cms/src/lib/glossaryLinks.ts`). Not where the word means something else: the dyeing and testing guides grade
   a color change. MOQ stands in no guide's paragraphs today, so it links nothing yet.
3. **Every guide gets a short answer**, headed "In short" / «Коротко», in a box under its opening lines: 30 English and
   30 Russian, all read and approved by him the same day beside a picture of the box. Google's page (updated 2 Dec
   2026) says its AI answers need no special text; he chose them anyway. He was told that on a phone the box puts
   "Start a conversation" about 270px further down. `apps/cms/src/lib/guideAnswers.test.ts` holds each to its guide.
4. **No download button in the full-screen picture.** The garment page has "Share link" and "Print or save PDF".

**Decided from the evidence, not asked:**

- The source page of an inquiry stays blank where the browser keeps no list of its own pages (D62). Today's Firefox (162)
  and Safari (27.2) keep one, so the gap is older iPhones only and closes by itself.
- The certificate window stays as it is: 56 to 104 ms on a phone and a computer slowed four times, 5 taps each on the live
  site, where the suggestion said 240 to 296. The limit is 200.
- The garment page's reload after a release gap keeps its three tries a tab. It is not a loop: with the browser's
  storage off it only waits, longer each time, and asks for nothing.
- The IMAC line stays off the About page and out of `llms-full.txt` (D68).

**Found on the way:** a first Send that finds a mistake could send the corrected form by itself, and one that waited
longer than 8 s lost its robot check (#1104). Three more choice buttons drew their high-contrast ring exactly like
the keyboard's focus. On a 320px phone the Russian loading numbers ran up to 41px past their box.

**Guard:** `apps/cms/e2e/turnstile.spec.ts`, `apps/cms/e2e/garmentQuotePicker.spec.ts`, `apps/cms/e2e/inquiry.spec.ts`,
`apps/cms/e2e/journalFilter.spec.ts`, `apps/cms/e2e/sportFilter.spec.ts`, `apps/cms/e2e/languageNote.spec.ts`,
`apps/viewer/e2e/stall-webgl.spec.ts`, `apps/viewer/e2e/working-block.spec.ts`, `apps/viewer/e2e/small-layout.spec.ts`,
`apps/viewer/e2e/forced-colors-camera.spec.ts`, `apps/viewer/src/llmsTxt.test.ts`,
`apps/cms/src/lib/searchVisibility.test.ts`, `apps/cms/src/lib/proofDetails.test.ts` and
`apps/cms/src/lib/glossaryLinks.test.ts`. Each new test ran on the old code first and failed there.

## 2026-12-25 — what each date on a guide stands for

### D70 · "Last updated" for the words, "Laws and rules checked on" for the law

**Decision (owner, 25 Dec 2026, asked with the question tool, with the exact English and Russian words):**

1. **The author block says "Last updated" / «Обновлено»**, not "Last checked" / «Последняя проверка», on the 30 guides,
   About, Factory and Careers. Its date was always the day the words last changed (`changed.on`,
   `apps/cms/src/lib/bylines.ts`), as the guide on how the guides are written says. Google's page on dates (updated
   10 Dec 2025) suggests "Last updated". Policies keep "Last reviewed": theirs is the day he approved the words.
2. **The line under the title says what was checked**: "Laws and rules checked on 5 November 2026." / «Законы и правила
   проверены 5 ноября 2026 г.» A section checked on another day adds "in this section" / «в этом разделе» (today the
   soccer ball sections of the shipping and compliance guides).

**No date moved.** A law date moves only when the laws are read again (`legal` blocks, `apps/cms/src/lib/guides.ts`).

**Not checked:** no native Russian reader has read the Russian words.

**Guard:** `apps/cms/src/components/site/GuidePage.test.ts` draws all 60 guide pages: every date must say what it stands
for, and none may end «г..», which 12 Russian guides did. Both tests ran on the old code first and failed there.

## 2026-12-30 — twenty-five Loop suggestions: large text, high contrast, search and link pictures

### D71 · Every link picture has a picture, "football" finds soccer, and a chosen button has an edge

**Decisions (owner, 30 Dec 2026, asked with the question tool, old beside new):**

1. **Every share card carries a photo or products** ("try using image in them as visuals attract more audience"), and the
   sports accessories card four balls, as the other ranges have four garments. The photos are the site's own
   (`PAGE_PHOTOS`, `apps/cms/src/lib/shareImages.ts`), never one labelled as made by AI. He approved all 125 changed files.
   Nineteen files had been older than their page: the activewear one still offered 50 pieces per style for 250. Each file's
   words are now noted when it is drawn (`apps/cms/src/lib/shareImages.drawn.json`) and a test compares them.
2. **Search learns words it never shows**: "football" finds soccer as well as American football; легинсы, леггинсы, лосины,
   тайтсы, ветровка, виндбрейкер, велотрусы, велошорты and кофта find their garments (`ALSO_TYPED`, `garmentSearch.ts`).
3. **A chosen form or sport button gets the olive edge** the product filter's has: lime on paper is 1.11 to 1.
4. **PostHog has a channel rule**: a visit that began on an address with `googsrc=ai` counts as "AI". Google adds it to links in
   its AI answers for UK visitors. Undo: delete the second rule in PostHog's project settings, "Custom channel types".

**Decided from the evidence, not asked:**

- **Search robots read a garment's colours in English on Russian pages**, as visitors do (D68). The worker's own translation
  table, written before D68, is deleted; a ball's colours stay Russian.
- **A chosen button in high contrast is `Highlight` with `forced-color-adjust: none`.** Chrome and Edge paint a plate of the page's
  colour behind text, which hid the words of every chosen button on the site (Microsoft's Fluent UI page gives this cure).
- **The five families stand in one row from `90em`**, not 1440px: with the browser's text at twice the size the names broke.
- **The faded foot of the order steps goes on a screen under 480px tall**, which is a zoomed computer or a phone held sideways.

**Half true in Loop's text:** the garment page's specs are cut only while a note is open (at least 9 of 55 garments); no button of the full-screen
picture left the screen, but the picture shrank to 55px; a colour click on /products took 96 to 136 ms on a computer slowed four
times, not 496, and the three hover rules were half of it; Google does send a referrer from its AI links, and the browser may drop it.

**Not checked:** a real Windows computer in high contrast (Chromium's and Firefox's own emulation was used), and no native Russian
reader has read the search words.

**Guard:** `apps/cms/e2e/zoomAndContrast.spec.ts`, `apps/viewer/e2e/zoom-and-contrast.spec.ts`,
`apps/viewer/e2e/productFilm.spec.ts`, `apps/cms/e2e/liveGarment.spec.ts`, `apps/cms/src/hoverRules.test.ts`,
`apps/cms/src/lib/shareImages.test.ts`, `apps/cms/src/lib/catalogFilter.test.ts`, `apps/cms/src/lib/glossaryLinks.test.ts`,
`apps/cms/src/lib/inquiryAttribution.test.ts`, `apps/cms/src/fields/TemplateRequestDecision.test.ts`,
`apps/viewer/worker/preview.test.ts` and `apps/viewer/src/styles/tokens.test.ts`. The new browser and logic tests ran on the old
code first and failed there.

## 2026-12-30 — twelve more Loop suggestions: a busy database, search, pictures and words that were cut

### D72 · Search reads what a keyboard can type, a stage grows with its words, and a refused read is asked again

**Decided from the evidence, nothing asked** (no visitor reads a new word; the Russian search words are the ones he approved
for the garment pages on 23 Dec):

1. **A database read refused for a moment is asked again, for 4 seconds at most** (`apps/cms/src/lib/askAgain.ts`). Sentry held
   46 failed reads in 30 days: 42 were our own backup before a release, about 3 seconds long, and 4 were lost connections.
   Cloudflare repeats a read twice by itself, too soon to outlast a backup. Saves are never repeated: one could be stored twice.
   If the catalogue still cannot be read, an inquiry keeps the addresses of the garments the buyer chose.
2. **Search treats every dash, apostrophe and raised 2 as the keyboard's**, and finds a garment by its Russian fabric, weight,
   fit and features. Over the 60 live garments: "160-220" 0 → 3, "men’s" 33 → 38, хлопок 0 → 10, г/м² 0 → 54, as in English.
3. **From 900px a photo stage is a screen high at least**, no longer exactly. The fabric guide's heading was cut by 130px at
   1280 x 720 with ordinary text, 193px in Russian.
4. **The note that the full-screen picture did not load is a native modal `<dialog>`**: base-ui's code is in the file that did
   not come. The picture itself opens fitted each time, and a phone that turns keeps the same part of the garment in view.
5. **A product-line page's sitemap entry goes by the garments it shows** (`garmentsOn`, `apps/cms/src/lib/familyPages.ts`, which
   the page reads too): 682 pictures too many and 260 too few on 12 pages before.
6. **CI installs lychee**, pinned as in `guide-sources.yml`, so the link checker's own test no longer skips itself.

**Half true in Loop's text:** the garment page did repeat its data request (once); the admin's visits table was closed to the
keyboard in Safari only; the quote picker's list closed on Tab and stayed
open only on Shift+Tab; the language note's button never left the screen, its words only used up its padding; 52 of 60 garments
have a weight range, not 63.

**Left alone:** a search for a range no garment has ("200-240") still finds nothing; matching overlapping ranges was not asked for.

**Guard:** `apps/cms/src/lib/askAgain.test.ts`, `apps/cms/src/lib/keptRenderDedupe.test.ts`,
`apps/cms/src/endpoints/publicViewer.test.ts`, `apps/cms/src/lib/catalogFilter.test.ts`, `apps/cms/src/lib/searchVisibility.test.ts`,
`apps/cms/src/adminScreens.test.ts`, `apps/cms/src/toolVersions.test.ts`, `apps/cms/e2e/photoStageNarrow.spec.ts`,
`apps/cms/e2e/languageNote.spec.ts`, `apps/cms/e2e/garmentQuotePicker.spec.ts`,
`apps/viewer/src/components/HdImageDialog.test.tsx` and `apps/viewer/e2e/hd-image.spec.ts`. Each new test ran on the old code first
and failed there.

## 2026-12-31 — the home title loses "in Sialkot"

### D73 · A shorter home title in both languages — amends D58

**Decision: the home title reads "Private Label Sportswear Manufacturer, Pakistan | RUN APPAREL" and
its Russian twin "Производитель спортивной одежды СТМ, Пакистан | RUN APPAREL" (owner, 31 Dec,
question tool).** Why: Bing Webmaster rated the 72-character title "too long" (High) that day. It is
61 characters now, 47 before the bar. The plain line under the slogan still names Sialkot. Keeping
the title was recommended, because D58 put the place in it after 10 buyer searches; the owner chose
the shorter one. **Look again mid-January** at the buyer searches: the internal links of 28 and 29
December land in the same weeks, so a move cannot be put down to one of the two. **Undo:** revert
this change.

## 2026-12-31 — Loop's 11 suggestions of that day

### D74 · The search knows plain colour words, and large text keeps to its place

**Decision (owner, 31 Dec, question tool): fix 10 of Loop's 11 suggestions in one release; search by plain
colour words; darken the page behind the "picture did not load" note and let a press outside close it;
close the eleventh as not reproduced.** Each was measured on the live site first: 8 true, 2 partly true.

- **Colour search:** "blue", "pink", "navy" and "black" found 0 of 60 garments, and "red" found 35 by
  "tailored" and "tapered". The shown name now gives its measured colour (`apps/cms/src/lib/colourSearch.ts`
  reads `colourNames.ts` backwards), in English and Russian, and a colour matches as a whole word. 🟡 **Never
  put the shown names in the search:** "Basketball" is an orange and "Tennis Ball" a lime, so a search for a
  sport would find clothes by their colour. Loop had asked for exactly that.
- **The language note** takes the address's `?` and `#` along, so a buyer's quote list survives.
- **Text at 200%:** the works' name on the home map stands under the map, the 3D hint wraps, and the
  footer's question stacks (its limit is in em now). At the usual size nothing moved.
- **High contrast:** the FAQ's plus and minus are characters.
- **Admin:** a failed Retry can be ticked again, the form shows the row as it now is, and the two panels
  keep one status line and the focus.
- **Heartbeat:** the test that compared a list with itself reads the workflow.

**Not reproduced:** "the menu bar hides the focused control": 0 hidden in 192 tries, Chromium and WebKit,
forward and back; the same test saw a planted fault (`scroll-padding-top: 0`).

**Left alone:** the quote picker on /contact still searches the shown names only.

**Guard:** `apps/cms/src/lib/colourSearch.test.ts`, `apps/cms/src/lib/catalogFilter.test.ts`,
`apps/cms/src/collections/uploadHooks.test.ts`, `apps/cms/src/adminScreens.test.ts`,
`apps/cms/src/fields/TemplateRequestDecision.test.ts`, `apps/cms/src/heartbeatMonitor.test.ts`,
`apps/cms/e2e/zoomAndContrast.spec.ts`, `apps/cms/e2e/languageNote.spec.ts` and
`apps/viewer/e2e/hd-image.spec.ts`. Each new test failed on the old code.

## 2026-12-31 — the buyer pages are rebuilt around what the garments are made of

### D75 · Garments, then a sample card, then words

**Decision (owner, 31 Dec, question tool): "Sample card" for all 12 buyer pages in both languages.** The
owner's words: "there is also many empty spaces that just make the page longer", and of two drafts that only
tidied the text, "too plain, too much text", "still too long or empty", "still repeats itself".

- **The sample card** (`apps/cms/src/components/site/SampleBoard.tsx`) shows each fabric, fiber, print, seam and
  trim the page's own garments name, with a count ("7 of 9 products") read from the CMS text. The list is
  `apps/cms/src/lib/materials.ts`; a sample opens in the browser's own popover, with no script.
  The three pages drawn from all five ranges (hoodies, sublimation, small orders) show their 18 most used.
- **Pictures:** only ones that may be shown without naming anyone, and no source or credit is printed (owner,
  31 Dec, later that day). 🟡 A picture found through Google is not free because it can be found. 🟡 **Nothing goes live until every material has a
  correct photo** ("Wait for all photos"): `PHOTO_GAPS` is the factory's shot list, and its tiles say
  "Photo needed".
- **1 January 2027:** the owner supplied pictures with permission and wants only those with no mark, brand or
  name in them. 18 gaps were filled, 3 pictures replaced, and the rest added for the glossary and the guides
  alone (`GUIDE_MATERIALS`, never counted on a buyer page). The owner then sent waffle (the first
  one was not our fabric), jacquard and organic cotton. He then sent what the
  guides' text names too (merino, lyocell, viscose, hemp, textured woven polyester, a drawcord whose pattern is woven
  in, coverstitch); the lockstitch and the snap are drawn (his answer), the snap with our logo. Four he makes and the
  site did not name got a sentence each: hidden print, thermochromic print, slub cotton jersey, pongee lining. The
  ball guide shows the latex, the butyl and the wound bladder, and the ball page the wound one, because all five
  balls have it; the trims guide shows coil, molded and metal zippers, a puller and reflective tape; the fibers guide
  polypropylene. PVC and TPU ball covers stay words (his answer, the same day): they look like the PU one, and our five balls are PU.
  The valve is our own Orbx ball.
  Last, the materials only a garment's own text names: power, spacer and purl knit, sherpa, quilting, synthetic fill,
  garment wash, piping, EVA foam, chamois pad and ball foam, and the silicone leg gripper, drawn because the photo
  spelled another brand's letters. Those, textured woven polyester and the high-density print are counted on the buyer pages. "Puri knit" on R-CAT is purl (the owner's own name for its picture). R-ET's plain drawcord
  is not counted, because our drawcord picture shows patterned ones.
- **Fits are drawn, not photographed** (owner, 1 January 2027): nine shapes in `apps/cms/src/lib/fits.ts`, one
  body in one pose, so the space around it is the fit. They stand under the materials on a buyer page, counted
  from the garments' own fit words, and all nine where the pattern guide explains ease. Redrawn the same day
  as engraved plates (owner: "the new illustrations are better"). The pale cloth is the space between body and
  garment. **Marks, one meaning each** (owner picked light marks, fuller ones on tapered and moisture-wicking):
  a solid arrow is a push or a movement, a two-headed arrow is space, a broken line is a place to compare
  with. No words in a picture, because the site is in two languages. **Our logo is on every garment** (owner), on
  the chest or the thigh, its shape unchanged. 🟡 It makes a copy easy to recognize; it does not stop one.
- **Placement print and moisture-wicking are drawn in the same hand**, for the glossary and, for the print, its
  section of the printing guide (`GUIDE_MATERIALS`); neither adds a tile to a buyer page.
- **"Digital printing" on the Indigo Flow sweatshirt is sublimation, and the X-Milo Pro skin-suit's "full digital
  print" is screen printing** (owner, 1 January 2027), so each is counted there. The skin-suit's own words
  say so since that night, and no longer claim that a print crosses seams "without a join"; "puri knit" on R-CAT became
  purl, and "velcro" on R-ATJ and R-KMJ became hook-and-loop (his answers). The sublimation page no longer shows that suit, and no longer says
  we make sublimated skinsuits.
- **The new Russian words go live before a native reader has read them**, and are corrected after (same day).
- **Every card says what the garment is for** (`apps/cms/src/lib/garmentKind.ts`).
- **Folded, not removed:** the range's words, every question, the guides a sample does not open and the FAQ
  topics. One question, a 3D reference of the buyer's own design, is told beside the garments where their last
  row has room.
- **Gone:** the links the footer repeats directly below, and "Ask about this garment" under each card on
  phones (computers keep it).
- **The other pages, same day:** the guides lose the "Tell us what you're making" box in the middle (the one at
  the end stays), set short sections side by side and show the materials they name; the glossary shows its
  materials; an FAQ answer stands beside its question; the case studies come before their questions; careers,
  community, press and the FAQ drop the closing links the footer repeats.
- **Privacy changed in layout only, not one word** (`apps/cms/src/privacyText.test.ts` holds both languages).
- **The minimum order leaves the label**, because the first sentence and the table both say it.

**Measured** the same way on both sides that day by a throwaway script (page height after a full scroll in
Chromium, the live footer's height on both), with the 60 live garments, 12 pages, 2 languages: 25 to 39%
shorter on a phone (390px), 28 to 41% on an upright tablet (768px), 33 to 46% on a computer (1440px).
Again on 1 January 2027 with the fits and the last pictures: English 25.4 to 35.8% on a phone and 28.5 to 41.9% on
a computer, Russian 25.2 to 37.1% and 29.3 to 42.8%. The jackets page's tall hoodie photo gave way to the wide one of
the sewing floor, or the last pictures would have left that page at 24.4%. The small
orders and sublimation pages leave the fits out, or they would miss the owner's 25%.

**Not decided here:** the footer, which stays the same on every page (17 October 2026).

**Guard:** `apps/cms/e2e/familyLength.spec.ts` and `apps/cms/src/lib/materials.test.ts`.

### D76 · Large text: headlines grow, and never split a word

**Decision (owner, 1 January 2027, question tool): "Yes, grow, never split".** With the browser's text at 200% the
page's words doubled and its title and the footer's question stayed the size they were (Loop, 1 January 2027).

- The title and the question add `1.5 * (1rem - 16px)`: nothing at the usual text size. Each stops where its
  longest word fills the screen, so a phone's title hardly grows.
- Loop's own two fixes were not used: on phones they cut words in half, and they changed the usual size too.
- On the home page's map "SIALKOT" stood across "JAPAN" at 125 to 200% text; it now stands under the map there.

**Guard:** "the title and the footer's question grow" in `apps/cms/e2e/bigText.spec.ts`, and the works' name in
`apps/cms/e2e/zoomAndContrast.spec.ts`.

## 2027-01-02 — what Stitch Loop and Semrush found, tested and fixed

### D77 · Headings grow on every page, sample cards hold the keyboard, and what a wear test is

**Decisions (owner, 2 January 2027, question tool):** headings on "every page", not only the guides; "Add all 113"
material and fit pictures to the sitemap; the clients' quotes stay as they are; the fabric testing guide explains
wear testing, with what we do in the owner's own answers (every new style, a new fabric, and when a buyer asks; our
staff, athletes and fit models; fit, movement, seams and stretch; the length varies).

- **Section headings** (`apps/cms/src/components/site/SectionHeading.tsx`) grow with the reader's own text and stop
  where the longest word fills its column. At 200% text, 28 live pages measured that day: 162 split words at 320px
  and 38 at 1920px before. Nothing changes at the usual text. 🟡 A no-break space holds two words together, so the
  pair is measured as one. 🟡 Two are left out:
  `.works-ask__heading`, whose box takes its width from its words, and the family names on /products, which share
  their row with a button.
- **Not used:** Loop's heading formula, which cut 106 words in 100 guide headings at 2560px (D76: "never split");
  its two sample-card fixes, which needed a script; and its stacked quotes. W3C's own page on Reflow passes a strip
  that slides sideways when each panel fits 320px, and ours are 224px.
- **Sample cards** are the browser's own modal dialog, opened with no script; a browser without button commands opens
  a popover as before (`docs/DECISION-UI-LIBRARIES.md`). 🟡 A modal is not `:popover-open`: our own pointer rises
  above both (`packages/shared/src/cursorRules.ts`). 🟡 The card's body takes the focus (`autofocus`): on its guide's
  link, a phone held sideways opened the card at its foot, and the link fetched the whole guide ahead.
- **Filters:** one line, always on the page, tells a screen reader the result; two of the old ones went away with the
  folded bar on a phone. **FAQ:** the question counts stood over the questions at 200% text. **Quote list:** each
  remove button names its colour.
- **The sitemap** lists the files each page shows (`apps/cms/src/lib/materialPictures.ts`): the large picture on buyer
  pages and guides, the small one on the glossary. 🟡 The site-only Worker stands at 17,999 of its 18,000 KiB. The
  picture lists first brought both glossaries and the Russian notes along (18,212), so words join pictures in
  `samples.ts` alone, and the sitemap's builder left `searchVisibility.ts`, which every page's layout loads, for
  `sitemapEntries.ts`. The next change of any size has to make room first.
- **Semrush:** "Make your page crawlable" was its free plan's limit of 100 pages; Google has both pages. "Private
  label sportswear manufacturer pakistan" stays the home page's phrase. Never "starts at 50".

**Guard:** `apps/cms/e2e/bigText.spec.ts`, `apps/cms/e2e/familyLength.spec.ts`, `apps/cms/e2e/catalogFilter.spec.ts`,
`apps/cms/e2e/garmentQuotePicker.spec.ts`, `apps/cms/src/components/site/SectionHeading.test.ts` and
`apps/cms/src/lib/searchVisibility.test.ts`. Each new test failed on the old code.

### D78 · One garment under the 3D, and Loop's eight of 2 January

**Found (owner's screenshot, 2 January 2027), measured on the live site:** all 24 buyer pages drew the still behind
the live 3D. `products.css` faded the `display: contents` `<picture>`, which has no box, and `heroGarment.spec.ts`
read that same wrapper, so it passed. The 3D's five buttons also broke onto two or three lines on 30 of 35 pages at
desktop size (the home page too on a phone): placed from its middle, the bar could only be half the frame wide. Both
are CSS; `apps/cms/e2e/oneGarment.spec.ts` checks the four kinds of page, on what is drawn and not on one element's
style. 🟡 Only pictures on media.wear-run.com get the `<picture>` wrapper, so a browser test has to build that shape.

**Decisions (owner, 2 January 2027, question tool):** fix both; release together with Loop's eight suggestions; build
the material cards' garment links; let a card's clipped words scroll; describe the large material pictures "Picture of
…" ("Изображение: …"); fit the headings that did not grow "one by one".

- **Sample cards:** the count ("7 of 9 products") opens onto those garments' links, closed until asked, with no
  script and no new words.
- **Product cards:** an open card's words scroll, ending above the colour's name, and the card rises higher with
  larger text. At 200% text 56 to 60 of 60 cards had cut them. The site's smooth scroll must leave the wheel to an
  overflowing card (`apps/cms/src/components/site/SmoothScroll.tsx`). Safari gives a scrolling box no keyboard stop.
- **Headings:** growth on every `.display--section` was tried on the live site and split words on the home page, the
  journal and the FAQ, so it is opt-in (`.display--grows`: garment pages, factory figure, product groups; the
  about figures grow within their column, and film page titles keep their size, which grown split them); the facts and the journal's and case studies' lead titles use `SectionHeading`. The works box
  and FAQ topic names keep their size: their boxes collapse or split. The site's titles grow from 1.4x to about 1.7x
  at 1440px, stopping where an 11-letter word would fill the column; phones and garment names do not change.
- **Also:** the quote picker wraps inside a 320px phone; its search box names a list only when one is there; the
  Russian "view in 3D" label is character for character its name; four style tests read every stylesheet from the
  folders (`scripts/stylesheets.mjs`) instead of lists.

**Guard:** `apps/cms/e2e/oneGarment.spec.ts`, `apps/cms/e2e/productTickets.spec.ts`, `apps/cms/e2e/bigText.spec.ts`,
`apps/cms/e2e/garmentQuotePicker.spec.ts` and `apps/cms/src/components/site/SampleBoard.test.ts`.

### D79 · Ball panels are cut first, then printed

**Owner, 2 January 2027.** For every ball we make: the cover is laminated, the panels are cut, and the cut
panels are screen printed. Four guides said the opposite, in both languages (ball, printing, cutting, machinery);
he approved each new sentence beside the old one. FIFA's own description, print and then cut, stays as FIFA's.
For garments the cutting guide now says the fabric is printed before it is cut, no longer "or the panels".
In Russian a wound bladder is «с нитяной обмоткой», never «намоткой» (his yes, 30 December 2026).

**Guard:** "a ball’s panels are cut first, then printed" in `apps/cms/src/lib/guides.test.ts`.

### D80 · The long ORBX film has a page of its own, with YouTube's player in our design

**Decision (owner, 2 January 2027, question tool): "Our design around YouTube".** `/videos/orbx-how-it-is-made` and
its Russian twin. **A draft until both films have their YouTube address, and the owner has seen the page and approved
its words and the privacy lines.** It opens on the
layers in a line with no ground of their own; while the film plays, the player lies on a paper card like the
products', with the step, the time and a bar of the 12 steps under it ("paper card", chosen from three). The
silent loop he also chose is on hold that day with the rest of the opened ball.

- **Nothing goes to YouTube before the visitor loads the film or has accepted the cookie question.** A player that
  came with an Accept goes again with a Decline. `https://www.youtube-nocookie.com` is in `frame-src` and nowhere else.
- **We never start it, and the page lays nothing over it.** YouTube counts a view only from its own play button and
  refuses anything in front of the player (its help page 171780 and its Required Minimum Functionality, updated 3
  December 2026, read 2 January 2027). So a step jumps only once the visitor has started the film, and the phone's
  contact bar and our own pointer step aside. 🟡 Three things of the whole site can still pass over it: the menu, while
  the page scrolls, and the cookie question and the language note, until each is answered.
- 🟡 **The site's `Referrer-Policy` is `same-origin`, and YouTube shows "error 153" to a page that sends no
  address.** The frame carries its own `referrerPolicy`.
- 🟡 **A picture or film that carries its own paper and grid never lies on the page's** (his rule that day). The
  player's corners stay square: rounding them would cut a part of the player off.
- 🟡 **The steps speak to the player by messages**, the way YouTube's own script does, because that script would need
  `script-src`. YouTube does not document the messages: tried with the real player on 2 January 2027 (2 s to 51 s).
  If they ever stop, the steps stay plain text, the card shows no time, and the film still plays.
- **The privacy notice** gives YouTube sentences of its own, beside those about the five services an Accept starts:
  a Decline takes the player away but cannot remove what YouTube stored under its own address. What YouTube says of its privacy-enhanced mode is from help page 171780, read the same day.
- **To Google:** `VideoObject` with the player's address and the 12 steps as `Clip`s, each opening the page at that time.

**Guard:** `apps/cms/e2e/ballFilm.spec.ts` (with a stand-in film until the real address is in) and
`apps/cms/src/lib/ballFilm.test.ts`.
