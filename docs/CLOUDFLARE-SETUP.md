# Cloudflare Setup — Manual Steps

**In plain words:** The one-time steps to set up our hosting on Cloudflare, top to bottom.

Everything in this file happens in the Cloudflare dashboard or with `wrangler` —
it cannot be automated from the repository. All of it fits inside the **$5/month
Workers Paid plan** (D1 and R2 usage at this scale sit in the free allowances).
Work top-to-bottom; later steps depend on earlier ones.

> ## ⚠️ Isolation from the existing live site — read first
>
> This Cloudflare account **already runs a separate, live RUN APPAREL platform**:
> Worker **`run-apparel`**, D1 database **`run-apparel-db`** (real products,
> buyers, RFQs, inquiries), and R2 buckets **`run-assets`** / **`run-private`**.
> **The viewer must never touch any of those.** Deploying over the `run-apparel`
> worker or migrating against `run-apparel-db` would corrupt production data.
>
> The viewer uses its own **isolated** resources, and the data-plane ones already
> exist (created via the Cloudflare connector):
>
> | Resource | Name | ID / note |
> |---|---|---|
> | D1 (viewer) | `run-apparel-viewer-db` | `41e20361-1a5f-4c87-b5ca-781c57c9b3f4` — **schema already applied** |
> | R2 (viewer media) | `run-apparel-viewer-media` | created, empty |
> | Worker (viewer CMS) | `run-apparel-viewer-cms` | **not yet deployed** (never name it `run-apparel`) |
>
> `apps/cms/wrangler.jsonc` is already wired to the two resources above, so
> **steps 1, 2 and 4 below are already done** — they remain documented for
> reference and disaster recovery. Start at **step 3**.

## 0. Prerequisites

- A Cloudflare account with the `wear-run.help` zone added.
- `wrangler` logged in: `npx wrangler login` (run inside `apps/cms`).

## 1. D1 database (CMS data) — ✅ already created

```bash
# Already done (via the Cloudflare connector): run-apparel-viewer-db
# id 41e20361-1a5f-4c87-b5ca-781c57c9b3f4, already wired into wrangler.jsonc.
# To recreate from scratch you would run:
#   npx wrangler d1 create run-apparel-viewer-db
# then paste the printed database_id into apps/cms/wrangler.jsonc.
```

## 2. R2 bucket (models, posters, media) — ✅ already created

```bash
# Already done (via the Cloudflare connector): run-apparel-viewer-media
# To recreate:  npx wrangler r2 bucket create run-apparel-viewer-media
```

**Public media access — ✅ done (2026-07-22):** custom domain
`media.wear-run.help` is connected to `run-apparel-viewer-media` (Active), with
a **Cache Rule** `viewer-media-30d-edge-cache` (`http.host eq
"media.wear-run.help"` → eligible, Edge TTL 30 days, ignore origin
cache-control) and a **bucket CORS policy** (GET/HEAD from
`https://viewer.wear-run.help` and `http://localhost:5173`).
`PUBLIC_MEDIA_BASE_URL=https://media.wear-run.help` is set in `wrangler.jsonc`.
Fallback if media ever misbehaves: set the var to empty — media then streams
through the CMS worker — and purge the `media.wear-run.help` hostname cache.
(Since 2026-09-28 public pages name `media.wear-run.com` on the same bucket and the admin keeps
`media.wear-run.help`; see section 11.9.)
⚠️ Never set this var to anything but a full `https://…` URL or empty: a stray
value (it was once `RUN`) breaks every media URL on the live site. History and
verification: `docs/RUNBOOK.md` → "API + media domain cutover".

## 3. CMS worker secrets & vars

```bash
npx wrangler secret put PAYLOAD_SECRET     # paste a long random string (openssl rand -hex 32)
```

Review `wrangler.jsonc` vars: `CMS_PUBLIC_URL`, `PUBLIC_MEDIA_BASE_URL`,
`VIEWER_ALLOWED_ORIGINS`. (`EMAIL_FROM_ADDRESS` and `EMAIL_FROM_NAME` are optional overrides, no
longer set there: the code defaults are `noreply@wear-run.help` and `RUN APPAREL`.)

`VIEWER_API_CACHE_SECONDS` was removed on 2026-08-18 (audit L2). It fed the
public viewer API's `Cache-Control`, and that header has no observable effect
here — a Worker's own response does not pass through the edge cache, and live
probes found no `cf-cache-status` on those responses at all. If the var is still
set in `wrangler.jsonc`, nothing reads it.

**Transactional email (Resend) — ✅ done (2026-07-22).** `wear-run.help` is
verified in Resend (records live on the `send.` subdomain +
`resend._domainkey`; the root Hostinger MX/SPF were untouched, and Resend's
"Enable Receiving" is deliberately **OFF** — inbound mail stays on Hostinger).
`RESEND_API_KEY` is set as a worker secret (sending-only key), and the
end-to-end test passed: `/admin` → *Forgot password* delivered to
`admin@wear-run.help`. To rotate the key: create a new key in Resend, update
the `RESEND_API_KEY` secret (dashboard → worker → Variables and Secrets, or
`npx wrangler secret put RESEND_API_KEY`), then delete the old key. If email
ever stops: check Resend's *Emails* log first, then the domain's Verified
status. Reference for rebuilding from scratch:

