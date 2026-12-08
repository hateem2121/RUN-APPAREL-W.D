# DECISION — keep the 3D model files out of search results

**In plain words:** Search engines should list our garment pages and pictures, never the raw
3D files behind them.

**Decided 2026-12-06 by the owner.** Short version:

> **One Cloudflare Response Header Transform Rule per zone adds `X-Robots-Tag: noindex` to
> `.glb` files on `media.wear-run.com` and `media.wear-run.help`, and to nothing else. No
> robots.txt `Disallow`, and no Bing "Block URLs".**

The full plan, with every measurement and every page read, is
[the 2026-12-06 plan](superpowers/plans/2026-12-06-media-glb-noindex.md). This file keeps the
verdict and the reasoning, so a later session can check the reasoning instead of re-deriving it.

## Why it came up

On 2026-12-06 a Bing search for `site:wear-run.com` showed `.glb` files among about 53
results (the plan, section 1). A buyer who clicks one gets the hotlink block page
(a Bing referer reads 403). Google had crawled the kaizen model but not indexed it. The model
addresses are published inside each garment page's data, which is the likely way in (an
inference, not a measurement); the sitemap lists no `.glb`.

## What was chosen, and what was not

| Option | Verdict | Why |
|---|---|---|
| Response Header Transform Rule, `.glb` only | **Chosen** | Free plan, applied at the edge, one switch to undo; models and posters keep every other header |
| robots.txt `Disallow: /*.glb$` | Declined | A blocked address can stay listed without text, and a blocked crawler can never read `noindex` (Google's "Block indexing with noindex" page). Never add it beside the header either |
| R2 object metadata | Not possible | R2 stores six HTTP headers; `X-Robots-Tag` is not one |
| A Worker in front of the media host | Declined | New code in the path of every model and poster for one header |
| Snippets | Not available | Not on the Free plan |
| Bing Block URLs | Declined by the owner | It hides an address for 90 days only; the owner waits for the recrawl |

**Both hosts** (owner): the public pages use `media.wear-run.com`, the admin and older links
use `media.wear-run.help`, and both serve the same bucket.

**Risk group 3** (owner): a rule on a live zone is a domain setting. So the rule goes live only
after a fresh review against the plan reports `GAPS: 0`, the checks pass, and the owner says yes.

**Created by a session through Cloudflare's API** (owner), once access is given: one
`POST /zones/{zone_id}/rulesets/{ruleset_id}/rules` per zone with the body in
`infra/cloudflare/media-glb-noindex.wear-run.com.json` or
`infra/cloudflare/media-glb-noindex.wear-run.help.json`. 🔴 Never a `PUT` on the ruleset: it
replaces the whole list and would drop the rule that sets CORP on every poster and model.

## Why a second rule on the same host is allowed here

`docs/CLOUDFLARE-SETUP.md` says to add media headers to the existing rule, never a second rule,
because this domain joins the same header from two rules with a comma. That rule matches the
whole host: putting `X-Robots-Tag` in it would take every poster out of Google Images, and
narrowing it to `.glb` would strip CORP from every poster. The new rule sets one header that no
media response carried on 2026-12-06, so nothing can be joined. The note in
`docs/CLOUDFLARE-SETUP.md` now says "never two rules that set the same header" (reworded on
2026-12-08, once the rules were live).

## How it is checked

`node scripts/media-noindex-check.mjs` reads the model, poster and render the live payload
names, with plain GETs, on both hosts. It fails if a model lacks `noindex` or answers anything but
exactly `noindex`, and if a picture carries any `X-Robots-Tag` at all (`none` means "noindex,
nofollow", so it counts). On 2026-12-06, before any rule existed,
it failed on the two model lines and passed the four picture lines (exit 1): its negative
control. Its tests (`scripts/media-noindex-check.test.mjs`) also refuse a rule body widened to
the whole host. The steps, the undo and the after-checks are in `docs/RUNBOOK.md`, "Model
files kept out of search results".

**Live since 2026-12-08**, after the owner's yes: both rules added through the API, each
ruleset read again with exactly one rule more and every older rule unchanged, and the check
printed `PASS: 6 passed, 0 failed` (exit 0). Since then `scripts/zone-security-probe.mjs` makes the
same check every day from `.github/workflows/uptime.yml`, on both hosts. The rule ids, needed
for the undo, are in the owner's private run notes, not in this public repository.

## What would change this decision

- A move off the Free plan makes Snippets or regular expressions available. Neither is needed
  for one fixed header, so that alone is no reason to revisit.
- If a search engine starts indexing 3D models usefully (Google's indexable file types page
  did not list GLB on 2026-12-06), the owner may want models findable after all: delete the
  two rules (RUNBOOK) and this file's verdict with them.
