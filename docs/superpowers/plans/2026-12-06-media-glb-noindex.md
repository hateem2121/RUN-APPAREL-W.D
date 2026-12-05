# Keep the 3D model files out of search results (plan, 2026-12-06)

**Status: plan only. Nothing live was changed and nothing in Cloudflare was opened.**
The owner asked for it on 2026-12-06 ("Yes, plan it") and reviews it before anything goes live.
**Risk group 3** for the live step (owner, 2026-12-06): see section 9.

**Goal:** a `.glb` file on the media host stops appearing as a search result, while posters and
renders stay indexable (Google Images) and the 3D viewer loads exactly as it does today.

**Recommendation:** one new Cloudflare Response Header Transform Rule per zone that adds
`X-Robots-Tag: noindex` to `.glb` files only. No code deploy, no purge, no cost. Do **not** add a
robots.txt `Disallow`.

## 1. What was measured (plain GETs, 2026-12-06)

| File | `X-Robots-Tag` | Other headers that must not change |
|---|---|---|
| `media.wear-run.com/rxps-2026-09-28-optimized.glb` | none | 200, `model/gltf-binary`, 3,839,756 bytes, `cache-control: max-age=31536000`, `cf-cache-status: HIT`, `vary: Origin`, CORP `same-site`, `timing-allow-origin: https://wear-run.com` |
| the same, with the viewer's `Origin` and `Referer` | none | `access-control-allow-origin: https://wear-run.com`, `content-encoding: gzip`, 2,934,224 bytes on the wire |
| `media.wear-run.com/kaizen-2026-10-31-optimized.glb` | none | 200, 7,937,124 bytes |
| `media.wear-run.com/rxps-wine-poster.webp` | none | 200, `image/webp`, `cache-control: max-age=604800`, CORP `same-site`; with the viewer's `Origin`, `access-control-allow-origin: https://wear-run.com` |
| `media.wear-run.com/rxps-wine-render.webp` | none | 200, `image/webp`, `cache-control: max-age=604800` |
| `media.wear-run.help/rxps-2026-09-28-optimized.glb` | none | 200, `cache-control: max-age=31536000`, CORP `same-site`, `timing-allow-origin: https://viewer.wear-run.help` |
| `media.wear-run.com` model with `Referer: https://www.bing.com/` | none | **403** (the hotlink WAF rule): a person who clicks the Bing result gets a block page |
| a `.glb` that does not exist | none | 404, `cache-control: no-store`, `cf-cache-status: BYPASS` |

`media.wear-run.com/robots.txt` answers 200 with 24 lines of Content Signals comments and no
rule. `media.wear-run.help/robots.txt` answers 404.

**How the engines see the files.**

- Bing: the 2026-12-06 search check found `.glb` files among about 53 results for
  `site:wear-run.com`. Not re-run for this plan, and `media.wear-run.help` was not searched.
- Google: Search Console (`sc-domain:wear-run.com`) shows no web-search data for any page
  containing `.glb` from 2026-09-28 to 2026-12-06. URL inspection of the kaizen model reads
  "Crawled - currently not indexed", last crawled 2026-11-21, robots.txt allowed, referring page
  `https://wear-run.com/products/kaizen/lavender`. The `.help` property: no permission, not checked.
- Where the address is published: `https://wear-run.com/products/rxps/wine` carries the model's
  address in its embedded data, both for a `bingbot` user agent and for a browser one. The
  sitemap holds 229 `<loc>` and 480 `<image:loc>` entries, all `.webp`, and no `.glb`. That Bing
  found the files through the garment pages is an inference, not a measurement.

`node .claude/skills/check-live/check-live.mjs` passed (exit 0) before this plan was written.

## 2. What the official pages say (all read 2026-12-06)

**Google**

- [Robots meta tag and X-Robots-Tag](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag)
  (updated 2026-03-24): for non-HTML files use the `X-Robots-Tag` response header. A header on a
  URL blocked by robots.txt is never found, so it is ignored.
- [Block indexing with noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing)
  (2025-12-10): the resource must not be blocked by robots.txt, or the page can still appear.
  After the header is added, a recrawl "may take months".