1. Create a free account at [resend.com](https://resend.com) and **verify a
   sending domain** (add the DNS records it lists to the `wear-run.help` zone;
   skip Resend's optional DMARC record — the zone already has one).
2. The "From" identity defaults to `noreply@wear-run.help` and `RUN APPAREL`
   (`apps/cms/src/payload.config.ts`). For another address on the verified domain, add
   `EMAIL_FROM_ADDRESS` (and `EMAIL_FROM_NAME`) to `wrangler.jsonc` vars.
3. Create an API key and store it as a worker secret:
   `npx wrangler secret put RESEND_API_KEY`, then redeploy.
4. Test: `/admin` → *Forgot password* for a real user → confirm the email lands.

**The tech pack template's download notice (2026-11-06).** Each download is stored first, then
noticed by Resend to the Site Settings email (inquiry@) and to the owner. The owner's address is
the CMS Worker secret `TEMPLATE_NOTICE_OWNER` — named here, its value nowhere, because this
repository is public. With the secret unset, the notice goes to inquiry@ alone and nothing else
changes (`apps/cms/src/lib/templateDownloadRoute.ts`, which every free template's download route
has used since 2026-12-10). The privacy
page names the owner as a recipient, so the secret must be set on the Worker for that sentence to
be true.

**The tech pack template's records delete themselves (owner approved 2026-11-07).** Nobody deletes
these by hand. A daily Cron Trigger on the CMS Worker (`"35 0 * * *"` in `apps/cms/wrangler.jsonc`,
00:35 UTC, 05:35 in Pakistan) runs `scheduled` in `apps/cms/worker.mjs`, which calls
`apps/cms/templateDownloadRetention.mjs`. It deletes a record when its **Delete after** date has
come AND its person did not tick the updates box. A record that ticked it is never deleted by the
job. The date is the last-contact date (exactly 2 calendar years after receipt: 29 February gives
1 March) that the team moves on when they write to the person again, so moving it keeps the record.
When someone asks to stop the updates, the team sets **Updates stopped on** (today's date) on their
record. The next run blanks the name, company, country, job title and WhatsApp number and keeps only
the email, and never deletes that record, because it is the list of people no update may reach
again. The log says `[template-retention] deleted N, minimised M` (counts, never a name); a failure
goes to Sentry like any CMS error. The job touches only the `template_downloads` table and skips a
record someone has open in the admin until the next day. Cloudflare evaluates cron times in UTC
(developers.cloudflare.com/workers/configuration/cron-triggers/, read 2026-11-07). Check it ran:
Workers Logs for `run-apparel-viewer-cms`, search `template-retention`.

**Edge rate-limit on the admin login — ✅ done (2026-07-22).** The free plan
includes exactly **one** rate-limiting rule with fixed values (read them in the
dashboard, not here; longer windows need a paid tier), and the
slot was already used by the zone-wide "Leaked credential check" rule. The two
were therefore **merged** into a single rule, deployed and live-tested
(rejected logins, then 429 once over the limit):

| Field | Value |
|---|---|
| Name | `Leaked credentials + CMS admin login limit` |
| If incoming requests match | Cloudflare's leaked-credential check, OR a POST to the CMS admin login path |
| Rate / characteristic / action | Held privately — see the operator note, not this file |

⚠️ **The exact expression, threshold and block duration are deliberately NOT written
here.** This repository is public; publishing the precise guessing budget for the admin
login hands an attacker the one number they cannot otherwise measure. Read the live rule
in the Cloudflare dashboard instead.

This layers on top of the built-in Payload login lockout (5 attempts → 10-min
account lock) with an IP-level edge limit, so an attacker can't cycle accounts.
Do not delete the leaked-credential half — it guards the whole zone (including
the separate commercial site). Note the "Exempt CMS API" skip rule deliberately
does **not** skip rate-limiting rules, so this rule still fires on the cms host.

**Consider a public-API limit too** (needs a 2nd rule → a paid WAF tier): a
looser limit such as `http.request.uri.path contains "/api/public/"` at, say,
300 req / min / IP → Managed Challenge. Not required — the public API is cached
at the edge (`s-maxage`) and exposes only published data — but it caps abuse.

## 4. Database schema — ✅ already applied

The initial Payload migration (`apps/cms/src/migrations/20260720_185735_initial`)
has **already been applied** to `run-apparel-viewer-db`, and the
`payload_migrations` table records it — so the first deploy sees the schema as
current and does nothing. The tables are empty (0 products), ready for content.

For reference, the schema is produced/managed by:

```bash
npx payload migrate:create initial     # (already generated & committed)
pnpm --filter @run-apparel/cms migrate # applies pending migrations to the wired D1
```

Run `pnpm --filter @run-apparel/cms migrate` again only after you add new
migrations (i.e. after changing collections and running `migrate:create`).

## 5. Deploy the CMS worker

```bash
pnpm --filter @run-apparel/cms run deploy    # canonical command (= opennextjs-cloudflare build && deploy)
```

This deploys the Worker named **`run-apparel-viewer-cms`** (from `wrangler.jsonc`).
**Do not rename it to `run-apparel`** — that is the separate live site. Migrations
are **not** applied on cold start; apply any pending ones to the remote D1 first
with `pnpm --filter @run-apparel/cms migrate:remote` (CI does this automatically in
the `deploy` job, before the Worker ships — see `docs/RUNBOOK.md` → Database
migrations). Confirm it is healthy:

```bash
curl -f https://cms.wear-run.help/api/health     # → {"ok":true}
```

Then dashboard → Workers & Pages → `run-apparel-viewer-cms` → *Settings* →
*Domains & Routes* → **Add custom domain** → `cms.wear-run.help`.

Visit `https://cms.wear-run.help/admin` — the first-user screen appears; **create
your own Admin / Director account** (your email + your password). Do **not** run
the local dev seed against production — it creates a known-password dev admin for
local use only. Real products: upload pipeline-processed GLB/poster assets via the
admin panel.

## 6. Viewer on Cloudflare Pages — ⛔ superseded (2026-07-22)

> The viewer now deploys as the **`run-apparel-viewer-site` Worker** (Static
> Assets), which has served garment pages at `wear-run.com/products/<product>/<colour>` since
> 2026-09-28 (`viewer.wear-run.help` forwards there, because printed QR tags carry it); the
> `run-apparel-viewer` Pages project was **deleted** after the cutover. CI deploys only the
> worker — see `docs/RUNBOOK.md` → "Viewer: rolling back a deploy". Rolling the Worker back is `wrangler rollback` or
> dashboard → Deployments → Rollback; the Pages rollback steps were removed from CI. The
> steps below are kept only as history.

Dashboard → Workers & Pages → **Create → Pages → Connect to Git** → select this repo.

| Setting | Value |
|---|---|
| Production branch | `main` |
| Build command | `pnpm install --frozen-lockfile && pnpm --filter @run-apparel/viewer build` |
| Build output directory | `apps/viewer/dist` |
| Environment variable | `VITE_API_BASE_URL=https://cms.wear-run.help` |

A committed `_redirects` file (`/* /index.html 200`) made direct deep links like
`/rxps/blush` resolve on Pages (deleted from the repo 2026-10-24); `_headers` sets
immutable caching for hashed assets.

### Custom domain

Pages project → *Custom domains* → **Set up a custom domain** → `viewer.wear-run.help`.
Cloudflare creates the DNS record automatically because the zone is on the same account.

## 7. CORS check

`VIEWER_ALLOWED_ORIGINS` in `wrangler.jsonc` must include `https://wear-run.com` (the site
since 2026-09-28), and only production origins. It also still lists `https://wear-run.help` and
`https://viewer.wear-run.help`. `http://localhost:5173` is added by `payload.config.ts` itself,
outside production only: until 2026-09-26 it sat in this list, so the live CMS trusted a
developer's laptop address with credentials. Redeploy the worker after changes. (`https://run-apparel-viewer.pages.dev` was removed 2026-07-22 when the
Pages project was deleted.) Since 30 Nov 2026 (audit CMS-02) this list reaches only the
garment data (`GET /api/public/viewer/*`), and without `Access-Control-Allow-Credentials`:
Payload's own `cors` is empty, because it answered every route, the login included, with
credentials. `apps/cms/publicCors.mjs` names every cross-origin caller. The R2 bucket CORS policy mirrors this list — update
both together, and purge the `media.wear-run.help` hostname cache after editing
the bucket policy.

## 8. Cloudflare Web Analytics (the only analytics that runs without asking)

> **Changed 2026-09-30.** Until then this was the only analytics allowed. The owner then
> added Google Analytics and Apollo's website visitor tracker on every page, behind a cookie
> question shown to every visitor. Neither loads until the visitor presses Accept. The logic
> is `packages/shared/src/consent.ts`; the two policies that admit their hosts are
> `apps/cms/publicViewerHeaders.mjs` and `apps/viewer/scripts/csp.mjs`. The Cloudflare
> beacon below is unchanged and still runs for everyone, because it sets no cookie.
> PostHog (session replay and heatmaps) joined the same question on 2026-10-04; it records
> only on `wear-run.com`. Since 2026-11-26 it is reached through the site's own `/rw` path
> (`apps/cms/posthogProxy.mjs`, answered by the front door and by the site's Worker), so
> ad blockers that refuse PostHog's hosts no longer hide visits, and neither policy names a
> PostHog host.

**Already done — nothing to configure.** The beacon is embedded directly in
`apps/viewer/index.html` as a `<script src>` with a Web Analytics site token
(since 2026-09-28 the `wear-run.com` site's token, see section 11.9), which is a
public site tag and not a secret. It sets no cookies.

It is a hard-coded tag on purpose, and there are two separate reasons:

- **Automatic Setup cannot be used here.** It injects an inline bootstrap at the
  edge, *after* the build has computed its Content-Security-Policy hashes, so the
  policy blocks it on every page load and the beacon never runs. The hash cannot
  be pinned either — it embeds a per-request ray id. See `apps/viewer/scripts/csp.mjs`.
- **The build-variable route was removed on 2026-08-09.** `VITE_CF_BEACON_TOKEN`
  fed an `initAnalytics()` that had never once run: the variable was never set, so
  every build baked in an empty string, and even with a token the function's own
  guard would have found the `index.html` tag and returned. Do not re-add it —
  injecting from JavaScript would put a second beacon on the page.

To point the viewer at a *dedicated* Web Analytics site rather than the zone one,
replace the token in `apps/viewer/index.html` and rebuild.

## 9. Smoke test

1. `https://cms.wear-run.help/admin` — log in, confirm collections exist.
2. `https://cms.wear-run.help/api/health` — `{"ok":true}`.
3. `https://cms.wear-run.help/api/public/viewer/rxps/wine` — JSON with product data.
4. `https://wear-run.com/products/rxps/wine` — model loads, tabs work. (`https://viewer.wear-run.help/rxps/wine` should answer 301 to it: printed QR tags carry that address.)
5. Run through `docs/QA-CHECKLIST.md`.

## 10. GitHub Actions auto-deploy (makes `git push` deploy)

So every push to `main` deploys automatically (after tests pass), except one that changes
only documents, tests or other workflows (since 2026-10-26):

1. Cloudflare dashboard → *My Profile → API Tokens → Create Token* → grant
   **Workers Scripts: Edit**, **D1: Edit**,
   **Workers R2 Storage: Edit** on this account. Copy the token.
2. Store it and the account id as repo secrets, and enable deploys:

   ```bash
   gh secret set CLOUDFLARE_API_TOKEN --body "<token>"
   gh secret set CLOUDFLARE_ACCOUNT_ID --body "<account-id>"
   # Same value as the worker's PAYLOAD_SECRET — the deploy job's pre-deploy
   # migration step and the "Apply worker secret" step both read it:
   gh secret set PAYLOAD_SECRET --body "<same long random string as the worker secret>"
   gh variable set DEPLOY_ENABLED --body true      # turns on the deploy/backup/uptime jobs
   ```

Until `DEPLOY_ENABLED` is `true`, CI only runs tests — it never deploys. See
[RUNBOOK.md](RUNBOOK.md) for the deploy/migration/uptime playbooks.

## Summary — what's done vs. what remains

Already completed via the Cloudflare connector (data plane, isolated resources):

| ✅ | Action | Result |
|---|---|---|
| 1 | Create isolated D1 `run-apparel-viewer-db` | id `41e20361-1a5f-4c87-b5ca-781c57c9b3f4`, wired into wrangler.jsonc |
| 2 | Create isolated R2 `run-apparel-viewer-media` | empty bucket, wired into wrangler.jsonc |
| 4 | Apply initial schema to the new D1 | 14 tables + `payload_migrations` recorded |

Remaining (need an authenticated `wrangler` / API token, or the dashboard — the
connector cannot deploy Workers/Pages, upload R2 objects, set secrets, attach
domains, or create Web Analytics sites):

| ⬜ | Action | Where |
|---|---|---|
| 3 | Set `PAYLOAD_SECRET` on `run-apparel-viewer-cms` | wrangler |
| 5 | Deploy worker `run-apparel-viewer-cms` + add `cms.wear-run.help` | wrangler + dashboard |
| 5b | (optional) R2 public domain `media.wear-run.help` + set `PUBLIC_MEDIA_BASE_URL` | dashboard |
| 6 | ~~Create Pages project~~ — superseded 2026-07-22: the viewer is a Worker (section 6); its public address is `wear-run.com` | dashboard |
| 7 | Confirm CORS origins | wrangler.jsonc |
| 8 | Create Web Analytics site, set beacon token | dashboard |
| 9 | First admin user (or `pnpm --filter @run-apparel/cms seed`, then change password) | /admin |

**Never touch** the existing `run-apparel` worker, `run-apparel-db`, `run-assets`,
or `run-private` — those belong to the separate live site.

## Live endpoints (once deployed)

The isolated viewer stack deploys via GitHub Actions on push to `main` once
step 10 is done (or via the manual commands above). Endpoints:

| Piece | URL |
|---|---|
| Marketing site (CMS Worker, custom domains) | `https://wear-run.com` — `www.` redirects here; `/admin` and `/api` here answer the site's 404 (checked 2026-10-23). `wear-run.help` and `www.wear-run.help` forward here (308) |
| Private catalogue and profile links (`run-apparel-apex-404`) | `https://catalogue.wear-run.com/<code>` and `https://profile.wear-run.com/<code>` (custom domains; each code is a Worker secret). The `.help` pair was retired on 2026-12-01 (section 11.4). The old `wear-run.help/catalogue` and `/profile` answer 410 |
| CMS worker (`run-apparel-viewer-cms`) | `https://cms.wear-run.help` (custom domain) — the viewer calls the API here (the cutover is done: `VITE_API_BASE_URL` is this address and the CMS sets `workers_dev: false`; checked 2026-10-24) |
| CMS admin | `https://cms.wear-run.help/admin` |
| CMS health | `https://cms.wear-run.help/api/health` |
| Public viewer API | `https://cms.wear-run.help/api/public/viewer/rxps/wine` |
| Media (R2 `run-apparel-viewer-media`) | `https://media.wear-run.com/<file>` for public pages, `https://media.wear-run.help/<file>` for the admin (30-day edge cache) |
| Garment pages (Worker `run-apparel-viewer-site`) | `https://wear-run.com/products/<product>/<colour>` (workers.dev/preview URLs disabled). `https://viewer.wear-run.help/<product>/<colour>` forwards there (301), for ever |

Notes for future maintenance:

- **CMS custom domain** is declared in `apps/cms/wrangler.jsonc` (`routes` →
  `cms.wear-run.help`, `custom_domain: true`); `wrangler deploy` manages the DNS
  record. **Viewer custom domain** `viewer.wear-run.help` was attached to the
  `run-apparel-viewer-site` Worker in the dashboard (the Worker manages its own
  DNS record; since 2026-07-22 — previously a CNAME to the deleted Pages
  project); since 2026-09-28 it forwards to `wear-run.com` (section 11.9). **Media custom domain** `media.wear-run.help` is attached to the R2
  bucket in the dashboard.
- **`PAYLOAD_SECRET`** is set as a worker secret (`wrangler secret put`).
- **Seeding production D1 + R2 from the CLI:** the `seed`/`migrate` scripts use
  wrangler's local platform proxy. To target the *remote* (production) D1/R2,
  temporarily add `"remote": true` to the `d1_databases` and `r2_buckets`
  bindings in `wrangler.jsonc`, then run
  `PAYLOAD_LOCAL_D1=1 PAYLOAD_SECRET=… SEED_ADMIN_EMAIL=… SEED_ADMIN_PASSWORD=… pnpm --filter @run-apparel/cms exec payload run src/seed/run.ts`
  (`getPlatformProxy` proxies the marked bindings to the live resources). Revert
  the `"remote"` flags afterwards. N001 (“Velocity Performance Tee”, 3
  colourways) is seeded and its GLB/posters live in `run-apparel-viewer-media`.
- **Web Analytics:** the `wear-run.com` Web Analytics site's beacon (the `wear-run.help` zone
  token drops visits on `wear-run.com`, see section 11.9) is embedded directly in
  `apps/viewer/index.html` (SPA route changes tracked). Creating a *dedicated*
  viewer-only site needs an API token with Account Analytics **edit** permission
  (or the dashboard); swap the token in that file and rebuild if you create one.
  See step 8 for why it is not a build variable.

---

## 11. The seven pieces this document never mentioned

⚠️ **Added 2026-08-31 (audit finding L20-08).** A ten-term probe over the 319 lines
above returned: `ingest 0 · queue 0 · container 0 · apex 0 · DNSSEC 0 · lifecycle 0
· Sentry 0`, against `media.wear-run 8 · custom domain 9 · Cache Rule 1`. Every one
of those seven zeroes is a **live production dependency**, so this file described a
system that could not serve a garment or a PDF.

That matters because `docs/BACKUP-RESTORE.md` grades "Cloudflare account lost" at
RTO ~1 day and calls it *"Estimate — never drilled"*. An estimate against an
incomplete parts list is not an estimate.

### 11.1 R2 ingest bucket + its lifecycle rule

```bash
npx wrangler@4.172.1 r2 bucket create run-apparel-viewer-ingest
```

Raw CLO uploads land here on their way to the shrink pipeline. It carries an
`expire-raw-uploads` lifecycle rule — **14 days, all prefixes** — and is in **no
backup**, deliberately: it is working space, not storage. A raw export older than
14 days is gone, which is why the canonical copy is local (`raw/CANONICAL.json`).

### 11.2 Queues

```bash
npx wrangler@4.172.1 queues create glb-shrink
npx wrangler@4.172.1 queues create glb-shrink-dlq
```

`glb-shrink` carries the upload jobs; `glb-shrink-dlq` is the dead-letter queue
where a thrice-failed garment leaves its only trace. **Both** are set to
**14 days** (`message_retention_period` 1209600 s, Cloudflare's documented maximum
on Workers Paid; the default is 345600 s and the FREE-tier maximum is 24 h, so
copying this number onto a free account will fail).

```bash
npx wrangler@4.172.1 queues update glb-shrink     --message-retention-period-secs 1209600
npx wrangler@4.172.1 queues update glb-shrink-dlq --message-retention-period-secs 1209600
```

⚠️ **This paragraph said the DLQ was "still at the 4-day default" when it was first
written on 2026-08-31, and that was WRONG.** It came from a stale project note
rather than a measurement. Both queues were independently re-read at 1209600 s by
two agents hours apart during the 2026-08-30 audit (finding L7-10), and
`modified_on` for the DLQ is 2026-08-30T14:07:33Z. The correction is left visible
because the mistake is the point: the audit's own conclusion is that this setting
lives ONLY in Cloudflare's control plane — a repo-wide grep for `1209600` or
`message_retention` finds nothing in shipping code — so there is nothing here to
check a claim against, and prose drifts (finding L7-01, still open).

### 11.3 The shrink Worker and its Container

`apps/shrink` is a queue consumer that drives a Container running
`tools/asset-pipeline`. `wrangler deploy` from that package builds the Dockerfile
locally and pushes the image to Cloudflare's registry, which a plain
"Edit Cloudflare Workers" token **cannot** do — see the token-scope note above the
`deploy-shrink` job in `.github/workflows/ci.yml`. The container runs as **uid 1000** and can
write only under `/tmp`.

### 11.4 The apex Worker (both private document links)

`infra/apex-404/` is a deployed Worker (`run-apparel-apex-404`) with two custom domains,
`catalogue.wear-run.com` and `profile.wear-run.com`, each opening only with a code held as
a Worker secret (`CATALOGUE_CODE`, `PROFILE_CODE`), and four narrow apex routes
(`wear-run.help/catalogue*`, `/profile*`, and the `www.` pair) that answer 410. It reads the
PDFs and the page pictures from the **shared** `run-assets` bucket. Since 2026-09-06 the
apex itself — `wear-run.help/*` and `www.wear-run.help/*` — was the marketing site, served by
the CMS Worker; since 2026-09-28 the site is `wear-run.com` and those two forward to it (308,
checked 2026-10-23, section 11.9). Cloudflare hands a request to the most specific route. CI deploys this Worker
BEFORE the CMS Worker because a route pattern belongs to one Worker at a time, and refuses to
deploy it without both secrets. Operating it: `docs/RUNBOOK.md` → "Private document links".

**The two documents on `wear-run.com` (decided 2026-09-17, live from the merge that
deploys it).** `catalogue.wear-run.com` and `profile.wear-run.com` are custom domains on this
Worker, in the `wear-run.com` zone of the same account. That zone's minimum is **TLS 1.2**, like `wear-run.help`. It was
1.3-only for five hours on 2026-09-17, until the email-signature project set it back after the
ruling in section 11.7. The zone audit log shows both changes.
⚠️ **The zone is shared** with the email-signature project (section 11.8), and in CI
`wrangler deploy` runs without a terminal — so it takes any hostname listed in
`infra/apex-404/wrangler.jsonc` from whichever Worker holds it, without asking. That file
may therefore name no other `wear-run.com` host, and `apps/cms/src/workerConfigs.test.ts`
fails if one appears.

**The `.help` pair is retired (owner's choice, 2026-12-01).** From 2026-09-11 the documents
opened on `catalogue.wear-run.help` and `profile.wear-run.help` too. A count by host only
(Cloudflare's `httpRequestsAdaptiveGroups`, sampled, 1 Nov to 1 Dec 2026) found real browsers
opening a `.help` link on about three days, against most days for the `.com` pair; most `.help`
traffic was the uptime monitor, moved to `.com` on 30 Nov. Offered forwarding, removal or
keeping both, the owner chose removal: an old `.help` link stops opening. The deploy of that
change detaches both custom domains (checked live afterwards; if one stays attached, it is
detached by hand), and their two zone rules (below) are then deleted from `wear-run.help`.
`infra/apex-404/wrangler.jsonc` no longer lists them, `apps/cms/src/workerConfigs.test.ts`
refuses them, and the Worker answers a plain 404 if either is ever attached again. A `.help`
link still carries the live code, so the CMS still refuses one in its public link fields and the
weekly SC-7 check still fails a monitor that holds one. **To undo:** put both lines back in
`infra/apex-404/wrangler.jsonc` and both names back in `infra/apex-404/documents.js` (the deploy re-creates the
DNS records and certificates), and re-create the two rules on `wear-run.help` with the
descriptions below and the expression `http.host in {"catalogue.wear-run.help"
"profile.wear-run.help"}`.

⚠️ **The apex DNS record must stay proxied.** Zone routes require it; deleting it
takes the forward to `wear-run.com` and the four retired PDF routes offline. The private links are not on
it: `catalogue.` and `profile.wear-run.com` are custom domains whose DNS records
`wrangler deploy` creates.

⚠️ **Two zone rules for the document hosts live only in Cloudflare, not in any wrangler
file** (owner decisions D20, D21): created 2026-09-15 in `wear-run.help` for its two hosts,
and copied on 2026-09-17, with the same descriptions and matching only its two hosts, into
the `wear-run.com` zone. The `wear-run.help` copies are deleted with the retirement
(2026-12-01); the `wear-run.com` pair stays. Named here by description, because no rule id
may appear in this public repository:

- the Configuration Rule **"Private document links: no Zaraz or Web Analytics
  injection (owner decision D20, 2026-09-15)"** — the pages allow no JavaScript at all;
- the Cache Rule **"Private document links: browsers follow the Worker's own
  Cache-Control (owner decision D21, 2026-09-15)"**.

Cloudflare's own documentation states that zone cache settings do not apply to Workers
Caching — the Worker's own `Cache-Control` response header is what actually decides —
so the proof that either rule does anything is a header check against the real response
after switch-on, not the dashboard screen.

**Document visits (decided 2026-09-15, live from the merge that deploys it).** The same
Worker also holds a D1 binding `VISITS`, pointed at the same database the CMS uses
(`run-apparel-viewer-db`), and two Cron Triggers: one daily, deleting visit records
older than 12 months, and one weekly, sending the Monday summary email. Two Worker
secrets configure the email — `RESEND_API_KEY` (a sending-only Resend key, restricted
to the `wear-run.help` domain, created by the owner) and `VISITS_EMAIL_TO` (the
recipient) — named here, values nowhere. CI's deploy requires neither: a week with
either secret missing simply records that week's email as not sent, and nothing about
the deploy itself depends on it.

### 11.5 DNSSEC

Active since 2026-08-30. ⚠️ **DNS is Cloudflare; REGISTRATION is Hostinger.** The DS
record must be filed with the `.help` registry, which only the registrar can do, and
Hostinger's API has no DNSSEC surface at all — so this is permanently a manual hPanel
step. Values: key tag **2371**, algorithm **13**, digest type **2**.

⚠️ Do **not** change nameservers while DNSSEC is on without disabling it at the
registrar first, or the domain goes dark for validating resolvers.

Verify with **both** controls, because an `ad` flag alone proves nothing:

```bash
dig +dnssec A dnssec-failed.org @8.8.8.8              # must be SERVFAIL
dig +dnssec A sigfail.verteiltesysteme.net @8.8.8.8   # must be SERVFAIL
dig +dnssec A wear-run.help @8.8.8.8                  # must be NOERROR + ad
```

### 11.6 Sentry

Error reporting for the viewer. `VITE_SENTRY_DSN` at build time puts the origin into
the CSP `connect-src` **and** derives the `report-uri` (see
`apps/viewer/scripts/csp.mjs`). `SENTRY_DSN` is also set on the shrink Worker;
without it `sentry.ts` silently no-ops.

⚠️ The CMS Worker reports to **nothing** — audit finding L6-03, still open.

### 11.7 Zone settings that live in no file

Applied 2026-08-30 and guarded daily by `scripts/zone-security-probe.mjs`: minimum
TLS **1.2**, SSL mode **strict**, HSTS (2 years, subdomains, `preload` deliberately
**off** as a one-way door), CAA records naming all four partner CAs, and
`model/gltf-binary` added to the compression list (**−7.6 MB per garment**, measured
on the wire).

⚠️ `security_level: essentially_off` is **deliberate** and must not be "fixed":
Cloudflare's bot challenge has broken this viewer before.

**"Share site and page insights" (`site_insights_sharing`): ON for wear-run.com, OFF for
wear-run.help** (dashboard → the domain → Agent Readiness → Overview). From 15 Jan 2027
Cloudflare shares page addresses (hostname and path) with search and AI services for a domain
where it is on. Both were switched off on 2026-12-09 (owner); wear-run.com was switched back on
on 2026-12-10 at 04:06:47 UTC (owner: so more AI services refer people to the company; both times
from the account's audit log, resource `site_insights_sharing`).
The setting is one per domain and covers every hostname in it, including the private document
links on `catalogue.` and `profile.wear-run.com`, whose code is in the path. Cloudflare leaves out
pages whose robots.txt names its verifier (`Cloudflare-Verifier`; a `User-agent: *` rule does
not count), so both document hosts answer `/robots.txt` with exactly that (`ROBOTS_TXT` in
`infra/apex-404/index.js`, since 2026-12-10).
Watched weekly by `scripts/zone-settings-probe.mjs` from `diagnostics-digest.yml`: it fails
when either zone differs from the owner's choice, or when wear-run.com shares and a document
host's live robots.txt does not block the verifier. The CI token
(`run-apparel-ci-2026-10-25`) holds a second Zone policy for this, scoped to wear-run.com and
wear-run.help: every zone permission at Read, except Logs and Analytics, which can list visited
paths and so link codes (added 2026-12-10; 45 permissions, all Read, from the dashboard's
"Add all Read-only permissions"). The account's third domain, durusind.info, is not part of
this project and was left on.

Cache and firewall rules are recorded with their rollback JSON in
the private audit's live-changes record.

**Five decisions from the 2026-09-18 security scans** (internet.nl, MDN HTTP Observatory,
securityheaders.com; results kept privately):

- **Minimum TLS stays 1.2 on purpose.** internet.nl marks this zone down for Cloudflare's
  default TLS 1.2 cipher list, cipher order and SHA-1 signature support; changing that list
  without dropping TLS 1.2 needs the paid Advanced Certificate Manager. Measured instead:
  in the week to 2026-09-17, 3,469 of 129,308 TLS requests (2.7%) still used TLS 1.2 —
  nearly all robots, but a few modern browser names that only negotiate 1.2 behind an office
  filter or antivirus, who would see an error page. Mozilla's server guide (TLSRef) calls
  1.2 + 1.3 "the recommended configuration for the vast majority of services", and
  `scripts/zone-security-probe.mjs` uses a successful 1.2 handshake as each host's own
  control, so a 1.3-only zone would blind it. Revisit if the 1.2 share reaches zero.
- **0-RTT is off** (since 2026-09-18). TLS 1.3 early data can be replayed by anyone on the
  network path, and internet.nl failed it on every host. The cost is one round trip on a
  resumed connection.
- **The www. and cms. redirects carry security headers from a response-header Transform
  Rule**, "www./cms. redirects: the site's security headers, which OpenNext does not attach
  to a redirect (2026-09-18)". OpenNext 4.1.0 returns a matched redirect before it attaches
  the site's own headers (`routingHandler.js`), so no setting in `apps/cms` can reach those
  responses. The rule matches only a 3xx on those two hosts, and
  `scripts/public-security-probe.mjs` checks it after every deploy and daily. The wrapper
  Worker around OpenNext (`apps/cms/worker.mjs`, below) could take it over.
- **The public pages run only nonced scripts** (SE-04, decided 2026-09-18, live from the merge
  that deploys it). `apps/cms/worker.mjs` wraps OpenNext and gives every public page a fresh
  nonce; `script-src` there no longer allows `'unsafe-inline'`.
  ⚠️ **So do not switch on an edge feature that injects scripts into `wear-run.com` pages** (public
  pages moved there on 2026-09-28; the same holds for any `wear-run.help` page.)
  That means Web Analytics *automatic* setup, Zaraz auto-inject with tools, Email Obfuscation
  and Rocket Loader. Their scripts carry no nonce and would be blocked.
  `scripts/public-security-probe.mjs` names the extra script within a day. Turn the feature off
  for that host, the way D20 already does for the document hosts.
- **The analytics beacon carries no `integrity` hash, on purpose** (decided 2026-09-18).
  Cloudflare's FAQ says a manually embedded beacon cannot safely carry one, because the script
  is updated in place and version-pinning is unsupported. Its automatic injection would be
  blocked by the nonce policy. Observatory's −5 stays, and does not prevent A+.

HSTS `includeSubDomains` also covers `url7790.wear-run.help`, a DNS-only CNAME to SendGrid
used for click tracking, which cannot serve HTTPS for that name. Click tracking is off, so no
link points there and nothing breaks. **Do not turn SendGrid click tracking on** without
first giving that host HTTPS.

### 11.8 Other projects on these zones — never delete

Recorded 2026-09-17 at the owner's request. These live in the same Cloudflare account and
belong to the separate **email-signature project**, whose Worker is `run-domain-edge`.
Nothing in this repository creates, reads or deploys them, so no test here would notice one
disappearing — and deleting one breaks company email, not this site.

On `wear-run.help`:

| Record | What it is |
|---|---|
| Custom domain `mta-sts.wear-run.help` (Worker `run-domain-edge`) | serves the MTA-STS policy |
| TXT `_mta-sts.wear-run.help` | announces that policy |
| TXT `default._bimi.wear-run.help` | the BIMI logo record; its own comment names the R2 bucket `run-email-assets` |
| TXT `_dmarc.wear-run.help` and TXT `_smtp._tls.wear-run.help` | DMARC and TLS-RPT, **managed by that project** |

`scripts/check-email-dns.mjs` still reads DMARC and TLS-RPT, but a value that changed may be
that project's deliberate edit: check with it before "fixing" a record.

On `wear-run.com`, `go.`, `assets.` and `mta-sts.` belong to that project too. (Until
2026-09-28 its apex and `www.` did as well, and redirected to `wear-run.help`; since then they
are the website, section 11.9.) An old `wear-run.com/catalogue` link still reaches the 410
page: it forwards (308, checked 2026-10-23) to `wear-run.help/catalogue`.
Only `catalogue.` and `profile.wear-run.com` are this repository's (section 11.4).

**Two redirects that old emails use — keep them forever.** `wear-run.help/map` (302 to the
Google Maps pin) and `wear-run.help/meeting` (301 to the Apollo meeting-booking page) are
Cloudflare **redirect rules**, named "Map" and "Book Meeting", in no file. Their expressions
match the PATH on every proxied host of the zone and run before any Worker, so a site page
at either path would never be seen. `scripts/apex-probe.mjs` checks both after every deploy
and daily, by host, so the target's path can still change.

---

### 11.9 The domain move to `wear-run.com` (2026-09-28)

Owner decisions that day: one site on one domain, the garment pages at
`wear-run.com/products/<product>/<colour>`, every old address forwarding for ever (printed QR
tags carry them), and the back ends (`cms.`, the API, the document hosts, shrink, ingest)
staying on `.help`. Plan and live reads: the owner's plan file, not in this repository.

**The front door.** `wear-run.com` and `www.wear-run.com` are custom domains of the CMS Worker
(`apps/cms/wrangler.jsonc`). Until the deploy that shipped them they belonged to the
email-signature project's Worker `run-domain-edge`, which forwarded every path to
`wear-run.help`; `wrangler deploy` moves a listed custom domain without asking. That
project's other `wear-run.com` hosts (`go.`, `assets.`, `mta-sts.`) are untouched and must
never be listed here (`apps/cms/src/workerConfigs.test.ts`).
**Undo:** re-attach `wear-run.com` and `www.wear-run.com` to `run-domain-edge` (Workers →
`run-domain-edge` → Settings → Domains & Routes), which restores the old forward exactly,
then revert the pull request.

**Single-hop `www.wear-run.com` redirect (Redirect Rule).** Handling `www.wear-run.com` only
inside the CMS Worker (`apps/cms/siteHostRules.mjs`) produces a two-hop chain on plain HTTP
(`http://www.wear-run.com/*` → `301` to `https://www.wear-run.com/*` via Always Use HTTPS →
`308` to `https://wear-run.com/*` in the Worker). The `wear-run.com` zone carries a Cloudflare
Redirect Rule (`http_request_dynamic_redirect`) defined in
`infra/cloudflare/www-redirect.wear-run.com.json`:

| Field | Value |
|---|---|
| Expression | `(http.host eq "www.wear-run.com")` |
| Action | `redirect` (`301`) |
| Target URL expression | `concat("https://wear-run.com", http.request.uri.path)` |
| Preserve query string | `true` |
| Body | `infra/cloudflare/www-redirect.wear-run.com.json` |

This collapses both `http://www.wear-run.com/*` and `https://www.wear-run.com/*` into a single
`301` edge hop to `https://wear-run.com/*` with path and query string preserved. The matching
rules in `apps/cms/siteHostRules.mjs` remain in place as a Worker fallback.

**`media.wear-run.com`** is a second custom domain on the SAME bucket
(`run-apparel-viewer-media`), because the media host answers
`Cross-Origin-Resource-Policy: same-site` and `wear-run.com` is a different site from
`wear-run.help`. Public pages name it (`apps/cms/src/lib/siteMedia.ts`); the admin keeps
`media.wear-run.help`. The `.help` media controls were copied into the `wear-run.com` zone,
and each copy must follow any change to its original:

| On `wear-run.com` | Copy of |
|---|---|
| Response-header Transform Rule on `media.wear-run.com` (CORP `same-site`, `Timing-Allow-Origin: https://wear-run.com`, `no-store` on a miss) | the rule in "Response-header Transform Rule — `media.wear-run.help`" below |
| WAF custom rule: a `.glb` with a Referer not starting `https://wear-run.com/` or `https://cms.wear-run.help/` is blocked | "WAF custom rule — hotlinked models" below |
| Cache rule, 30-day edge TTL on `media.wear-run.com` | the `.help` media cache rule |
| `model/gltf-binary` compression | the `.help` compression rule |
| Bucket CORS allows `https://wear-run.com` | (the bucket's CORS is shared by both names) |
| Response-header Transform Rule "media: noindex on 3D model files" (`X-Robots-Tag: noindex` on `.glb` only, added 2026-12-08) | the same rule in the `wear-run.help` zone, added the same day: "Response-header Transform Rule — noindex on 3D model files" below |

Checked daily by `scripts/zone-security-probe.mjs` (TLS floor, CORP, `no-store`,
`Timing-Allow-Origin`, and since 2026-12-08 `X-Robots-Tag` on a model and a poster on both
media hosts) — an R2 custom domain carries its own minimum TLS, which read 1.2 on creation.

**Zone differences, measured 2026-09-28 and deliberately not changed.** The `wear-run.com`
zone's HSTS is a year WITHOUT `includeSubDomains` (the zone value wins over the site's own
header); adding it would bind the email project's hosts, so it is an owner decision and the
probe waives only that for the two `.com` hosts. Browser Integrity Check, Hotlink Protection
and Early Hints are on for `.help` and off for `.com`. Email Obfuscation and Rocket Loader are
OFF on `.com`, as the nonce CSP requires (section 11.7).

**Web Analytics validates the page's hostname by suffix** (Cloudflare's FAQ): the token made
for `wear-run.help` drops every visit on `wear-run.com` without an error. The site and the
garment pages therefore report to a second Web Analytics site, host `wear-run.com`, created
2026-09-28 host-only with `auto_install: false` (nothing is injected into that shared zone;
our pages embed the tag themselves). Its token is in `apps/viewer/index.html` and, from the
moment the switch went live, in the CMS Worker's `CF_ANALYTICS_TOKEN` secret.

## Protecting the 3D models (added 2026-09-05)

Two controls, deployed by hand in the dashboard. They are **not in git** — nothing in
this repo can create or verify them — so this is the only operational record. The
reasoning and the live measurements are in the 2026-09-05 product-page audit, kept
privately since 2026-09-10.

### WAF custom rule — hotlinked models

| Field | Value |
|---|---|
| Name | `Block hotlinked 3D models (referrer must be our own origin)` |
| Expression | `(http.host eq "media.wear-run.help" and ends_with(http.request.uri.path, ".glb") and len(http.referer) > 0 and not starts_with(http.referer, "https://viewer.wear-run.help/") and not starts_with(http.referer, "https://cms.wear-run.help/"))` |
| Action | Block |
| Order | 2 (after the CMS-API skip rule) |

⚠️ **`len(http.referer) > 0` IS LOAD-BEARING — do not "tighten" it away.** The viewer's
own model fetch sent `Referer: https://viewer.wear-run.help/` (measured 2026-09-05, while the
garment pages lived on that host; since 2026-09-28 they are on `wear-run.com`, see §11.9) and **no `Origin` header
at all** (measured before the rule was written; a rule keyed on `Origin` would match
nothing). Dropping the length test would block every referrer-less client — `curl`, a
privacy browser that strips the header, the backup script — which is a self-inflicted
outage wearing a security badge. The failure mode of a miss is today's behaviour.

⚠️ **IT WAS `contains "wear-run.help"` FOR HALF A DAY, AND THAT WAS BYPASSABLE.**
`contains` matches the string anywhere in the referrer, so all five of these returned
**206**: `https://evil.com/wear-run.help`, `https://wear-run.help.evil.com/`,
`https://notwear-run.help/`, `https://evil.com/?x=wear-run.help`,
`https://viewer.wear-run.help.attacker.io/`. Anyone appending the string to their own
URL, or registering a lookalike subdomain, defeated it. Key on the referrer's **origin
prefix**, never on a substring of the host. Re-measured after the fix: all five 403,
and the viewer's own referrer, a deep viewer path, the CMS admin and a referrer-less
request all still 206.

*Since 2026-09-28 public pages fetch models from `media.wear-run.com`; its copy of this rule is in
section 11.9. The rule above is the `.help` original, which now serves the admin.*

**Images are deliberately NOT gated.** A poster with a hostile referrer still returns
200, on purpose — see PP3-N-07 in the audit.

### Response-header Transform Rule — `media.wear-run.help`

| Field | Value |
|---|---|
| Name | `media headers: Timing-Allow-Origin for the viewer's own page + CORP same-site …` |
| If | `(http.host eq "media.wear-run.help")` |
| Set static | `Timing-Allow-Origin` = `https://viewer.wear-run.help` |
| Set static | `Cross-Origin-Resource-Policy` = `same-site` |

**`same-site`, not `same-origin`.** The viewer and the media host share the registrable
domain `wear-run.help`, so the viewer's own fetches are allowed while a foreign page
embedding a model is refused by the browser itself — the half a WAF rule cannot do,
since a `Referer` is forgeable and this is not.

⚠️ **NEVER TWO RULES THAT SET THE SAME HEADER ON THE SAME HOST.** This domain *joins*
duplicate headers from every matching rule with a comma rather than picking a winner — the
same trap `_headers` has, documented in `apps/viewer/CLAUDE.md`. So a header this rule sets
(CORP, `Timing-Allow-Origin`) is changed in this rule. A second rule on the host is fine only
when it sets a header no other rule sets: the noindex rule below is one, and the probe fails on
`noindex, noindex`. (Until 2026-12-08 this note said "never a second rule on the same host".)

⚠️ **Verified before trusting it:** all 11 models still 206 with both headers,
`Timing-Allow-Origin` survived the edit, and every `og:image` across the sampled pages
points at `viewer.wear-run.help/og/…` rather than `media.wear-run.help`, so no
link-preview image is subject to CORP.

**Watched daily since 2026-09-17 (audit IM-13).** `scripts/zone-security-probe.mjs`, run by
`.github/workflows/uptime.yml`, reads a poster and a model named by the live payload and
fails if either stops answering `Cross-Origin-Resource-Policy: same-site`. For the posters,
this header is the whole protection: the WAF rule above matches `.glb` only, and images are
deliberately not gated. Measured that day, a page on another origin drew no poster in
Chromium, Firefox or WebKit, and the owner chose this daily check over widening the WAF rule.

### Response-header Transform Rule — noindex on 3D model files

Added through the API on 2026-12-08, one rule in each zone (owner's yes, risk group 3).

| Field | `wear-run.com` zone | `wear-run.help` zone |
|---|---|---|
| Name | `media: noindex on 3D model files` | the same |
| If | `(http.host eq "media.wear-run.com" and ends_with(lower(http.request.uri.path), ".glb"))` | the same with `media.wear-run.help` |
| Set static | `X-Robots-Tag` = `noindex` | the same |
| Body | `infra/cloudflare/media-glb-noindex.wear-run.com.json` | `infra/cloudflare/media-glb-noindex.wear-run.help.json` |

**Why.** On 2026-12-06 a Bing search listed raw `.glb` files from `media.wear-run.com` among the
site's results, and a buyer who clicks one gets the hotlink block page. Posters and renders are
deliberately left out: they belong in image search. Decision:
`docs/DECISION-MEDIA-GLB-NOINDEX.md`; adding, checking and undoing it: `docs/RUNBOOK.md` →
"Model files kept out of search results".

**A new rule takes some seconds to reach every edge.** On 2026-12-08 the header was absent 2 s
after the `wear-run.help` rule was added and present at 18 s; a check run straight after the
first `wear-run.com` attempt read no header, and that rule was taken off and added again. Wait
about 30 seconds before judging a change to this rule.

**Watched daily since 2026-12-08.** `scripts/zone-security-probe.mjs` reads the live payload's
model and poster on both media hosts and fails if a model does not answer exactly `noindex`, or
if a poster answers any `X-Robots-Tag` at all (`none` included). `scripts/media-noindex-check.mjs`
is the same test, run by hand.

### After changing an object in R2, PURGE

Deleting or overwriting an R2 object does **not** change what the edge serves. Measured
2026-09-05: two objects deleted from R2 and removed from the CMS still returned **200
with `cf-cache-status: HIT`** and ages of 178,483 s and 23,981 s, under
`max-age=31536000`. Without a Custom Purge of each exact URL the change is cosmetic for
a year. Caching → Configuration → Purge Cache → Custom Purge → URL, up to 30 at a time.
Verify with a **plain GET**, never a HEAD — they land on different edge cache entries on
this domain.

### Search Console

A **Domain** property `sc-domain:wear-run.help` was created 2026-09-05 and **auto-verified**
— Google recognised Cloudflare as the DNS provider, so no TXT record was needed. It
therefore depends on the zone staying on Cloudflare nameservers.
