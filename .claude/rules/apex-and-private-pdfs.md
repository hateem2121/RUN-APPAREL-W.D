---
paths:
  - "infra/**"
  - "apps/cms/worker.mjs"
  - "apps/cms/wrangler.jsonc"
---

# The apex site, and the private PDF links

Moved from the root `CLAUDE.md` on 2026-09-26, word for word. The root keeps the two
lines that must never be missed: never commit, log or print a PDF link code, and never
list or delete the email-signature project's records.

🟡 **The apex serves the site; the PDFs are private links (decided 2026-09-11, live since
2026-09-16).** `wear-run.help/*`
and `www.` go to the CMS Worker. `infra/apex-404/` serves `catalogue.` and `profile.wear-run.com`
(`/<code>`; pictures + the PDF, from the **shared** `run-assets` bucket) and 410s the old
`/catalogue` and `/profile`. The `.help` pair of document hosts was retired on 2026-12-01 (owner):
`apps/cms/src/workerConfigs.test.ts` refuses them, but the CMS guard and SC-7 still treat a
`.help` link as holding a live code (`RETIRED_DOCUMENT_HOSTS` in `infra/apex-404/documents.js`). The rest of
`wear-run.com`, `mta-sts.wear-run.help` and the `/map` + `/meeting` redirects belong to the
email-signature project: never list or delete one (`docs/CLOUDFLARE-SETUP.md` 11.8). **Each code is a Worker secret:
never commit, log or print one** — ci.yml refuses to deploy without both. Workers
Caching keys on path, not host, so all cacheable output sits under the code, except
`/.well-known/security.txt` and `/robots.txt` (since 2026-12-10, it names `Cloudflare-Verifier` so
"Share site and page insights" skips the codes), byte-identical on both hosts. **Do not
delete the apex DNS record** (zone routes need it proxied). CI deploys this Worker first;
it once drifted after a dashboard edit. Since 2026-09-16 it also writes a visit row
into the CMS database after each response, in
`ctx.waitUntil`. The page's own `cache-control` is `no-store` so every open reaches the
Worker, while pictures stay cached, so a cache hit still never runs it. How-tos:
`docs/RUNBOOK.md`.

🔴 **No log line on a link path (audit INF-02, owner decision 30 Nov 2026).** Workers Logs
attaches the visited URL — the code — to EVERY line a request logs, not only to the automatic
request log (measured that day: 82,708 of 83,102 own lines carried it). So the request log is
off (`infra/apex-404/wrangler.jsonc`), nothing under `/<code>` calls `console.*` (the visit write
included), an uncaught error is answered 503 rather than thrown, and every problem is named
on the code-free `/_health` instead (`infra/apex-404/health.js`). `apps/cms/src/apexWorker.test.ts`
fails on any console line outside `/_health`. Monitors watch `/_health`, never a link; the
weekly SC-7 check (`scripts/check-private-links.mjs`) fails if one does, or if the setting
or a new event slips. Wrong guesses are counted exactly by the `GUESS_COUNTER` Durable Object
(`infra/apex-404/guessCounter.js`; a right code only looks), not by the `GUESS_LIMIT` binding
(measured ~1 in 3 through, 30 Nov 2026; now only the fallback) and not a zone rule: each Free
zone's one rate-limit rule is in use.