- [Introduction to robots.txt](https://developers.google.com/search/docs/crawling-indexing/robots/intro)
  (2025-12-10): a blocked URL that other pages link to can still be listed, without a description.
- [Indexable file types](https://developers.google.com/search/docs/crawling-indexing/indexable-file-types)
  (2026-02-03): GLB and glTF are not on the list.

**Bing**

- [Robots Exclusion Protocol post](https://blogs.bing.com/webmaster/June-2008/Robots-Exclusion-Protocol-joining-together-to-pro/)
  (2008, read in full): the same tags work as an `X-Robots-Tag` HTTP header, for non-HTML files.
- [Robots meta tags Bing supports](https://www.bing.com/webmasters/help/robots-meta-tags-and-attributes-that-bing-supports-5198d240),
  [permanent removal](https://www.bing.com/webmasters/help/how-to-permanently-remove-a-url-or-page-from-bing-or-copilot-37c07477)
  and [Block URLs](https://www.bing.com/webmasters/help/block-urls-264e560b). These pages need
  JavaScript, so their text was read **only through a web search tool's summary**: use the
  `X-Robots-Tag: noindex` header for files that cannot hold a meta tag, do not block them in
  robots.txt, and Block URLs hides an address for 90 days only.

**Cloudflare**

- [Response Header Transform Rules](https://developers.cloudflare.com/rules/transform/response-header-modification/)
  (2026-11-27): set a static header on responses that match an expression; Cloudflare decides
  caching before these rules run; later rules can overwrite earlier ones.
- [Transform Rules availability](https://developers.cloudflare.com/rules/transform/) (2026-08-14):
  on the Free plan, 10 active rules and no regular expressions.
- [Functions](https://developers.cloudflare.com/ruleset-engine/rules-language/functions/)
  (2026-11-27) and [fields](https://developers.cloudflare.com/rules/transform/response-header-modification/reference/fields-functions/)
  (2026-11-26): `ends_with`, `lower` and `http.request.uri.path` are available.
- [Create in the dashboard](https://developers.cloudflare.com/rules/transform/response-header-modification/create-dashboard/)
  (2026-05-05) and [via API](https://developers.cloudflare.com/rules/transform/response-header-modification/create-api/)
  (2026-08-25).
- [R2 object metadata](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
  (2026-11-30) and [R2 S3 compatibility](https://developers.cloudflare.com/r2/api/s3/api/)
  (2026-11-10): the stored HTTP headers are content type, language, disposition, encoding, cache
  control and expiry. `X-Robots-Tag` is not one.
- [Snippets](https://developers.cloudflare.com/rules/snippets/) (2026-08-14): not on Free.
- [Add a rule to a ruleset](https://developers.cloudflare.com/ruleset-engine/rulesets-api/add-rule/),
  [delete a rule](https://developers.cloudflare.com/ruleset-engine/rulesets-api/delete-rule/) and
  [update a ruleset](https://developers.cloudflare.com/ruleset-engine/rulesets-api/update/)
  (all 2026-04-16): `POST …/rules` adds one rule, `DELETE …/rules/{rule_id}` removes one, and a
  `PUT` on the ruleset **replaces the whole list**.

## 3. Options

| Option | Verdict |
|---|---|
| **Response Header Transform Rule** | **Use this.** Free, applies at the edge, one switch to undo. Lives only in Cloudflare, like the other media rules, so it needs a daily probe and a written record |
| R2 object metadata | Cannot carry the header |
| A Worker in front of the media host | Could be tested in git, but puts new code in the path of every model and poster |
| Snippets | Not on the Free plan |
| robots.txt `Disallow: /*.glb$` | **Worse.** It does not remove anything: a blocked address can stay listed without a description, and the crawler can then never read a `noindex`. Never add it beside the header either |
| Bing Block URLs only | Temporary (90 days). At most a helper beside the header |

## 4. The exact rule

A Response Header Transform Rule in each zone (phase `http_response_headers_transform`). It lives
in Cloudflare only: no file in this repository creates it. The owner chose on 2026-12-06 that a
session creates it through the API.

| Field | Zone `wear-run.com` | Zone `wear-run.help` |
|---|---|---|
| Name | `media: noindex on 3D model files` | `media: noindex on 3D model files` |
| Custom filter expression | `(http.host eq "media.wear-run.com" and ends_with(lower(http.request.uri.path), ".glb"))` | `(http.host eq "media.wear-run.help" and ends_with(lower(http.request.uri.path), ".glb"))` |
| Operation | Set static | Set static |
| Header name | `X-Robots-Tag` | `X-Robots-Tag` |
| Value | `noindex` | `noindex` |

**Why a second rule, against the note in `docs/CLOUDFLARE-SETUP.md`.** That note says "add headers
to this one rule, never a second rule on the same host", because duplicate headers from two rules
get joined. The existing rule matches the whole host: adding `X-Robots-Tag` there would put
`noindex` on every poster, and narrowing it to `.glb` would strip CORP from every poster. The new
rule sets one header that no media response carries today, so nothing can be joined. The note must
be reworded to say so (section 7).

**Why not the other zone's files too.** Both host names serve the same bucket, and the `.help` one
was the public address until 2026-09-28, so it gets the same rule.

**Leave every other rule alone.** The `wear-run.com` zone is shared with the email-signature
project.

### The API calls

**Access first.** The session needs permission to edit Transform Rules on these two zones
(Cloudflare lists "Zone Transform Rules Write" among the permissions that allow it). The owner
either authorises the Cloudflare connector or creates a token limited to the two zones. Whether
the connector can write rulesets was not checked. A token is never committed, logged or printed.

Per zone, in this order:

1. `GET /zones/{zone_id}/rulesets`, take the ruleset whose `phase` is
   `http_response_headers_transform`, then `GET /zones/{zone_id}/rulesets/{ruleset_id}`. Save the
   answer outside the repository: it is the "before" copy.
2. Stop if a rule there already sets `X-Robots-Tag`, or if the zone has no room under the limit.
3. Write the body to a file (below; change the host for `wear-run.help`) and send
   `POST /zones/{zone_id}/rulesets/{ruleset_id}/rules` with `-d @<file>` (inline JSON is refused
   by the auto-mode classifier, `.claude/rules/deploy-and-live-checks.md`). 🔴 **Never `PUT` the
   ruleset**: it would drop the rule that sets CORP on every poster and model.
4. Read the ruleset again. It must hold exactly one rule more than the "before" copy, with the
   older rules' expressions and headers unchanged. Note the new rule's `id` for the undo.

```json
{
  "description": "media: noindex on 3D model files",
  "expression": "(http.host eq \"media.wear-run.com\" and ends_with(lower(http.request.uri.path), \".glb\"))",
  "action": "rewrite",
  "action_parameters": {
    "headers": { "X-Robots-Tag": { "operation": "set", "value": "noindex" } }
  },
  "enabled": true
}
```

## 5. Why loading, CORS and caching are not affected

- The rule sets only `X-Robots-Tag`. It does not touch `access-control-allow-origin`,
  `cross-origin-resource-policy`, `timing-allow-origin`, `vary` or `cache-control`.
- `noindex` is an instruction to search engines. It does not stop a browser, `<model-viewer>`,
  or a crawler drawing a page from fetching the file.
- Cloudflare applies response header rules after its caching decision, so models already cached
  should carry the header at once, with **no purge**. The after-check below proves it on a `HIT`
  or shows otherwise.
- Images are not matched: posters, renders and card pictures keep answering without the header.

This is the expectation from the documentation and today's headers. Section 6 is what proves it.

## 6. Test before and after

**The header check.** It uses plain GETs, never HEAD, and downloads each file once (about 9 MB in
all). Run on 2026-12-06 it **failed**, as it must: the two `.glb` lines read `got=none`, the four
image lines passed. Its detector was also proven on an address that already sends the header
(`https://cms.wear-run.help/api/public/viewer/rxps/wine` → `got=noindex`). If a garment has been
re-exported since, take the new model name from that address's `product.glbUrl`.

```bash
sh <<'EOF'
fail=0
check() { # $1 = want (noindex | none), $2 = address
  hdr=$(curl -sS -m 120 -o /dev/null -D - "$2" | tr -d '\r')
  code=$(printf '%s\n' "$hdr" | awk '/^HTTP\//{c=$2} END{print c}')
  tag=$(printf '%s\n' "$hdr" | awk 'tolower($1)=="x-robots-tag:"{$1="";print}' | tr -d ' ')
  ok=no
  if [ "$code" = 200 ]; then
    if [ "$1" = noindex ] && [ "$tag" = noindex ]; then ok=yes; fi
    if [ "$1" = none ] && [ -z "$tag" ]; then ok=yes; fi
  fi
  [ $ok = yes ] || fail=1
  echo "$ok  want=$1  got=${tag:-none}  http=$code  $2"
}
for host in media.wear-run.com media.wear-run.help; do
  check noindex https://$host/rxps-2026-09-28-optimized.glb
  check none    https://$host/rxps-wine-poster.webp
  check none    https://$host/rxps-wine-render.webp
done
[ $fail = 0 ] && echo PASS || echo FAIL
exit $fail
EOF
```

**The rest of the headers.** One GET of the model as the viewer asks for it. Expect the new
`x-robots-tag: noindex` and everything in section 1's second row unchanged:

```bash
curl -sS -o /dev/null -D - -H 'Origin: https://wear-run.com' -H 'Referer: https://wear-run.com/products/rxps/wine' -H 'Accept-Encoding: gzip' https://media.wear-run.com/rxps-2026-09-28-optimized.glb
```

**Order of work**

1. A fresh review of this plan against the owner's brief (`spec-reviewer`, `GAPS: 0`).
2. In each zone, count the active Transform Rules (limit 10). Not checked for this plan.
3. Run the header check. Expect `FAIL` on the two `.glb` lines only.
4. Show the owner both results and the two rule bodies. **Nothing is sent before their yes.**
5. Add the `wear-run.com` rule (section 4). Run the header check: the `.com` lines all read `yes`.
6. Add the `wear-run.help` rule. Run the header check: expect `PASS`.
7. Run the second command, then `node .claude/skills/check-live/check-live.mjs` (exit 0).
8. In a real browser, open `https://wear-run.com/products/rxps/wine`, turn the garment, change a
   colour, and open the same garment's media in the CMS admin (the `.help` host).
9. Merge the follow-up in section 7.

If any line is wrong, undo (section 8) before looking for the cause.

**Weeks later.** URL inspection of the kaizen model in Search Console should read as excluded by
`noindex` after Google's next crawl. Count `.glb` results for `site:wear-run.com` in Bing monthly.
Neither engine promises a date. The owner decided against Bing's Block URLs tool (it lasts 90
days) and will wait for the recrawl.

## 7. Follow-up in the repository (a pull request, after the rule is live)

Not before: the daily run in `.github/workflows/uptime.yml` runs from `main` and would go red.

- `scripts/zone-security-probe.mjs`: read `x-robots-tag` on the model and poster it already
  fetches, on both media hosts (today it samples files on `media.wear-run.com` only). Fail when a
  model lacks `noindex` **and** when a picture has it.
- `apps/cms/src/zoneSecurityProbe.test.ts`: plant both defects and see each one fail.
- `docs/CLOUDFLARE-SETUP.md`: record the rule, add its row to the table in section 11.9, and
  reword the "never a second rule" note to "never two rules that set the same header".

## 8. Undo

In each zone, `DELETE /zones/{zone_id}/rulesets/{ruleset_id}/rules/{rule_id}` with the id noted in
section 4 (or switch the rule off in the dashboard: zone → Rules). Read the ruleset again: it must
match the "before" copy's rules. Then one GET shows no `x-robots-tag`. No purge and no deploy. If
section 7 has merged, revert it too, or the daily probe fails. Addresses an engine already dropped
come back only when it crawls them again, which costs nothing here: they were never meant to be
results.

## 9. Risk group: 3

The brief said group 2. A rule on a live zone is also a domain setting, and the owner chose group 3
on 2026-12-06. So before section 6 step 5: a fresh review against this plan, the checks with their
output shown, and the owner's yes.

## 10. The owner's decisions (2026-12-06)

| Question | Decision |
|---|---|
| Which hosts get the rule? | Both: `media.wear-run.com` and `media.wear-run.help` |
| Risk group of the live step | 3 |
| Who creates the rules? | A session, through Cloudflare's API, once access is authorised |
| Also use Bing's Block URLs tool? | No, wait for the recrawl |
