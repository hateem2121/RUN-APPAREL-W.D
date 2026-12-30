# Runbook — operating the RUN APPAREL viewer

**In plain words:** How to run the live site: go live, undo a change, fix a problem.

**`pnpm` in this runbook means `npx --yes pnpm@12.15.0`.** Bare `pnpm` is missing or broken on the
maintainer's Mac (absent on 2026-10-24); root `CLAUDE.md` → Commands says why.

Day-to-day operations for the live stack. For first-time setup see
[CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md); for backups see
[BACKUP-RESTORE.md](BACKUP-RESTORE.md); for the July 2026 hardening history,
decisions, and lessons learned see [HARDENING-LOG.md](HARDENING-LOG.md).

## How deploys work

Every change reaches `main` through a pull request: the `main` ruleset refuses a direct
push and requires the checks `verify`, `e2e`, `audit`, `secrets`, `artwork` and Socket's
*Pull Request Alerts*. *(This said "a single `main` branch and no pull requests" until
2026-09-29; that stopped being true on 2026-08-19.)* Each pull request, and each merge to
`main`, runs `.github/workflows/ci.yml`:

1. **The gates**, in parallel — `verify` (lint, typecheck, unit tests with coverage,
   build, bundle weight; since 2026-11-28 two side-by-side jobs, `verify-tests` and
   `verify-build`, and `verify` passes only if both did), `e2e` (the browser tests; since 2026-09-29 they run on separate
   `e2e-shard` machines, eleven on trial since 2026-11-28: four viewer, seven website; `e2e` passes only if every one did), `audit`, `secrets`
   and `artwork`.
2. **deploy**, on `main` only, when every gate passed, `vars.DEPLOY_ENABLED == 'true'`
   *and* something a Worker is built from changed since the last successful deploy.
   Since 2026-10-26 a merge of only documents, tests or other workflows deploys nothing,
   because every deploy empties the shared page store (the `changes` job's `site` answer,
   `scripts/ci-changed-paths.mjs`); `gh workflow run ci.yml --ref main` deploys anyway.
   It backs up D1 and proves the backup restores,
   applies migrations, deploys the apex Worker and the CMS worker, builds + deploys
   the viewer to the **`run-apparel-viewer-site` Worker** (Static Assets; its only
   target since the 2026-07-22 cutover), then runs the live checks. To undo a deploy,
   see "Viewer: rolling back a deploy".

So: **open a PR, let the gates go green, merge, watch the Actions tab.** A red gate
never deploys. `gh run watch` follows the latest run from the CLI — and judge a run by
its `conclusion`, since `--exit-status` returns 1 for `cancelled` as well.

**Manual deploy fallback** (if CI is unavailable):

```bash
pnpm --filter @run-apparel/cms run deploy          # CMS worker (canonical command)
# Use the SAME API base URL as the VITE_API_BASE_URL repo variable (currently
# https://cms.wear-run.help, read with `gh` 2026-10-24 — see "API + media domain cutover" below):
VITE_API_BASE_URL="$(gh variable get VITE_API_BASE_URL)" pnpm --filter @run-apparel/viewer build
pnpm --filter @run-apparel/viewer exec wrangler deploy   # → run-apparel-viewer-site
curl -f https://cms.wear-run.help/api/health
```

Requires Cloudflare auth (`wrangler login` or `CLOUDFLARE_API_TOKEN`).

**The shrink service deploys in the same run, AFTER the site.** Since 2026-09-29 the
`deploy-shrink` job in `.github/workflows/ci.yml` builds and deploys
`run-apparel-viewer-shrink` (Worker + Container) once `deploy` has succeeded, and only when
the push changed something the shrink is built from (the list is in
`scripts/ci-changed-paths.mjs`). Before that it was a workflow of its own with a copy of
the gates.

> ✅ **Working since 2026-07-28** (run `30368254285`, the first success after 3
> failures). Before that the token could not push a container image, so the
> service was deployed by hand and every automatic redeploy silently did nothing.
>
> Note for the future: the service was healthy that whole time. An earlier version
> of this note said the pipeline was "not operational", inferred from CI logs
> rather than measured. **Query the platform, not the CI history:**
>
> ```bash
> node scripts/shrink-image-moved.mjs current --name run-apparel-viewer-shrink-shrinkcontainer
> ```
>
> That prints the image digest the container runs, from `wrangler containers info`.
> The deploy prints the digest before and after, so a green run carries its own proof
> the *image* moved and not just the Worker script. ⚠️ Do not judge it by `LAST MODIFIED`
> in `wrangler containers list`: on 2026-10-14 that column lagged a deploy by 3.5 minutes,
> then did not move at all for one (issues #177, #179).
> ⚠️ The digest itself can take up to about 16 minutes to move: Cloudflare replaces a busy
> container by sending SIGTERM, then SIGKILL after 15 minutes. Deploys usually move in about
> 73 s; on 2026-10-27 one took 11 minutes, and the old 3-minute check failed a good deploy
> (issue #279). The check now waits 17 minutes. A "did NOT move" before that is not a verdict:
> read the digest again.
>
> **The token this needs** (recorded because it took a live failure to work out,
> and Cloudflare documents none of it). There is no permission template for
> containers; it must be a **Custom** token created at
> https://dash.cloudflare.com/profile/api-tokens with:
>
> | Scope | Permission | Level |
> |---|---|---|
> | Account | Workers Scripts | Edit |
> | Account | **Containers** | **Edit** |
> | Account | **Cloudchamber** | **Edit** |
> | Account | Workers R2 Storage | Edit |
> | Account | D1 | Edit |
> | Account | Queues | Edit |
> | Account | Account Settings | Read |
> | User | User Details | Read |
> | Zone → wear-run.help | Workers Routes | Edit |
>
> Containers **and** Cloudchamber are both required — wrangler routes container
> work through its cloudchamber client, and its own OAuth flow asks for
> `containers:write` and `cloudchamber:write`. A token missing them builds the
> image fine and then fails on the push with `ApiError: Forbidden`,
> `{ error: 'Authentication error' }` — which names neither permission.
>
> To rotate it: `gh secret set CLOUDFLARE_API_TOKEN`, then
> `gh workflow run ci.yml` on `main` to confirm before relying on it (the shrink deploy moved
> into `ci.yml` on 2026-09-29; there is no separate shrink workflow).
>
> Manual fallback, if CI is ever unavailable (needs Docker running; on an
> Apple-silicon Mac the amd64 build is emulated and takes several minutes):
>
> ```bash
> pnpm --filter @run-apparel/shrink exec wrangler deploy
> ```
>
> Full diagnosis and the checklist state: [RAW-UPLOAD-PIPELINE.md](RAW-UPLOAD-PIPELINE.md).

## Deploying the shrink container

**GitHub CI deploys it, behind the same gates as the site.** The `deploy-shrink` job in
`.github/workflows/ci.yml` runs on a push to `main` when, since its own last successful deploy, anything changed in `apps/shrink/`,
`tools/asset-pipeline/` (not its Markdown), `packages/shared/`, the pnpm lockfile or
workspace file, `ci.yml`, or `.trivyignore` (the image scan's waivers, since 2026-10-20) — and on any by-hand *Run workflow* of CI, which is the manual
redeploy (it redeploys the unchanged site first). It waits for `verify`, `artwork`,
`audit`, `secrets`, `shrink-image-audit` (the base image's Trivy scan) and the site's
`deploy`, and runs only while the repository variables `DEPLOY_ENABLED` and
`SHRINK_DEPLOY_FROM_CI` are both `true`. A failed step opens a `deploy-failure` issue.
*(From 2026-09-10 to 2026-09-29 this was `shrink-deploy` in its own workflow file, behind
its own copies of those gates.)*

**It was off from 2026-09-08 to 2026-09-10 because of upload bandwidth.** CI then ran on a
self-hosted runner on the owner's Mac. The repository moved to GitHub-hosted runners when
it was re-created as public, which removed the bottleneck below, so the variable was set
back to `true`. The measurement that switched it off is kept, because it is why a home
machine is still the wrong place to push the image from:

The image builds here without trouble — measured on run 34251256826: **amd64, 54
seconds**, using the host Docker socket the self-hosted runner mounts. What fails is the
push:

| | |
|---|---|
| built image | **135 MB** |
| this Mac's upload, measured | **85 kB/s** (a 10 MB test did not finish in 120s) |
| 135 MB at 85 kB/s | **~26 minutes**, best case |

and one layer died as `net/http: timeout awaiting response headers` against
`registry.cloudflare.com`. Downloads are fine — the 1.3 GB Trivy database arrives in
about three minutes — so this is ordinary asymmetric home broadband, and the container
push is the only job in this repo that has to send anything outward.

### Do NOT connect Workers Builds to `run-apparel-viewer-shrink`

Connecting Cloudflare's Workers Builds to this repository was the 2026-09-08 plan, and it
was never done. Leave it that way. **Workers Builds deploys on every push to `main`,
whatever the gates in `ci.yml` say.** `needs:` stops CI's own `deploy-shrink` job; it
cannot stop Cloudflare's. So a pipeline change that fails
`artwork` would still reach the container. With CI deploying too, every change
would also be published twice.

### Deploying it by hand instead

Still supported and sometimes the right answer — from any machine with real upload
bandwidth, with Docker running:

```bash
CLOUDFLARE_API_TOKEN=$(cat ~/cf_token.txt) DOCKER_DEFAULT_PLATFORM=linux/amd64 npx --yes pnpm@12.15.0 --filter @run-apparel/shrink exec wrangler deploy
```

⚠️ `DOCKER_DEFAULT_PLATFORM` is **not optional on an Apple Silicon Mac**. Cloudflare
Containers run amd64; without it the build silently follows the host, publishes an arm64
image, reports success, and fails only when a garment is processed — and the drift check
cannot see it, because the image did move.

## Deploy safety gate

The `deploy` job runs in the **`production`** GitHub Environment. To make every
production deploy pause for a human approval:

- GitHub → repo *Settings → Environments → production → Required reviewers* → add
  yourself (and anyone else who may approve). Now each push to `main` that would
  deploy waits in the *Deploy* job until a reviewer approves in the Actions run.

> **Note (checked 2026-07-22):** on a **private** repo under a personal account,
> the *Deployment protection rules* section (required reviewers / wait timer)
> only appears with **GitHub Pro** or higher — on the Free plan the environment
> page shows only branches/secrets/variables. Decision: skipped for now; the
> automated gates (verify + audit + health check) remain the deploy protection.
>
> **Still the decision on 2026-10-24**, though the repo is public since 2026-09-10: `ci.yml`
> records `production` as a label and the reviewer step as a closed decision (budget), not an
> unfinished setup step. Do not list it as pending.

This layers on top of the code-review that happens before `main` (see below). The
deploy job also `needs` both `verify` (typecheck/test/build/e2e) and `audit`
(high/critical vulnerabilities), so a red build or a new vulnerability blocks the
deploy regardless of approval.

**Optional pre-prod staging.** For a full staging environment, create *isolated*
staging resources (never the live ones): `run-apparel-viewer-db-staging` (D1),
`run-apparel-viewer-media-staging` (R2), and a `run-apparel-viewer-cms-staging`
worker via a `[env.staging]` block in `apps/cms/wrangler.jsonc`, then add a CI job
that deploys to staging on demand for validation before promoting to production.

## The website shows an old copy of a page

Since 2026-10-24 the website's pages, `sitemap.xml`, `llms.txt`, `robots.txt` and the garment
data are kept in Workers Cache, a store shared by every Cloudflare data centre, in front of the
CMS Worker's `SitePages` entrypoint (`apps/cms/worker.mjs`, `apps/cms/pageCache.mjs`).

- **A CMS save reaches every page within about a minute.** Since 2026-10-25 every save of a
  product, a picture or the site settings marks the kept copies stale (`SitePages.invalidateKept`,
  from `apps/cms/src/lib/contentVersion.ts`), and a region is served the old copy while the new one
  is drawn. A page a link fetched ahead in the visitor's browser is reused for at most 60 seconds
  (`staleTimes.static` in `apps/cms/next.config.mjs`).
- **A live garment's new 3D, colours or status is never shown late** (D65, 2026-12-24). Such a save
  deletes that garment's kept data (`SitePages.forgetGarments`), so the next visitor in each region
  waits for it to be drawn, about 1 to 3 seconds, once. The garment page's own memory is a minute.
  Cloudflare allows 25 of these calls and then 5 a minute for the whole account; a refused one is
  tried twice more, 12 seconds apart, and then says `the store refused to purge` in Workers Logs. If
  you see that line, save the garment once more a few minutes later.
- **Since 2026-10-27 taps between pages are kept too** (`apps/cms/tapStore.mjs`): the data a
  tap fetches, and the data a hovered link fetches ahead, which has a key of its own.
- **A deploy starts an empty store**, which the CI step "Post-deploy warm-up of the shared page
  store" fills straight away (`scripts/warm-shared-store.mjs`; its log says how many pages came
  from the store on the second pass), and "Post-deploy warm-up of the buyer regions" fills
  Pakistan's copies (`scripts/warm-regions.mjs`; its log says how many a second pass found kept).
- **To empty the store by hand**, save anything in the CMS, or redeploy. ⚠️ The zone's
  **Caching → Purge** button does NOT touch it: Workers Cache belongs to the Worker, not the zone.
- **To see whether a page came from the store**, read its `Server-Timing` header with a plain
  GET: `page-cache;desc="hit"` (the store), `"miss"` (just drawn) or `"skip"` (drawn and
  deliberately not kept: an error page, a page drawn from the fallbacks).
- **To switch only the taps' store off, without a deploy**, set the KV key `rsc-store` to `off`
  in the namespace the CMS Worker binds as `SITE_CACHE` (`apps/cms/wrangler.jsonc`): every tap is
  drawn again, as before 2026-10-27. Delete the key to switch it back on. Measured 2026-10-27:
  it took effect within 17 seconds and cleared within 7 (the Worker reads it with a 30-second
  cache, `VERSION_CACHE_SECONDS`). From `apps/cms`:
  `npx wrangler kv key put rsc-store off --binding SITE_CACHE --remote`, and
  `npx wrangler kv key delete rsc-store --binding SITE_CACHE --remote`; or Storage & Databases →
  KV in the dashboard.
- **To put the content version back in the pages' keys, without a deploy**, set the KV key
  `page-store-mode` to `versioned` in the same namespace (`apps/cms/pageCache.mjs`
  `STORE_MODE_KEY`): each save then starts fresh keys instead of marking copies stale.
- **To key the pages by the deploy again, without a deploy**, set the KV key `page-store-build`
  to `per-deploy` in the same namespace (`apps/cms/pageCache.mjs` `STORE_BUILD_KEY`): every deploy
  then retires every kept page and tap, as before 2026-11-04. Since then they are keyed by the
  website build's fingerprint (`apps/cms/siteBuild.mjs`), which the deploy hands the Worker as
  `SITE_BUILD`, so a deploy that leaves the website alone keeps them. A page's Server-Timing names
  it (`site-build;desc="site-…"`). Delete the key to switch back.
- **To switch the store off**, set `"SitePages": { …, "cache": { "enabled": false } }` in
  `apps/cms/wrangler.jsonc` and deploy, or roll back to a version from before 2026-10-24: a
  rollback restores that version's cache setting too.

## Undoing a bad deploy (rollback)

Until 2026-08-08 this runbook had no rollback section at all — the deploy gates
were the entire story, and they only stop a build that fails. A build that passes
every gate and is still wrong had no written way back.

🟡 **Since 2026-11-07 the CMS and viewer go live only AFTER their checks pass.** `ci.yml` uploads
each new version, deploys it at 0% beside the live one, proves the checks reach it
(`scripts/version-overrides.mjs verify`: the version address answers the new id WITH the override
header and the old id without it; since 2026-11-18 it asks the WITH-header question again, up to
about 30 s in all, while the old version is still answering, because Cloudflare says a deployment
change takes time to reach every location. Main run 44296435136 stopped on exactly that, 3.45 s
after staging, and its re-run passed), runs health, payload, link-preview and security checks
against it, and only then moves it to 100%. So read a red deploy by WHICH step failed:
- **Before "Move the four new versions to 100%"** — nobody received the new version. The step "Undo the
  staging" takes it back out of the deployment; there is nothing to roll back. Fix and push.
  ⚠️ The D1 migrations DID run (they come first), and the old version is serving against them.
- **"Move the four new versions to 100%" or later** — it is live, and everything below applies.
- **"Stage the four new versions" refuses with "already split"** — a version is still at 0% from an
  earlier run. `wrangler versions deploy <live-id>@100% --name <worker> --yes` (the id from
  `wrangler deployments status`) clears it.
The apex Worker and the shrink still deploy the old way, straight to 100%.

**Decide which of the two you are doing first**, because they are not
interchangeable:

| | `wrangler rollback` | `git revert` + push |
|---|---|---|
| Speed | ~30 seconds | a full CI run |
| Restores | one Worker, to a previous version | everything, through all gates |
| Leaves `main` | **lying** — HEAD is not what's live | honest |
| Use when | the site is broken *right now* | anything less urgent |

`wrangler rollback` is the fire extinguisher. **Always follow it with a
`git revert`**, or the next push to `main` that changes code silently redeploys the
bad build on top of your rollback (a docs-only push deploys nothing since 2026-10-26).

### The commands

Verified against the pinned wrangler **4.176.2** (`wrangler rollback --help`, 2026-12-29), not
recalled:

```bash
# 1. See what you can go back to (10 most recent):
npx wrangler@4.176.2 versions list --name run-apparel-viewer-site

# 2. Roll back. Omit the version-id to take the previous one:
npx wrangler@4.176.2 rollback <version-id> --name run-apparel-viewer-site -m "why"
```

The four Worker names:

| Worker | What breaks if it is bad |
|---|---|
| `run-apparel-viewer-site` | the public viewer — what a lead sees |
| `run-apparel-viewer-cms` | the admin *and* the API the viewer reads |
| `run-apparel-viewer-shrink` | garment processing only; the live site is unaffected |
| `run-apparel-apex-404` | the private catalogue and profile links, and the retired apex PDF paths |

⚠️ **`run-apparel-archive` is deleted (absent from the account's R2 bucket list, read
2026-10-24), so `run-apparel-viewer-shrink` cannot be rolled back to any version deployed
between 2026-09-03 and the archive's retirement** — those versions
bind that bucket, and Cloudflare refuses a rollback to a version whose R2 binding names a
bucket that no longer exists. For that Worker use `git revert` + push.

Rolling back the **viewer** is the safe one — it holds no data and reads only the
public API.

### Routes are not versions — rolling back the site's address

`wrangler rollback` restores a Worker's CODE and leaves its ROUTES where they are. To
⚠️ **This undoes the 2026-09-06 change on the old `wear-run.help` apex only.** Since the domain
move of 2026-09-28 the site lives on `wear-run.com`; to undo THAT move, follow
[CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md) §11.9, "Undo". To
put the old apex back the way it was before 2026-09-06 (the PDF Worker answering everything):

1. remove the two wildcard routes from `apps/cms/wrangler.jsonc` and deploy the CMS
   Worker — the site stops answering on the apex;
2. restore `wear-run.help/*` and `www.wear-run.help/*` on `infra/apex-404/wrangler.jsonc`
   and deploy the PDF Worker.

**That order, not the reverse** — a pattern belongs to one Worker at a time, and the
second deploy is refused while the first still holds it. `scripts/apex-probe.mjs` will
then FAIL on the apex root (it expects the site), which is correct and is the reminder to
revert this section's steps in the repo too.

### The front door: switching it off

Since 20 Nov 2026 a small Worker, `run-apparel-site-door` (`apps/cms/door.mjs`), runs in front
of the site's Worker on the routes listed in `apps/cms/wrangler.door.jsonc`: every address on
`wear-run.com` since 21 Nov 2026 (stage 2), and the garment data on `cms.wear-run.help`. It
answers a page the store already holds without the site's Worker having to start, sends garment
pages straight to the viewer Worker, and hands everything else on untouched. It is NOT in front
of `wear-run.help`, `www.wear-run.help` or `www.wear-run.com`.

If a page looks wrong and the door is suspected, switch it off first and look second. Two ways,
fastest first:

1. **No deploy, about 30 seconds:** in Cloudflare, Workers KV, the `SITE_CACHE` namespace, add
   the key `front-door` with the value `off`. The door then hands every website page and every
   garment-data request on to the site's Worker. Garment pages still go to the viewer Worker, as
   the site's Worker would send them. Delete the key to switch the door back on.
2. **Remove it from the path altogether:** in Cloudflare, on the `wear-run.com` zone and the
   `wear-run.help` zone, Workers Routes, delete the routes that name `run-apparel-site-door`. The
   site's Worker keeps its Custom Domains, so it answers every request itself at once, exactly as
   before the door. The next deploy puts the routes back unless the `routes` list in
   `apps/cms/wrangler.door.jsonc` is emptied in the same change. A deploy still gets through with
   the door on no route: its check says "no version of run-apparel-site-door answered" as a
   warning and carries on.

**Where the door's own wait goes (since 24 Nov 2026).** A copy of the door that has just started
reads three things before it can ask the store, and says how long each took in the answer's
`Server-Timing` header: `door-switch` (the `front-door` switch), `door-flags` (the
`page-store-build` flag) and `door-build` (the site's build-name file). A copy that still
remembers them adds nothing, so most answers carry no `door-` marks. A wait of 100 ms or more is
also one line in Workers Logs with the field `doorWait`. Why: on 23 Nov 2026 the first garment
data requests from Sydney after a quiet spell took 582 to 862 ms as store hits, and about 400 ms
of that was in these three reads with nothing measuring them. Read the marks with
`curl -s -o /dev/null -D - https://cms.wear-run.help/api/public/viewer/rxps/wine`.
The marks found it the same day: three waits of about 210 ms in a row (the switch, the flag, then
the answer's own `kv`), each a KV read the region had not made lately. Since then the door starts
every such read together (`startSettingsReads` in `apps/cms/door.mjs`), so a fresh copy shows one
wait, in `door-switch`, with `door-flags` and `kv` near 0. Three waits again means that line was lost.
Since 25 Nov 2026 the build-name file is asked for at that same moment too (`startBuildRead`): on
24 Nov it still waited for the switch and read 223 to 231 ms in `door-build` from Sydney. A fresh
copy now shows `door-build` as only what is left once the switch has answered. With the switch at
`full` or `off`, a copy that has never had the switch's answer reads the site-only Worker's
build-name file once before it knows; that is a static file and runs none of that Worker's code.

**How the door is deployed (since 21 Nov 2026).** With the other two Workers: `ci.yml` uploads its
new version, stages it at 0%, and the pre-live checks name it in the override header, so they
pass through the NEW door. `https://wear-run.com/products/__door/version` answers which version
of the door a request reached. Until that day the door was deployed after the checks, and the
checks passed through the live one: a door with a fault failed every deploy, its own fix
included (runs 44767665680 and 44781104367 on 20 Nov). If that ever happens again, the way out
that worked on 21 Nov, with the owner's yes, from `apps/cms` on the fixed commit:

```bash
npx wrangler versions upload --config wrangler.door.jsonc --tag door-fix
npx wrangler versions deploy <live-id>@100% <new-id>@0% --config wrangler.door.jsonc -y
# prove it: the same request through each version, by header
curl -s -o /dev/null -w '%{size_download}\n' -H 'Accept-Encoding: gzip' \
  -H 'Cloudflare-Workers-Version-Overrides: run-apparel-site-door="<new-id>"' \
  https://wear-run.com/products/rxps/wine
npx wrangler versions deploy <new-id>@100% --config wrangler.door.jsonc -y
```

Then re-run the failed deploy. That day the old door answered a gzip-only request with 86,661
uncompressed bytes and the fixed one with 20,664 gzipped, six times out of six each.

To check which Worker answered: a kept website page says `page-cache;desc="hit"` in its
`Server-Timing` header either way, so compare times instead. The first request after a quiet
spell took about 1 to 1.5 s through the site's Worker alone (probes of 20 Nov 2026, US and
Australia). Through the door, three US bursts on the garment data measured p90 145, 293 and
181 ms on 21 Nov (1,467, 1,389 and 1,791 before), and single visitors in the US, UK, Germany and
Australia got a garment page in 90 to 406 ms. `scripts/first-visit-burst.mjs` asks the same
question every Monday (`perf-watch.yml`) and fails when the first byte is not under 800 ms at p90.

**If first visits are slow right after a deploy (21 Nov 2026).** A deploy that changes the website
empties every region's page store, by design: a kept page names script files only its own build
has. What refills it: `warm-shared-store.mjs` from the CI runner's US region, then
`warm-regions.mjs` from seven countries (`scripts/warm-regions.countries.json`: 27 addresses each
since 24 Nov 2026, one probe each, 245 of Globalping's 250 free tests an hour). Every other first visit is covered by
the shared copy of the page in R2, kept in THREE buckets (`run-apparel-page-copies`, Asia-Pacific;
`run-apparel-page-copies-enam`, Eastern North America; `run-apparel-page-copies-eeur`, Eastern
Europe, added the same day as the test for Pakistan and the Middle East), read at once, first answer wins. In
Workers Logs, `{"pageCopy":"hit","from":"enam"}` says which bucket answered and how long it took;
`"miss"` at 1,500 ms is a read that ran out of time. Measured before the second bucket and the
longer wait: copies took a median 805 ms to read, the site's Worker gave up at 400 ms 80 times out
of 84, and each of those pages was drawn instead (947 ms at the median, 2,826 ms at p90). The garment
data has a shared copy too since 21 Nov 2026 (`viewerApiCache.mjs` `apiCopyName`; log lines say
`dataCopy`): its name holds the data's shape and the content version, so a product save in the CMS
makes every older copy unreadable within about 30 seconds.

**Old builds' page copies are deleted every hour (1 Dec 2026).** Each website build writes its own
copies, and about 10 builds a day stacked up in the 8 days the buckets' lifecycle rule keeps them:
on 1 Dec (a full listing of each bucket through the Cloudflare API, before 06:30 UTC) each bucket held
1.122 GB, of which the live build and data shape were 27 MB, and the
account passed R2's free 10 GB (weekly check `scripts/r2-budget-probe.mjs`). The front door
(`apps/cms/door.mjs` `cleanUpCopies`, `apps/cms/copyCleanup.mjs`) runs at minute 23 of every hour:
it reads both Workers' `/__site-build.txt`, then deletes from all three buckets every build and data
shape except the live ones, the one before each (for a rollback) and one spare (a deploy whose
checks failed after writing copies). It deletes nothing when a
build file does not answer, and never touches a name it does not recognise. **The switch, no
deploy:** KV `copy-cleanup` in `SITE_CACHE` = `delete` deletes; with the key absent (or any other
value) it only reports. To stop deleting at once, delete the key. In Workers Logs
(`run-apparel-site-door`) each run prints one `{"copyCleanup": …}` line a bucket: `report` or
`deleted`, with the objects and MB it removed (or would have) and the names it kept; `skipped`
means the live builds could not be read; `failed` names the bucket.

**If the site's own pictures answer 404 (21 Nov 2026).** Switch the door off first (way 1 above),
then look. That day, from 09:52 to 11:05 UTC, every file in `apps/cms/public` (factory photos,
the favicon, the standards logos) answered 404 on `wear-run.com` and 200 on `www.wear-run.help`,
which the door is not on. The door is on a route, in front of the static files as well as the
pages, and it asked the page store for a photo as if it were a page; Next has no such page. It now
hands on any address that ends in a file extension (`door.mjs` `isStaticFile`).
`scripts/apex-probe.mjs` asks for two of those files after every deploy and in `uptime.yml`.
To check by hand: `curl -sI https://wear-run.com/favicon.ico` must say `200` and an image type.

**If the garment data is slow and the pages are not (21 Nov 2026).** In Workers Logs, look for
`[front-door] the site build read answered` from `run-apparel-site-door`: the door could not read
the live build's name (`/__site-build.txt`) and is handing every request on. That happened the
hour its route became `wear-run.com/*`: the file's address was then on the door's own route, a
door started by a request on `cms.wear-run.help` could not fetch it, and three US bursts on the
garment data read p90 1,163 and 933 ms while garment pages (134 and 115 ms) and website pages
(231 and 95 ms) passed. To tell the two cases apart in the logs: a garment-data request the door
answered has no matching request on `run-apparel-viewer-cms`; one it handed on has one, with the
visitor's own user-agent. The door has asked for the file over its `SITE_FILES` service binding
since that day, which no route or firewall rule can stand in front of.


### The site-only Worker: switching it off

Since 22 Nov 2026 the pages of `wear-run.com` are drawn and kept by a second Worker,
`run-apparel-site-only` (`apps/cms/wrangler.site.jsonc`): the same code as the CMS Worker, built
with `SITE_ONLY=1`, which leaves out the admin's screens and the CMS API. It is smaller (16,182 KiB
against 22,035, measured that day), and a smaller Worker starts sooner for a visitor whose page
is not kept. It has NO address of its own: the front door reaches it over two bindings. The CMS
Worker (`run-apparel-viewer-cms`) still holds `wear-run.com` as its Custom Domain and still holds
the whole website, so it can serve every visitor by itself at any moment.

What goes where: a GET or HEAD on `wear-run.com` (a page, its scripts, a photo) goes to the
site-only Worker. Everything else goes to the CMS Worker as before: the admin and the API on
`cms.wear-run.help`, the garment data, and every form post (contact, careers, the template
download), because only the CMS Worker holds the mail and Turnstile secrets.

If a website page looks wrong and this Worker is suspected, switch it off first and look second:

1. **No deploy, about 30 seconds:** in Cloudflare, Workers KV, the `SITE_CACHE` namespace, set the
   key `front-door` to the value `full`. The door stays on and sends every visitor to the CMS
   Worker and its page store, exactly as before 22 Nov 2026. Delete the key to use the site-only
   Worker again. (`off` in the same key still switches the whole door off, as below.)
2. **Check it worked:** `curl -s https://wear-run.com/__worker/version` names the Worker that
   answered: `run-apparel-site-only` when it is in use, `run-apparel-viewer-cms` when it is not.
3. **Fill the other Worker's page store.** Each Worker keeps its own store, and Cloudflare keeps
   a kept page per region, so the Worker just switched TO starts with whatever it held before.
   On 23 Nov 2026 the switch to `full` was followed by a warm-up from one machine in Lahore;
   Ahrefs' crawl from the US eight minutes later found 137 of 190 website pages not in the store
   there, and 249 pages took 200 to 500 ms that had taken under 200 ms the day before (the shared
   copies answered, so none took a second). `node scripts/warm-shared-store.mjs` fills only the
   region it runs from; the store fills itself elsewhere as pages are asked for. A deploy does
   not have this gap: its warm-up runs after the new versions are live.

**Its secrets.** The site-only Worker is a second Worker, and a second Worker gets none of the
first one's secrets. `apps/cms/workerSecrets.mjs` lists what it must hold (`PAYLOAD_SECRET` and
`SENTRY_DSN` from the deploy, `CF_ANALYTICS_TOKEN` set once by hand) and what it must not need.
It went live on 22 Nov 2026 without `CF_ANALYTICS_TOKEN`: every website page went out with no
Cloudflare analytics tag until the switch above was set at 03:23 UTC on 23 Nov (issue #455).
Compare `wrangler secret list` with `wrangler secret list --config wrangler.site.jsonc` (both
print names only) before using this Worker again. The deploy now checks the tag on the new
versions before they serve anyone (`ci.yml`, "Pre-live analytics tag").

A secret added later does not reach a page the store already keeps. Measured 23 Nov 2026, after
the token was set on the site-only Worker: `/`, `/products`, `/contact` and `/ru` still came from
its store without the tag (`page-cache;desc="hit"`), while the same four drawn fresh (any query
string, which the store never keeps) carried it. The store's key names the website build and the
content version, never the Worker's version, so the kept copies last until the next deploy that
changes the website's source, or the next CMS save. Add a secret, then deploy, then switch.

A deploy still gets through while it is switched off: the deploy's checks carry the override
header, and the door hands a request with that header to the site-only Worker whatever the switch
says, so a Worker that is switched off is still checked before it could be switched on. If the
site-only Worker fails by itself (it throws, or answers 500 or more), the door asks the CMS Worker
for the same page and writes `[front-door] the site-only Worker …` in its logs: search Workers
Logs for that line before believing all is well.

A CMS save reaches both Workers' kept pages: `src/lib/contentVersion.ts` tells the CMS Worker's
own store and, over the `SITE_ONLY_PAGES` binding, the site-only Worker's. To remove the Worker
for good: revert the pull request that added it, wait for that deploy, then delete
`run-apparel-site-only` in the dashboard (the door and the CMS Worker bind it, so deleting it
first would fail their next upload).

### ⚠️ Rollback does not undo a database migration

`ci.yml` applies pending D1 migrations **before** the Workers deploy, in a
separate gated step. So rolling the CMS Worker back to yesterday's version leaves
**today's schema** underneath it.

This is survivable *only* because migrations here are meant to be additive
(expand/contract), which is stated under "Database migrations" below — an older
Worker tolerates a newer additive schema. If the migration was **not** additive,
a Worker rollback alone will not save you and may make things worse. In that case
go to [BACKUP-RESTORE.md](BACKUP-RESTORE.md) and D1 Time Travel first, and roll
the schema back with `migrate:remote:down` before the Worker.

**Rolling back the CMS Worker without checking what migrated is the move most
likely to turn a visible outage into a data problem.** Check first:

```bash
cd apps/cms   # where wrangler.jsonc declares the database, as for every D1 command here
npx wrangler@4.176.2 d1 migrations list run-apparel-viewer-db --remote
```

### Not yet verified here

`wrangler rollback` on a **Static Assets** Worker is documented by Cloudflare to
restore that version's assets along with its script, but **that has never been
exercised on this account**, and the viewer is assets-only. Treat the viewer
rollback as very likely to work and confirm with a real page load rather than the
command's exit code — the same discipline the cached-404 incident forced on
`media.wear-run.help` (see "Uploading GLB assets").

`git revert` + push has no such uncertainty: it rebuilds and redeploys through
every gate. **When you have the minutes to spare, prefer it.**

> ⚠️ **TWO EXCEPTIONS, BOTH IN `infra/apex-404/`.**
>
> 1. `git revert` across the apex reconciliation commit (2026-08-30) redeploys an
>    `index.js` that returns 404 for **every** path and declares no R2 binding.
> 2. **Rolling back or reverting the private-links change (decided 2026-09-11, live
>    from the merge that deploys it) re-opens the guessable PDFs.** The earlier code
>    serves the PDF for any path `/catalogue` or
>    `/profile` — on the apex, and on the `catalogue.` / `profile.` hosts of BOTH zones
>    too (`wear-run.help` and, from 2026-09-17, `wear-run.com`), because
>    `wrangler rollback` restores code, not routes, and the custom domains stay attached.
>    If that is not acceptable for the minutes a fix takes, detach them as well: list with
>    `GET /accounts/{account_id}/workers/domains?service=run-apparel-apex-404`, detach each
>    with `DELETE /accounts/{account_id}/workers/domains/{domain_id}`. Deploying the fix
>    attaches them again.
>
> After either, run `node scripts/apex-probe.mjs` and open both private links.

### After any rollback

1. Load `https://wear-run.com/products/rxps/wine` in a browser and confirm the
   garment renders — not just that the URL returns 200. This deployment serves
   `index.html` with **HTTP 200 for every unmatched path**
   (`not_found_handling: single-page-application`), so a status code proves
   nothing on its own.
2. `curl -f https://cms.wear-run.help/api/health`
3. `git revert` the offending commit so `main` matches what is live.

## Database migrations

Migrations are applied by an **explicit, gated CI step** — the deployed Worker no
longer migrates on cold start (that lazy `prodMigrations` path hung in production
once and has been removed). In `.github/workflows/ci.yml` the `deploy` job runs
`pnpm --filter @run-apparel/cms migrate:remote` **before** it deploys the new
Worker: it applies any pending committed migrations to the **remote** production
D1, and only if that succeeds does the new Worker ship. So the new code never
serves traffic against a stale schema, and a failed migration blocks the deploy
instead of hanging live requests.

How it targets the live DB: `migrate:remote` sets `PAYLOAD_MIGRATE_REMOTE=1`,
which makes `payload.config.ts` open the production D1 through
`apps/cms/wrangler.migrate.jsonc` (its D1 binding is `remote: true`) via wrangler's
`getPlatformProxy`. It needs `CLOUDFLARE_API_TOKEN` (Account + **D1: Edit**) and
`PAYLOAD_SECRET` in the environment — both already CI secrets.

**Adding a migration:**

```bash
# 1. change collections, then generate the migration
pnpm --filter @run-apparel/cms migrate:create <name>
# 2. review the generated src/migrations/* files. Prefer ADDITIVE changes
#    (new tables/columns) so the running Worker tolerates the new schema in the
#    brief window between migrate and deploy (expand/contract).
# 3. commit and push — the next deploy's migrate step applies them, then deploys.
```

**Apply / roll back by hand** (needs Cloudflare auth: `wrangler login` or
`CLOUDFLARE_API_TOKEN`, plus `PAYLOAD_SECRET`):

```bash
node scripts/backup-d1.mjs                              # ALWAYS back up first
pnpm --filter @run-apparel/cms migrate:remote           # apply pending → remote D1
pnpm --filter @run-apparel/cms migrate:remote:down      # roll back the most recent batch
```

The `down` runner (`payload.db.migrateDown()`) reverses the latest migration
**batch**, so batch bookkeeping in `payload_migrations` must be correct — see
"Canonicalising migration history" below. Test any rollback against a throwaway DB
first (`docs/BACKUP-RESTORE.md` shows the scratch-DB pattern).

**If a migration fails** (deploy stops, or health check red afterwards): back up,
inspect what's applied, then re-run the migrate or apply the SQL by hand:

```bash
node scripts/backup-d1.mjs
cd apps/cms
npx wrangler@4.176.2 d1 execute run-apparel-viewer-db --remote \
  --command "SELECT id, name, batch, created_at FROM payload_migrations ORDER BY id"
# last-resort manual apply of a specific migration's SQL:
npx wrangler@4.176.2 d1 execute run-apparel-viewer-db --remote --file src/migrations/<file>.sql
```

### Canonicalising migration history

During an earlier recovery a `payload_migrations` row was inserted by hand, so the
table should be verified once against the canonical history. Its first two rows must read
(29 committed migrations on 2026-10-24; the rest follow `apps/cms/src/migrations/index.ts`):

| id | name | batch |
|---|---|---|
| 1 | `20260720_185735_initial` | 1 |
| 2 | `20260721_084024_add_events` | 2 |

Verify the live table matches (run after a backup):

```bash
cd apps/cms
npx wrangler@4.176.2 d1 execute run-apparel-viewer-db --remote \
  --command "SELECT id, name, batch FROM payload_migrations ORDER BY id"
```

If a `dev`/`NULL` marker row is present, or the batch numbers differ, reconcile it
(back up first — this edits live bookkeeping, not data):

```bash
cd apps/cms
npx wrangler@4.176.2 d1 execute run-apparel-viewer-db --remote --command "
  DELETE FROM payload_migrations WHERE name IS NULL OR name = 'dev';
  UPDATE payload_migrations SET batch = 1 WHERE name = '20260720_185735_initial';
  UPDATE payload_migrations SET batch = 2 WHERE name = '20260721_084024_add_events';
"
```

Getting the batches right matters so `migrate:remote:down` rolls back exactly the
last migration and no more.

## CI quality gates

Beyond typecheck/test/build/e2e, CI runs these on every push to `main` and every
pull request:

- **Secret scanning** — gitleaks (the `secrets` job in `.github/workflows/ci.yml`,
  config `.gitleaks.toml`). A hit fails the run and **gates the deploy** (the
  `deploy` job needs it). It used to live in its own `security.yml`, where it
  could only fail its own run — `needs:` cannot reach across workflows, so a
  commit carrying a live key was scanned, went red, and deployed regardless. That
  is why it is a job here rather than a separate file. Real secrets never belong
  in git; use `wrangler secret put` / GitHub secrets. Add proven false positives
  to the allowlist in `.gitleaks.toml`.
- **Dependency vulnerabilities** — `audit-ci` (config `audit-ci.jsonc`) fails on
  **high/critical** advisories and **gates the deploy** (the `deploy` job needs
  it). To clear one: bump the dependency, add an `overrides` pin in
  `pnpm-workspace.yaml` for a fixed transitive version (how the `tmp` advisory
  was resolved), or — only if
  unfixable and not exploitable here — add the `GHSA-…` id to `allowlist` in
  `audit-ci.jsonc` with a dated reason.
- **Artwork legibility** — `pnpm eval:artwork` (the `artwork` job) renders the real
  wordmark alpha before and after the real decimation chain and measures how much
  moved. It **gates the deploy** (since 2026-08-06). This is the only gate that
  looks at what a buyer sees: the other three test `alphaMode`, dependencies and
  secrets, none of which change when decimation smears a printed logo.

  It was introduced observe-only on the worry that CI's rasteriser would produce
  different numbers from a developer Mac. That was measured and is **false** —
  0.520% / 0.520% / 6.230% (fidelity / balanced / control, 2026-09-03 fixture with fabric
  and thread; 1.650 / 3.070 / 9.370 on the 2026-08-06 fixture) on a Mac and on CI runs,
  identical to three decimal places, because the eval diffs two renders taken by
  the same browser in the same run and the rasteriser cancels.

  If it goes red, **look at the contact sheet it names** before touching the
  ceiling. It also asserts a negative control, so it fails itself if it stops being
  able to detect damage.
- **Artwork legibility on the real garment** — `pnpm eval:artwork:real`. **MANUAL
  AND LOCAL**, not in CI and not scheduled. See "The canonical raw garment" below
  for why, and for how to run it.
- **Performance budget** — Lighthouse CI (`lighthouserc.json`) against the viewer
  served with the e2e mock. Deterministic byte budgets fail on a real regression;
  category scores are non-blocking warnings (they swung 0.64/0.88/0.87 across
  three runs of an identical build, so gating on them would block releases at
  random). This job is informational — make it a required check via branch
  protection to enforce it.

  **Read what it measures.** The page it scores carries the ~10 KB placeholder
  GLB, so it says nothing about a real 8–40 MB garment; the `total-byte-weight`
  assertion was removed in 2026-08-03 because it conflated the app shell with the
  model. What remains is scoped to the shell — script / stylesheet / font — which
  *is* byte-identical in production, at 16–46% above measured.
- **Accessibility** — axe-core in the Playwright suite
  (`apps/viewer/e2e/a11y.spec.ts`), across **five** page states: the product page,
  the unavailable state, the retired-colourway notice, the poster-only fallback
  and the expanded customisation accordion. It covered only the healthy product
  page until 2026-08-03 — i.e. every screen a visitor reaches when something has
  gone wrong was unscanned, and those are the ones carrying the extra live
  regions and injected meta tags. Fails on serious/critical **structural**
  violations; colour-contrast is advisory (a deliberate palette decision).
- **Browsers** — the e2e suite runs Chromium, **WebKit**, **mobile Safari** and
  **Firefox**, plus a SwiftShader project for the real-WebGL test. It ran Chromium
  twice and nothing else until 2026-08-03, which meant iOS Safari — the browser a
  QR code on a garment tag actually opens — had never executed a line of it.

  The WebGL test **fails** rather than skips when no GL context is available. It
  used to `test.skip`, so the single most valuable test in the repo passed
  silently whenever SwiftShader failed to start.

  `retries: 1` in CI: Playwright reports a test that fails then passes as
  **flaky** in its own section, so flakes stay visible and countable while a real
  failure still fails both attempts and still stops the deploy.
- **Post-deploy viewer payload** — `scripts/smoke-viewer-payload.mjs`, run after
  the deploy in `ci.yml` and on every `uptime.yml` run (every 6 hours since 2026-09-29, daily before;
  GitHub delivers a median of ~45 min — see "Uptime alerts"). Until 2026-08-05
  the only post-deploy check was `curl /api/health`, which returns `{"ok":true}`
  from a worker with an **empty database** — it proves the process is up and
  nothing about whether a buyer scanning a QR tag sees a garment. The uptime
  workflow's viewer curl was no better: the SPA shell returns 200 and renders its
  no-model state.

  The script fetches `/api/public/viewer/rxps/wine` and asserts a product, at
  least one colourway, and a model URL that really fetches and is over 100 KB.

  **The default colour slug must be a LIVE one.** It was `navy` until 2026-08-05,
  when that colourway was retired — and the check kept passing, because a retired
  slug correctly falls back to the default colourway. That fallback is right (a QR
  tag printed with an old slug must still work) and is exactly why this default
  cannot be a retired slug: it would test the fallback forever and never the
  normal path. See the comment at `scripts/smoke-viewer-payload.mjs:57`.

  **It resolves the model URL by the same rule `apps/viewer/src/components/Stage.tsx:100` uses** —
  `separateMode ? selected.glbUrl : product.glbUrl`, with no fallback between the
  two fields. Writing it as `a || b` would pass on a product whose *unused* field
  happens to be populated, i.e. green CI while every visitor sees the no-model
  state. That case is one of five in the negative control the check was built
  against. It does **not** judge whether the artwork on the model is intact —
  that is not decidable over HTTP, and is gated at pipeline time instead.

### The weekly gate-health issue (since 2026-11-27)

Every Monday `gate-health.yml` opens one issue titled "CI gate health" and closes last week's.
It reports and changes nothing. `scripts/gate-health.mjs` writes it from three sources:
GitHub's own records of the week's `ci.yml` runs, the short lists the `e2e` job keeps for 30
days (`scripts/e2e-outcomes.mjs`: the browser tests that failed or passed only on their
retry), and the public HTTPS DNS record of the four hostnames.

It shows the median time of a green pull request's checks and of a merge until it is live,
beside the medians measured before 27 Nov 2026 (21.3 and 33.9 min). Three findings appear under
"Look at this":

- **Encrypted Client Hello is offered again.** Switch it off: see "The garment page loads but
  its model and picture do not" below.
- **Merges passed their tests and nothing deployed all week.** A week of documents looks the
  same, so check what merged. On 27 Nov 2026 it was a fault in the deploy job's condition.
- **A browser test failed or needed a retry in two or more runs.** Fix the test's wait or the
  fault behind it; a retry that keeps passing is hiding one of the two.

To see it without waiting for Monday: Actions → Gate health → Run workflow.

### The screenshot safety net — updating its pictures

`apps/cms/e2e/visual.spec.ts` compares five website pages at 390, 768 and 1440 wide
against reference pictures in `apps/cms/e2e/visual.spec.ts-snapshots/`. It runs only in
CI's Linux image (it skips on a Mac, whose fonts render differently). When a page changes
ON PURPOSE, the pictures must be remade in that same image. Added 2026-10-01; the first
run caught a live bug (the footer wordmark shrinking under reduced motion).

**The quick way (since 2026-11-07): take the pictures from the failed run.** When the test
fails in CI, Playwright has already taken each changed page in that exact image, and the
Chromium shards keep them for 14 days as `visual-actual-*` artifacts. From the repository root:
`node scripts/refresh-visual-snapshots.mjs <run-id>` copies them over the references and lists
each file it replaced. **Open every one before committing** (rule below), then push; the next
run must pass. Use the steps below only when the run kept no pictures (older than 14 days) or
you need a picture of a page no test has failed on yet.

1. **Seed a fresh database the way CI does.** In the CMS app's folder, move your local
   settings files (`.env` and `.dev.vars`) and the local database (the `state` folder inside
   `.wrangler`) aside first, and put them back afterwards. None of the three is in git, which
   is why they are named here and not cited as paths. Then, with any
   throwaway `PAYLOAD_SECRET`: `pnpm seed:assets`, `pnpm --filter @run-apparel/cms migrate`,
   `pnpm seed:cms`.
2. **Build and serve the site on its own port:** in `apps/cms`, `CI=1 node e2e/prepare.mjs`,
   then `CMS_E2E_PORT=4174 node e2e/serve.mjs`.
3. **Run the spec inside CI's image** (the digest `ci.yml` pins), with the repository
   mounted read-only and only the pictures' folder writable. Inside the container, a
   one-line node relay forwards `localhost:4174` to `host.docker.internal:4174`, then run
   `node /repo/apps/cms/node_modules/@playwright/test/cli.js test e2e/visual.spec.ts
   --project=chromium --update-snapshots --output /tmp/pw` from `/repo/apps/cms`.
   On an Apple Silicon Mac pass `--platform linux/amd64` to `docker run`: the arm64
   variant of the same image rendered every page differently, while amd64 under
   emulation matched CI (identical on the privacy pages, within 3 px elsewhere;
   measured 2026-12-10).
4. **Run it again without `--update-snapshots`, twice.** Both must pass, or something on
   the page is still moving. Mask it, never raise `maxDiffPixelRatio`.

Look at every new picture before committing it: a picture of a broken page passes forever.

## The canonical raw garment

**A raw CLO export is not a durable artifact in this system, and nothing in the
cloud is keeping one for you.**

Two facts, both measured rather than assumed:

- The R2 ingest bucket carries an `expire-raw-uploads` lifecycle rule — **14
  days, all prefixes** — verified live on 2026-08-06.
- `scripts/backup-r2.mjs` mirrors the **media** bucket and, since 2026-08-28, the
  two apex PDFs in `run-assets`. It enumerates media keys from the CMS `media`
  table, and raw uploads never enter that table, so the ingest bucket is in **no
  backup at all** — that conclusion is unchanged; only the "media only" premise
  was stale.

So the N001 export uploaded on/before 2026-08-05 expired around **2026-08-19**,
and the only copy that survives is a local one.

### What replaced the monthly workflow, and why

`.github/workflows/artwork-real.yml` ran `eval:artwork:real` monthly against the
R2 copy. It was **deleted on 2026-08-07**. It could not have worked: its first
scheduled run was 2026-09-01, by which point the object it pulls was already
deleted — and once the canonical copy became a local one, no GitHub runner can
reach it at all.

It was deleted rather than disabled on purpose. A scheduled job that fails every
month is worse than no job: it trains you to ignore a red X, and this repo has
already paid for that once — the uptime monitor was dead for ~23 hours while its
failures looked like ordinary alerts.

### Running it

```bash
pnpm eval:artwork:real                        # assert against the shipped ceiling
pnpm eval:artwork:real -- --calibrate         # print the damage curve instead
pnpm eval:artwork:real -- --keep output/aw    # keep the renders and contact sheets
pnpm eval:artwork:real -- --all-variants      # every colourway, not just the default
```

⚠️ **Run it on a quiet machine, and never record a number taken while a build or
test suite was running alongside it.**

Measured 2026-08-07 on identical input (checksum verified) with the same Chromium:
**two runs on a busy machine** reported `0.490 / 2.510 / 5.290 / 5.330`, and **three
on an idle one** reported `0.980 / 2.990 / — / 5.810` — identical to three decimal
places across all three, and reproducing the 2026-08-06 calibration exactly. A
*uniform* ~0.48pp offset, not scatter. `--keep` was ruled out as the variable by
running with and without it on an idle machine: byte-for-byte the same numbers.

So this does **not** weaken the determinism claim the eval rests on. It sharpens
it: the numbers are reproducible to three decimals *on an idle machine*, and the
first hypothesis — a Chromium version difference — was wrong. The tell was that the
offset was constant rather than scattered.

All cases are diffed against the same baseline render, so a constant shift across
all of them points at the baseline itself, not at decimation (meshoptimizer is
deterministic). The plausible mechanism is in `render.ts`: after moving the camera
it waits on `jumpCameraToGoal()` plus **two chained animation frames**, which is a
best-effort settle rather than a convergence check — under load a frame can be
captured slightly less converged.

**The verdict is robust to this** — the separation between presets is preserved,
and the quiet-machine numbers reproduce the calibration to three decimal places. So
do not read a small absolute change between runs as a regression. Do re-run on an
idle machine before believing any number you intend to write down.

**When to run it: before shipping any change to a decimation preset, to
`simplify-textured.ts`, or to the texture pipeline.** Not on a calendar — it is
tied to the event that already puts a human in front of it. The per-PR gate in
`ci.yml` (`pnpm eval:artwork`) still runs on every deploy; that one uses a
synthetic fixture and needs no raw export.

### The two guards, and what they are for

Both exist because a wrong input here does not crash — it produces a **plausible
number for the wrong thing**, which is the failure mode this whole area of the
codebase is organised around.

1. **Checksum.** `raw/CANONICAL.json` records the export's size and SHA-256. The
   eval verifies it and refuses to run on a mismatch. A re-export from CLO lands
   at the same path with the same filename and different geometry; without this,
   every threshold in the eval would silently be applied to a garment nobody
   calibrated it on. To check every export on the disk at once (not only the one
   the eval reads), run `node scripts/check-canonical-raw.mjs` by hand before
   trusting a calibration number and after copying exports onto a new machine: it
   exits 1 if a file is present but changed. No workflow runs it, because no
   runner can see this Mac's disk.
2. **Camera framing.** The eval refuses to run if its camera is not pointed at
   the print. `render.ts`'s own `crop-chest` view was framed for a t-shirt; on
   this skinsuit it frames the torso and hips with the wordmark clipped off the
   top edge, and `crop-back` shows a zipper. A mis-aimed camera reports a healthy
   number for *fabric*.

⚠️ **Do not fix a checksum mismatch by editing the checksum, and do not fix a
ceiling breach by raising the ceiling.** Both discard the only evidence that the
numbers mean anything. The evidence is a rendered crop a human looked at — open
the contact sheet.

### Replacing or adding a garment

> ⚠️ **This procedure dead-ended at its own step 3 until 2026-08-08.** It told you
> to calibrate the new export, but `views` fall back to N001's, the aim guard
> correctly refuses a camera pointed at a different body's chest, and nothing told
> you where the new garment's prints actually were. N001's camera was derived by
> hand from primitive world-space bounds; that derivation was never a tool. Step 3
> below is that tool. The old step 3 also did not run as written — see step 0.

0. **The `--` is required and paths are repo-relative.** `pnpm` forwards the
   separator itself into the script's arguments, and delegates to the package
   directory, so a bare relative path used to resolve under
   `tools/asset-pipeline/`. Relative paths are now resolved against the repo root
   as a fallback, so the commands below work as written.
1. Put the export at `raw/<name>.glb`.
2. `shasum -a 256 raw/<name>.glb` — you will paste this into the manifest.
3. **Find the prints and pick a camera:**

   ```bash
   pnpm eval:artwork:real -- raw/<name>.glb --find-views --keep output/views
   ```

   It builds the baseline, lists every artwork primitive with its world-space
   centre and size, then renders **one frame per distinct artwork material** — the
   largest piece of each, up to four materials — at four zoom levels **scaled to
   that print's own size**, and prints a paste-ready `views` block. (Until
   2026-09-02 it rendered the four largest PRIMITIVES, which on the tennis suit were
   all printed stitching, so neither real print was ever framed — audit C-05.)
   **Open the contact sheet it names** and pick the frame that holds each print
   with a little margin — too tight and decimation at the edges reads as damage,
   too wide and the number starts describing fabric.

   ⚠️ It prints an ABSOLUTE path, and this line used to say
   `output/views/candidate-views.png`, which does not exist at the repo root:
   `--keep` resolves against the CWD and `pnpm` runs the script from
   `tools/asset-pipeline/`. Corrected 2026-08-09, after following this very step
   and getting "No such file". Same package-vs-repo-root confusion as the `--`
   separator in step 0.

   ⚠️ **The proposed zoom is a starting point, not an answer.** It frames the
   PRIMITIVE's bounds. On N001's neck logo that clipped the "RUN" wordmark off
   the bottom edge, because the print is two elements and the primitive only
   covers one — so the shipped view is one rung wider than the tool proposed.
   You cannot see that in the numbers, only in the picture.

   Keep only the prints worth guarding. Detection is deliberately the same
   `isArtworkTexture` the gates use, so it also surfaces things that are not
   really print — on N001 it reports both zip tapes.
4. `pnpm eval:artwork:real -- raw/<name>.glb --calibrate --keep output/cal`

   The camera-fingerprint guard is exempt under `--calibrate`; it prints a loud
   notice instead of refusing. Until 2026-08-09 it was not, so adding a view to a
   garment the manifest already knew made this step throw — the guard blocked the
   exact command its own error message told you to run, and the only way past it
   was to hand-edit the fingerprint to a value nobody had measured yet.
5. **Open the contact sheets in `output/cal/`.** Confirm the known-bad case is
   visibly damaged and the shipped preset is not. This step is the authority; the
   numbers only record what you saw.
6. Add an entry to `raw/CANONICAL.json` with the checksum, byte count, the views
   you chose, the `cameraFingerprint` from the calibrate run, and the ceiling —
   above `balanced`, below both `known-bad` and `control`.

**N001 now guards three prints, not one** (chest wordmark, hem label, neck logo)
— see `raw/CANONICAL.json`. Its ceiling rose from 4.2% to 6.5% when they were
added, and that is not a ceiling being loosened to make something pass: the hem
label sits on a curved hem, decimates harder than the flat chest print, and is
now the worst case in every row. The shipped preset still measures 3.97% against
it and is indistinguishable from the baseline by eye.

**Zoom below 12° did nothing before 2026-08-08.** `<model-viewer>`'s
`min-field-of-view` defaults to 12deg and the render harness never overrode it, so
tighter crops were silently clamped — measured as byte-identical PNGs at 1.4° /
2° / 3.1° / 4.5°. It is why N001's 0.039 m hem label and 0.030 m neck logo are
recorded as "NOT COVERED": they could not be framed at all. `render.ts` now sets
`min-field-of-view="1deg"`. N001's own 14° view is unaffected and was verified
byte-identical across the change.

### Keeping the copy safe

**The raw exports and FIXED GLBs live on the owner's Mac only, with no off-site copy** —
owner decision 2026-09-24 (`docs/BACKUP-RESTORE.md` → "The master files"). An automated
backup into the nightly-mirrored media bucket was offered on 2026-08-08 and **declined**.
An R2 archive bucket held copies from 2026-09-02 until it was retired on 2026-09-24. Do
not re-propose one; this is a settled decision, not an oversight.

What that decision does **not** cover, and what this repo still owes:
`raw/CANONICAL.json` is the only thing that makes an externally-held copy
*checkable*. A file handed back months later is an assertion until its SHA-256
matches; a re-export from CLO lands at the same path with the same filename,
different geometry, and would produce a perfectly plausible damage number for a
garment nobody calibrated. Keep the manifest current — it is the half of this
that external storage cannot replace.

After 2026-08-19 the R2 original is gone, so if the Mac's copy is ever lost the
only route back is a fresh CLO export, which is byte-different and needs
re-calibrating from scratch (see "Replacing or adding a garment" above — that is
now a followable procedure rather than a research task).

**Dependency updates**: since 2026-10-03 (owner decision) Dependabot opens update PRs
every Monday, each version at least 7 days old: one grouped PR with every minor and patch
npm update that can move on its own; one grouped `needs-hand-sync` PR for the packages
tied to something CI cannot change itself (tools/asset-pipeline's second lockfile, the
Playwright container tag, the RUNBOOK's pinned wrangler commands), which fails until a
session finishes it; one PR per other major update; one for the shrink container's own
packages; one for its base-image digest (check a garment print before merging it); and
one for a GitHub Action.
The lists and the reasons are in `.github/dependabot.yml`. Security PRs still open on their
own, and `audit-ci` blocks high/critical vulnerabilities on every change. The vendored
agent skills have their own robot, run by hand since 2026-12-30:
`.github/workflows/refresh-skills.yml`.

## The CSP error on every live page load — RESOLVED 2026-08-06

**Found 2026-08-05** in a real browser on `viewer.wear-run.help`: an inline script
the delivered HTML never contained was violating `script-src`. Fixed 2026-08-06.
The page now serves exactly one inline script (our theme bootstrap, allowed by
hash) and logs no CSP error.

> ⚠️ **This section stated the wrong cause and the wrong fix until 2026-08-08.**
> It blamed Cloudflare **Web Analytics** "Automatic Setup" and told you to disable
> it in the dashboard. Both were wrong, and the correction — made on 2026-08-06 in
> `CLAUDE.md` and [SESSION-2026-08-05.md](https://github.com/hateem2121/RUN-APPAREL-W.D/blob/bd384f3c0dc3df196047b1dd5e6d6b399bd3d4a1/docs/archive/sessions/SESSION-2026-08-05.md) — never reached this file. Anyone
> opening the runbook during an incident was sent to a toggle that does nothing.
> Recorded rather than quietly deleted, because the wrong diagnosis is the
> instructive part: it was **inferred from the beacon's presence** instead of read
> off the injected script.

**The real cause: Cloudflare's JavaScript Detections**, bundled with **Bot Fight
Mode**. The script names itself — `window.__CF$cv$params`, loading
`/cdn-cgi/challenge-platform/scripts/jsd/main.js`.

Web Analytics was never involved. Measured: the delivered HTML had **zero**
matches for `cloudflareinsights`, and a live page load made **zero** requests to
it.

**No hash can ever cover it.** The script embeds a per-request ray id and
timestamp, so its sha256 differs on every single load — three values measured
inside one minute. Anyone pinning a hash is chasing a number that changed before
they pasted it.

### The fix, which is not in the dashboard

Turning Bot Fight Mode off is **not sufficient**. `enable_js` is a separate zone
flag that does not clear with it, and the Free plan renders it as read-only status
text ("JS Detections: On") with no control. Verified via the API: `fight_mode:
false` and `enable_js: true` at the same time.

From an authenticated dashboard session:

```js
// GET first; PUT REPLACES the config, so echo every field back.
// PATCH returns 405 — this endpoint is PUT-only.
const cur = (await (await fetch(`/api/v4/zones/${ZONE}/bot_management`,
  {credentials:'include'})).json()).result
const body = {...cur, enable_js: false}; delete body.using_latest_model
await fetch(`/api/v4/zones/${ZONE}/bot_management`,
  {method:'PUT', credentials:'include',
   headers:{'Content-Type':'application/json'}, body: JSON.stringify(body)})
```

Zone `wear-run.help` = `805d8ae5fa0dea40c960a2561f66d141`. Injection stopped
immediately.

**Knock-on effect worth knowing:** this turned Bot Fight Mode **off**, which was
the stated blocker for the API domain cutover. See the "RE-TEST THIS" note under
"API + media domain cutover" below — that conclusion was drawn under conditions
that have since changed.

Two rejected alternatives, for the record:

- **`Cache-Control: no-transform` on the HTML** — documented to stop the
  injection, but it cannot be delivered to the SPA routes from `_headers` on this
  deployment. Tried and measured; see `apps/viewer/scripts/csp.mjs`.
- **CSP nonces** — Cloudflare adds matching nonces to what it injects by parsing
  your CSP response header, but a nonce must be per-request, so it would need the
  viewer Worker to rewrite the header per response. Nonces set via `<meta>` are
  explicitly unsupported.

**Never widen to `'unsafe-inline'`.** That would re-permit every inline script on
the page and discard the protection the hash list exists to give.

## Poster filenames keep the `n001-` prefix, deliberately

Every poster for the product now slugged `rxps` is still named `n001-*.webp`
(`n001-wine-poster.webp`, `n001-black-poster-1.webp`, …). All URLs resolve, and no
customer ever sees a filename.

**This is a decision, not an oversight — do not "discover" it again.** Recorded
2026-08-18 (audit finding N3). Renaming means re-uploading to R2 and re-pointing
the live product record, with a window in which a link can break, on the only live
product, for zero customer benefit. The names will correct themselves the next time
the pipeline regenerates posters for this product; there is no reason to force it
sooner.

The same rename left two things that were NOT harmless and were fixed: the six text
alternatives naming the wrong garment (audit M2), and `og:image:alt` in
`apps/viewer/index.html`. A filename is invisible; a description read aloud to a
screen-reader user is not. That is the line between this decision and those fixes.

## Rotating PAYLOAD_SECRET

⚠️ **Corrected 2026-09-10. This section said rotating only "logs everyone out". It also
switches off EVERY CMS API key, the garment robot's included.** Payload stores each API
key encrypted with this secret and looks it up by a fingerprint made with it (see
`apps/cms/CLAUDE.md`, "A Payload API key cannot be read back"). Passwords are unaffected.

Followed as written on 2026-09-10, it left raw upload 14 stuck on **Queued**:
- The robot's first call marks the row `processing` (`apps/shrink/src/index.ts`).
- The CMS answered 403 three times, and the job dead-lettered.
- The admin cannot move a Queued row. The Status field is read-only, and *Retry* is refused unless the row is Failed or Ready (`apps/cms/src/collections/rawUploadRetry.ts`).

The new secret took effect at once, with no redeploy. The robot's old key got its first 403 two minutes after the rotation.

Do all of it in one sitting, in this order, with `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` set in the shell:

1. **One value, three places.** Every deploy writes GitHub's `PAYLOAD_SECRET` into the
   Worker (`.github/workflows/ci.yml`, "Apply worker secret"), so changing only the
   Worker is undone by the next deploy. The Keychain copy is written FIRST, so a failure
   in a later step cannot lose the value:

   ```bash
   s="$(openssl rand -hex 32)" && security add-generic-password -U -a payload -s run-apparel-payload-secret -w "$s" && printf '%s' "$s" | npx --yes pnpm@12.15.0 --filter @run-apparel/cms exec wrangler secret put PAYLOAD_SECRET && printf '%s' "$s" | gh secret set PAYLOAD_SECRET --env production && unset s
   ```

   Read the value back later with
   `security find-generic-password -a payload -s run-apparel-payload-secret -w`.
2. Log in to `/admin` again, because every session ended.
3. **Re-issue the robot's key:** *Users* → `robot@wear-run.help` → **Generate new API
   key** → **Save**. The "New API Key Generated." message is NOT a save. On 2026-09-10
   the key was generated but not saved, and `users.updated_at` stayed at the day the
   robot was created. Check that *Last Modified* changed.
4. Give the SAVED key to the robot, pasting it at the prompt:
   `npx --yes pnpm@12.15.0 --filter @run-apparel/shrink exec wrangler secret put CMS_ROBOT_API_KEY`
5. **Only then**, tick *Retry* on a finished raw upload whose product is already
   published (the robot will not attach to it), and wait for **Ready to review**.
   Ticking it before step 4 strands the row on Queued.

Any other API key is dead too, for example one on `admin@wear-run.help`. Issue a new
one only if something actually uses it.

**A row already stuck on Queued** has no admin exit. Set it back to Failed in D1, which
enqueues nothing, then retry it from the admin:

```bash
npx --yes pnpm@12.15.0 --filter @run-apparel/cms exec wrangler d1 execute run-apparel-viewer-db --remote --command "UPDATE raw_uploads SET status = 'failed' WHERE id = <id> AND status = 'queued'"
```

## security.txt — renewing it once a year

Decided 2026-09-18, live from the merge that deploys it: every host answers
`/.well-known/security.txt` (RFC 9116) with one shared text,
`packages/shared/src/securityTxt.ts` — the documents Worker, the site (`wear-run.com` and its `www.`, `cms.wear-run.help`, and the forwarding hosts
`wear-run.help`, `www.wear-run.help` and `viewer.wear-run.help`) and the viewer all import it. Security reports go to
`security@wear-run.com` (an alias of team@, since 2026-10-11), which SECURITY.md names too.

Its `Expires` must stay less than a year ahead. `scripts/public-security-probe.mjs` reads
every host's live copy every 6 hours (uptime.yml) and **fails 30 days before the date**, opening an
uptime alert. To renew:

1. Confirm `security@wear-run.com` still reaches someone.
2. In `packages/shared/src/securityTxt.ts`, set `SECURITY_TXT_REVIEWED` to today and
   `SECURITY_TXT_EXPIRES` to at most a year later. The unit test refuses anything further.
   The current date matches wear-run.com's own security.txt, run by the email-signature
   project, so both renew together.
3. Merge and let CI deploy; its post-deploy step runs the probe strictly.

**It is unsigned, on purpose** (decided 2026-09-18). RFC 9116 recommends an OpenPGP signature,
and internet.nl lists signing and an `Encryption:` field as optional notes that carry no score.
HTTPS already proves the file comes from these hosts. A signature would add a private key to
keep safe and a yearly re-signing step, for no score and little benefit on a single-maintainer
site.

## The script guard (`apps/cms/worker.mjs`) — if the public pages misbehave

The site's Worker entry gives every public page's scripts a per-request nonce (SE-04, decided
2026-09-18, live from the merge that deploys it). **It fails open until a page starts to
stream.** If it errors first, or a page arrives with a policy or compression it does not know,
the page keeps working under the old policy. `scripts/public-security-probe.mjs` then fails with
"script-src still allows 'unsafe-inline'", and the Workers logs carry a `[csp-nonce]` line. An
error after a page has started to stream cannot fall back: that page arrives cut off, and the
probe fails with "the page is cut off or garbled".

- **A new script is blocked on the site** (the browser console says "Refused to execute…
  nonce"): an edge feature started injecting one (`docs/CLOUDFLARE-SETUP.md` 11.7). Turn that
  feature off for `wear-run.com` (the public pages moved there on 2026-09-28).
- **Roll back:** set `"main"` in `apps/cms/wrangler.jsonc` back to `".open-next/worker.js"` and
  deploy through a PR. Pages then use the fallback policy immediately.
- **Prove it:** `node apps/cms/e2e/csp-nonce-edge.mjs --origin=https://wear-run.com` checks
  3 browser engines × 40 pages (counted 2026-10-24).

## Error 1101 only under load — the CMS Worker's size (since 2026-10-07)

**What it looks like.** Pages answer one at a time, but the security probe (which sends all its
requests at once) reports HTTP 500, and the body is Cloudflare's "Error 1101 Worker threw
exception" page. Every Worker's analytics and `wrangler tail` show only successes, because the
failing requests never reach the Worker's code: a fresh copy of it failed to load.

**Check it in a minute.** Send the same page 2, 8, 16 and 30 times at once; on 2026-10-07 up to 8
were all 200 and 30 gave 20 errors. Then read the deploy log's `Total Upload` line for the CMS
Worker against Cloudflare's 64 MiB (65,536 KiB) limit: it was 64,905 KiB that day.

**The fix that day** was `experimental.inlineCss: false` in `apps/cms/next.config.mjs`
(DECISIONS-BETA-WEBSITE, D35): it had copied the stylesheet into every page's manifest.
`scripts/check-cms-worker-size.mjs` now fails `verify` over 80% of the limit, and its message says
where to look. To see what grew: `opennextjs-cloudflare build`, then in `apps/cms`
`wrangler deploy --dry-run --outdir <dir> --metafile <file>`, and list
`.next/server/app/**/page_client-reference-manifest.js` by size.

## The garment page loads but its model and picture do not, in Chrome only (ECH, since 2026-11-27)

**What it looks like.** In Google Chrome a garment page shows "The picture could not load" and
"The 3D view could not connect". The page itself and its scripts arrive. Safari, `curl`,
`node .claude/skills/check-live/check-live.mjs` and every Playwright test pass at the same moment
from the same computer, and Sentry is quiet. Chrome's console shows each request to
`media.wear-run.com` ending in `ERR_CONNECTION_RESET`.

**The cause, measured 2026-11-27.** Cloudflare switches Encrypted Client Hello (ECH) on by
default for a Free zone. It hides the site's name inside the first message of a secure
connection, and Chrome uses it whenever the zone's HTTPS DNS record offers it. Some networks reset
a connection that carries it. On the network where this was found, Chrome's own log showed the
reset arriving 23–37 ms after the hello while the server was 104–138 ms away, so a device on the
route sent it, not Cloudflare. It hit all four hostnames and an unrelated Cloudflare site alike
(56 of 56 connections), and never a connection with a plain hello. The model breaks first because
`media.wear-run.com` offers HTTP/2 only; the page's own host also offers HTTP/3, which mostly got
through.

**The fix: ECH is OFF on both zones, on purpose** (`wear-run.com` and `wear-run.help`; owner's
decision, 2026-11-27). Installed Chrome went from 0 of 12 media requests to 12 of 12 once the old
DNS copies had expired (five minutes at most). The price is that a network can read the name
`wear-run.com` in the connection, as it can for most websites. This setting lives only in
Cloudflare: no file here holds it and no test reads it.

**Check it.** The setting is `GET /zones/<zone id>/settings/ech` on Cloudflare's API and should
answer `"value": "off"`. Cloudflare's page on it
(<https://developers.cloudflare.com/ssl/edge-certificates/ech/>, read 2026-11-27) says only paid
plans can change it; the API accepted the change on Free that day. From outside, the zone's HTTPS
record should carry no `ech` entry:

```bash
dig +short wear-run.com TYPE65
```

A record with ECH contains the bytes `636C6F7564666C6172652D6563682E636F6D`, which spell
`cloudflare-ech.com`.

**If it comes back.** Record what Chrome does before blaming the site: start it with
`--log-net-log=<file> --net-log-capture-mode=Everything`, load the page, and in the file compare,
for one connection, the time from hello to error with that connection's own connect time. An
error that arrives sooner than one round trip did not come from the server.
⚠️ Three checks gave a false answer that day: Playwright's own Chromium never sends ECH, so it
passes whatever the network does; Chrome's `--disable-features=EncryptedClientHello` changed
nothing on Chrome 158 (the log still showed an encrypted hello); and
`openssl s_client -ech_config_list` reported a failed ECH even against Cloudflare's own test host.

## Private document links (catalogue and profile)

Decided 2026-09-11 and live from the merge that deploys it: the catalogue and the
company profile have no guessable address. Each opens only from a private link:

| Document | Link | Worker secret |
|---|---|---|
| Product catalogue | `https://catalogue.wear-run.com/<code>` | `CATALOGUE_CODE` |
| Company profile | `https://profile.wear-run.com/<code>` | `PROFILE_CODE` |

**One address each (since 2026-12-01).** From 2026-09-17 the same words also opened the
document on `catalogue.wear-run.help` and `profile.wear-run.help`. The owner retired that pair
on 2026-12-01, after a 30-day count by host showed real browsers opening a `.help` link on
about three days: an old `.help` link now stops opening (it no longer resolves). If a buyer
says an old link fails, send the `wear-run.com` one; the words after the address are the
same. Why, and how to undo it: `docs/CLOUDFLARE-SETUP.md` section 11.4.

The words after each address are chosen by the owner. They keep out accidental visitors and
search engines, and are **not** a password against someone determined to guess (owner
decision, 2026-09-11). The link opens a page of pictures, one per PDF page, with a
Download PDF button that serves the original file. `wear-run.help/catalogue` and `/profile`
answer 410 "no longer active". Code: `infra/apex-404/`.

⚠️ **A code is a password in a URL.** Never put one in this repository, a commit message,
an issue, a CI log, a CMS field (the CMS refuses it, because the public API would publish
it) or anywhere public. The full links live in the owner's Passwords and in the Worker's
two secrets, nowhere else. Until 30 Nov 2026 they also sat in two UptimeRobot monitors and,
with every visit, in Workers Logs (audit INF-02); both were closed by owner decision that day:

- **Monitors watch `/_health`, never a link.** Each document host answers
  `https://<host>/_health` with 200 `ok` when its code is set and servable, its PDF and
  manifest are in R2, and the visit table reads; otherwise 503 `not ok`
  (`infra/apex-404/health.js`). It holds no code. The deploy's probe asks it on both document hosts.
- **No visit leaves its address in the logs.** The Worker's automatic request log is off
  (`invocation_logs: false` in `infra/apex-404/wrangler.jsonc`), and the link paths write no
  log line, because Workers Logs attaches the visited URL to every line. Visit counting is
  unchanged: it is in the database. Problems are logged on `/_health` instead.
- **Guessing is slowed.** About 15 wrong codes a minute per visitor address, then 429 for that
  address until the minute is up, right codes included. Reading costs nothing: a right code only
  checks the count. The count is exact, one Durable Object per visitor (an IPv6 visitor counts by
  its /64), named by a keyed hash that changes daily and never the address, and it forgets the
  visitor two minutes later (`infra/apex-404/guessCounter.js`). The `GUESS_LIMIT` rate-limit
  binding was measured too loose on 30 Nov 2026 (~80 wrong codes through, then about 1 in 3), so
  it is only the fallback and the limit on `/_health`.
- **A weekly check, SC-7** (`.github/workflows/private-links.yml`,
  `scripts/check-private-links.mjs`), fails if a monitor watches anything but a code-free
  path on these hosts, if the request log is back on, or if a log event since the latest
  deploy carries a link URL. It prints monitor IDs and counts only. It reads UptimeRobot with
  the read-only key `UPTIMEROBOT_READ_KEY` in the `production` environment, which the owner
  created; a red run opens the heartbeat issue.

### Changing a link's words (a leaked or retired link)

1. The owner chooses the new words: lowercase letters and digits in hyphen-joined words
   (a new year is the simplest change). **Two rules the Worker enforces itself, fail
   closed:** the words must not start with `catalogue` or `profile` (the retired zone
   routes match any suffix, so a code shaped like one could be served from their cache
   entry — see `infra/apex-404/documents.js`), and the catalogue's and profile's words
   must differ from each other. Never write them into this repository, an issue or
   a CI log.
2. Set the secret to the chosen words — the words alone, not the whole link — through the
   Cloudflare API (`PUT /accounts/{account_id}/workers/scripts/run-apparel-apex-404/secrets`
   with `{"name": "CATALOGUE_CODE", "text": "<code>", "type": "secret_text"}`), or with
   `npx wrangler@4.176.2 secret put CATALOGUE_CODE --name run-apparel-apex-404`. Either
   creates and deploys a new Worker version.
3. Check with a plain GET, never HEAD, **on both addresses** (`.help` and `.com`): the old
   link must answer **404** and the new one **200**. If the old one still opens, run `pnpm deploy:apex` from a clean, up-to-date
   `origin/main` checkout — it deploys whatever is on disk, so a stale or dirty tree
   ships the wrong code. Running it clears the old link regardless of what was cached:
   every deployment starts from a cold cache, and Workers Caching cannot be purged from
   outside a Worker.
4. Give the owner the new link. The uptime monitors watch `/_health`, so they need no change.

### Replacing the catalogue or profile PDF

1. Render the pictures from the new file, **outside this repository**:
   `node scripts/document-pages.mjs --doc catalogue --pdf <new.pdf> --md5 <its MD5> --out <dir>`.
   Open `<dir>/contact-sheet.jpg`; if a spread's artwork crosses its red centre line,
   re-run with `--whole <page numbers>`.
2. Upload every `<dir>/<version>/*.webp` to `run-assets/documents/<doc>/<version>/` with
   `npx wrangler@4.176.2 r2 object put run-assets/<key> --file <file> --content-type image/webp --remote`,
   then list that prefix and check the count is three per part in the manifest.
3. Upload the new PDF over the SAME key — `RUN PRODUCT CATALOUGE.pdf` or
   `Company Profile.pdf`, spelled exactly — and confirm its etag equals the `--md5` you
   rendered with. Upload `<dir>/manifest.json` to `run-assets/documents/<doc>/manifest.json`
   LAST.
4. Anyone who opens or reloads the page sees the new pictures from the moment the manifest
   is uploaded: the page is never cached (`no-store`, owner decision D32, 2026-09-15, live
   from the merge that deploys it), so the Worker builds every open from the current
   manifest. The download follows within an hour, or at once after running
   `pnpm deploy:apex` from a clean, up-to-date `origin/main` checkout.
   Old picture versions stay in R2 until the owner decides to delete them. **A page already
   open in a visitor's browser shows broken pictures until they reload it**: `pictureKey`
   (`infra/apex-404/manifest.js`) serves a picture only when its version segment matches
   the CURRENT manifest, so the moment the new manifest is uploaded, the old version's
   picture URLs already sitting in that open page's HTML stop resolving — even though the
   old files are still physically in R2, untouched.

### If a link stops working

- **The real link shows "not active" (404):** the secret is missing or different, or —
  the word rule, decided 2026-09-15 — it starts with the retired word `catalogue` or
  `profile`, or equals the other document's own secret. Open `https://<host>/_health`: a 503
  means one of these, and the Worker's `[apex] <document> health: …` log line on that address
  says which (the link itself logs nothing, since 30 Nov 2026).
  `npx wrangler@4.176.2 secret list --name run-apparel-apex-404` shows names only.
- **"Temporarily unavailable" (503):** the manifest is missing or invalid, or a file it
  lists is missing. Open `/_health` on that host; its log line carries the reason
  (`[apex] <document> health: manifest rejected: …`). Since 30 Nov 2026 no log line carries a
  link's address; logs older than that may, so never paste one anywhere public.
- **"Too many tries" (429):** this visitor address made about 15 wrong tries in a minute;
  it clears within a minute.
- **The old `/catalogue` serves a PDF again:** the Worker was rolled back. See "Undoing a
  bad deploy".

### Document visits

Since 2026-09-15 the documents Worker records every visit to a private link in the
website's own database, in `ctx.waitUntil` after the response is already sent — a
slow or failed write never slows down or breaks a real visitor's page.

**Where to look:**
- **Admin → Document visits** (`/admin/collections/document-visits`): one row per
  day, document and visitor code, newest first. Every field is read-only.
- The summary box above that list shows the last 7 and 30 days for each document —
  people, opens, downloads, how many read past halfway or to the end, the top
  countries, and the device split.

**What a row's `kind` means**, decided in this order: `private` — the visitor's
browser sent a Global Privacy Control signal, so only the open itself is counted and
every detail column is blank; `link-preview` — a messaging or social app fetching the
page to build a preview card (WhatsApp, Facebook, Slack and similar); `robot` — any
other automated client; `old-link` — a `person` request to the retired
`wear-run.help/catalogue` or `/profile` address; `person` — everything else, which is
what "people" and "opens" on the summary box count.

**Known limits**, worth having in mind before treating a number as exact:
- A few rows will have no city — Cloudflare does not always resolve one.
- **WhatsApp usually opens a link in the phone's own browser**, so most WhatsApp
  visits show as Safari or Chrome, not as a named app. Instagram, Facebook and
  LinkedIn's own in-app browsers DO announce themselves and are named.
- Outlook "Safe Links" and similar email scanners can open a link the way a person
  does, and cannot always be told apart from one.
- **iPads usually count as computers:** Safari on iPadOS 13 and later sends the same
  User-Agent as a Mac.
- "Read up to page" is approximate — a browser loads a page or two ahead before
  anyone actually scrolls that far.
- Counts of people are "about": several people behind the same office or mobile
  network, on the same kind of phone or browser, share one code for the day.

**Three read-only queries, through the Cloudflare connector's D1 query tool**
(database `run-apparel-viewer-db`, id `41e20361-1a5f-4c87-b5ca-781c57c9b3f4` — the same
one `apps/cms/CLAUDE.md` already documents reading production with; its response
carries `rows_written`, so "this was read-only" is provable). All three are ordinary
`SELECT`s a Claude report can run directly:

- **This week, per document:**
  ```sql
  SELECT document, kind, COUNT(DISTINCT visitor) AS people, SUM(opens) AS opens, SUM(downloads) AS downloads
  FROM document_visits
  WHERE day >= date(datetime('now', '+5 hours'), '-6 days', 'weekday 1')
  GROUP BY document, kind
  ORDER BY document, kind;
  ```
- **People by country, last 30 days:**
  ```sql
  SELECT country, COUNT(DISTINCT visitor) AS people
  FROM document_visits
  WHERE kind = 'person' AND country != '' AND day >= date(datetime('now', '+5 hours'), '-29 days')
  GROUP BY country
  ORDER BY people DESC
  LIMIT 10;
  ```
- **The last weekly email:**
  ```sql
  SELECT week, status, sent_at, error FROM document_visit_emails ORDER BY week DESC LIMIT 1;
  ```

**The weekly email.** Every Monday 09:00 Pakistan time, a summary for the previous
Monday-Sunday goes out. `status: failed` with `error: not configured` means the Worker
secrets that hold the sending key and the recipient are not both set — this never
blocks a deploy (CI requires neither), it only means nobody gets that week's email
until the secrets are set and a trigger fires again for that week.

**Rotating the sending key — all owner actions, guided at the time:** the owner
creates a new sending-only key in Resend, replaces the Worker secret with it, then
deletes the old key in Resend. Claude never sees the value either side of the swap.

**Sending a test email, with the owner's okay at that moment:** add a temporary
`* * * * *` trigger through the connector, wait for that week's `document_visit_emails`
row to read `sent`, put back exactly the two triggers `infra/apex-404/wrangler.jsonc`
declares, and confirm with the owner that the email actually arrived.

⚠️ **The same week cannot be sent twice inside 24 hours, by design.** Each send carries
an idempotency key built from that week's Monday, and the email provider keeps a key for
24 hours: a second attempt at the same week within that window returns the first
response instead of sending again. That is what stops a retry — or a forgotten
`* * * * *` trigger — from mailing the same summary repeatedly. After 24 hours the key
expires and a genuine re-send works. If a test email must be repeated sooner, change
nothing and wait it out; do not try to force it.

**Clean-up.** Every day at 05:05 Pakistan time, visit rows and weekly-email rows older
than 12 months are deleted, and yesterday's and older daily secrets are deleted with
them — once a day's secret is gone, that day's visitor codes can never be recomputed
or linked to a later day's.

## Analytics & events

Viewer telemetry (analytics, diagnostics, client errors) lands in the **Events**
collection in `/admin` (System group). No IP or personal data is stored. The
nightly workflow prunes rows older than 90 days (180 until 2026-08-18) on the 1st of each month; to
prune on demand run `nightly-backup.yml` via *workflow_dispatch*.

Aggregate page views (if enabled) are in Cloudflare **Web Analytics**.

### Somebody has to read them — the weekly digest

`.github/workflows/diagnostics-digest.yml` runs Mondays 08:17 UTC, queries the
last 7 days of `diagnostic` and `error` rows, and opens (or comments on) a
`diagnostics`-labelled GitHub issue. One rolling issue, not one per week.

It exists because **nothing read this table for six weeks.** The 2026-08-03 audit
found it holding 8 × `model-load-error`, 13 × `variant-missing` and an uncaught
React error from real visitor sessions — every one a buyer who did not see a
garment, and none of them known to anybody. The viewer is careful to report *why*
it broke; that only pays off if someone looks.

What the events mean:

| Event | What happened | What to do |
|---|---|---|
| `model-load-error` | A buyer opened a product and the 3D file did not load | Check the GLB is reachable and under 40 MB |
| `model-missing` | A **published** product has no 3D file at all | Attach one, or move it to Draft |
| `variant-missing` | A colour button pointed at a colour not inside the file | Re-answer "Which colour in your CLO file is this?" |
| `webgl-context-lost` | The device gave up the GPU context mid-view — usually memory | Expect on older iPhones with heavy models; the lever is triangle count |
| `webgl-context-restored` | The GPU gave a lost context back and the 3D returned without a reload (since 30 Nov 2026) | Nothing — a restore after each loss is the fallback working |
| `context-restore-unwatchable` | A lost context happened and the page could not listen for its return, so the buyer keeps the picture until a reload | A model-viewer upgrade moved its renderer: fix `apps/viewer/src/lib/contextRestore.ts` |
| `environment-fallback` | The 3D lighting file did not arrive as an HDR (`reason`: `not-hdr`, `http-…`, `timeout`, `network`), so the garment was lit by model-viewer's neutral light instead | Nothing for a few: a hotel Wi-Fi page or a blocker. Many at once: check `/env/studio-soft.hdr` on the live site |
| `variants-unverified-while-published` | A re-upload renamed the colours under a live product | Re-map the colours on the Colours tab |
| `render3d-unavailable` | The device or Data Saver refused 3D up front | Nothing — the poster fallback is working as intended |
| `viewer-load-failed` | The product's details never reached the page — a server error or the visitor's connection | Look up that minute in the CMS Worker's logs; a 200 there means the visitor's side failed |
| `render-scale-degraded` | A slow device drew the 3D at lower sharpness (model-viewer's own GPU throttling) | Nothing, unless many **browsers** report it on one product |
| `react-render-error` | A part of the garment page crashed while drawing; the buyer saw "This page ran into a problem" with a Reload Page button | Read the message; the same one from many **browsers** is a bug in the viewer's code, one browser alone is often a translation or browser add-on |
| `hd-image-load-failed` | The full-screen HD picture's code did not download (or the full-screen view crashed — the message says which); the garment page stayed, with a note offering a reload | Nothing for one download failure; many in the hour after a deploy means pages left open across it. A crash message from many **browsers** is a bug |

**Read the `browsers` column before the count.** On 2026-09-10 one scripted audit
of ours wrote 371 of the week's 385 rows, and a count on its own read like an
outage. Since 2026-09-11 the digest counts distinct user-agents per row and leaves
out two things on purpose: user-agents carrying `run-apparel-` (every tool of ours
names itself that, and `apps/cms/src/endpoints/events.ts` also drops them at
intake) and the `ResizeObserver loop…` browser notice, which Sentry already
ignores. `apps/cms/src/diagnosticsDigest.test.ts` runs the digest's own SQL
against SQLite. ⚠️ The Lighthouse robot (`scripts/lighthouse-robot.mjs`) names itself
`run-apparel-lighthouse/1.0` only since 2026-10-15. Before that it sent Lighthouse's
plain labels, a "moto g power (2022)" phone and an "Intel Mac OS X 10_15_7" Mac, and
317 of the 2026-10-12 digest's rows were its visits to rxps/wine, read as "2 browsers".
Rows older than that keep those labels; real browsers send the same two strings, so
they cannot be filtered out afterwards. Rows named `server` or `network` are `viewer-load-failed` stored
under the wrong name, from 2026-09-07 until that fix shipped.

### Page speed from real visits — the same Monday issue

Since 2026-09-17 the digest also reports how fast the 3D viewer is for the people who
really use it, from the numbers each visit's browser measures (Largest Contentful
Paint and Cumulative Layout Shift). The viewer measured them from 2026-09-04, but
nothing kept them until the `events` table gained the `lcp_ms` and `cls` columns.
The issue shows the 75th percentile of each, the level three in four visits reach:

| Line | Good | Worth a look |
|---|---|---|
| **Loading** — seconds until the main content is on screen | 2.5 s or less | above 4 s |
| **Steadiness** — how much the page jumps while it loads | 0.1 or less | above 0.25 |

Read it the way you read the `browsers` column: fewer than 50 visits in a week is a
hint, not a verdict, and the issue says so. Our own tools are left out, as in the
diagnostics table. If the read fails, the issue says "Page speed could not be read
this week" — open that run in the Actions tab. `apps/cms/src/diagnosticsDigest.test.ts`
runs the query's own SQL against SQLite.

## Error tracking

Server-side worker errors are in **Workers Logs** (Observability is enabled in
`wrangler.jsonc`; `wrangler tail` for live). Client-side errors have three layers.

**1. First-party diagnostics → the Events table.** Already running, no
configuration. `lib/telemetry.ts` registers `window.onerror` and
`unhandledrejection` and posts to `POST /api/public/events`; `lib/diagnostic.ts`
adds the named failures in the table above. **This is what works when everything
else is off** — but it carries a *message string only*, capped at 5 per session
and de-duplicated on the first 100 characters. Enough to know something broke,
not enough to find it. Read weekly by `diagnostics-digest.yml`.

**2. React render errors → `ErrorBoundary`.** A component that throws now shows
the branded crash screen ("This page ran into a problem", `CrashedState` in
`apps/viewer/src/components/States.tsx`) instead of a blank page, and reports through the
same `diagnostic()` seam as `react-render-error`. Until 2026-10-14 it showed the 404
screen, "This reference is no longer live", which told a buyer on a translated page
that a live garment was discontinued (8 Oct 2026). ⚠️ The reporting is not
optional decoration: React re-throws an *uncaught* render error to
`window.onerror`, so a boundary that stayed silent would trade a white screen for
a white screen nobody hears about. Pinned by `ErrorBoundary.test.tsx`.

**3. Sentry (optional, free tier) → stack traces.** Off by default; set the
`VITE_SENTRY_DSN` repo variable to enable. When unset the SDK is
dead-code-eliminated (measured: zero files matching `/sentry/` in `dist/`). The
CSP auto-allows the DSN's ingest origin at build time.

### Turning Sentry on

1. Create a free Sentry project (platform: `javascript-react`).
2. **In Sentry project settings, before setting the DSN:** switch
   **"Prevent Storing of IP Addresses"** ON and leave **Session Replay** OFF.
   The IP setting is Sentry's alone: the address arrives with every request, as with
   any connection, and only this switch stops Sentry keeping it. Replay records the DOM.
3. `gh variable set VITE_SENTRY_DSN --body "<dsn>"`
4. For readable stack traces, also set all three of `SENTRY_ORG` /
   `SENTRY_PROJECT` (variables) and `SENTRY_AUTH_TOKEN` (**secret**, scoped to
   `project:releases`). Without all three, no maps are uploaded *and none are
   generated* — see the coupling note in `vite.config.ts`.

**What the code already guarantees:** since 30 Nov 2026 (owner, audit PRIV-02)
`dataCollection: { userInfo: false }`, so a report never asks Sentry to infer the visitor's
IP (`infer_ip: "never"`), and step 2's switch (ON for the organisation and all three
projects, read 30 Nov) stops Sentry storing the address that arrives with the request;
the privacy pages say exactly this. `beforeSend`
strips `user`, cookies, headers, request bodies, and reduces the URL to origin +
pathname so query and fragment can never carry anything; `tracesSampleRate: 0`;
tags limited to release, environment, product slug, colourway slug, WebGL
availability and pointer type. Pinned by `sentry.test.ts`.

**What it cannot leak, structurally:** there is no login and no form. Since the cookie question
(PR #99) the browser keeps one answer, the visitor's cookie choice, and only after Accept the
analytics cookies (`apps/viewer/src/components/ConsentBanner.tsx`).
The enquiry path is a `mailto:`/`wa.me` link built client-side
(`components/Contact.tsx`), so nothing a visitor types ever exists in the page.

**Rollback:** unset `VITE_SENTRY_DSN` and redeploy. The SDK leaves the bundle and
the CSP entry disappears with it — no code revert needed.

## What "working" means — service objectives

Written down because "is the site OK?" was previously answered by opinion, and
because an alert threshold is only meaningful next to a target it defends.

**This is a B2B reference viewer, not a shop.** Nobody loses a transaction when it
is down; a buyer who scanned a QR tag sees an error and forms a view of the brand.
That sets the bar high enough to matter and low enough to be honest about a
$5/month budget and one part-time maintainer.

| Objective | Target | Measured by | Why this number |
|---|---|---|---|
| Viewer page loads | **99.5%/month** (≈3.6 h down) | UptimeRobot keyword check, 5 min | Cloudflare Workers' own availability is the floor; we cannot beat our platform |
| Product API answers | **99.5%/month** | UptimeRobot keyword `"productCode":"R-XPS"` ⚠️ see below | Same |
| A published garment actually renders | **100%** — any failure is an incident | `scripts/smoke-viewer-payload.mjs` in uptime.yml | A 200 that renders nothing is the failure this project has actually shipped, twice |
| Time to notice an outage | **≤10 min** | UptimeRobot, 5 min interval | GitHub's cron cannot do this — see below |
| Time to roll back a bad deploy | **≤15 min** | "Undoing a bad deploy" above | Procedure is written and drilled |
| Printed artwork legible on every deploy | **100%** | `pnpm eval:artwork` gates CI | Not availability, but it is the product |

> ⚠️ **CHECK THE EXTERNAL MONITOR'S KEYWORD BY HAND — this table was wrong about it
> until 2026-08-30, and this repo cannot verify it.** The row said the keyword was
> `"productCode":"N001"`. Measured 2026-08-30, the live payload contains
> `"productCode":"R-XPS"`, and `GET /api/public/viewer/n001/wine` returns **404** —
> the slug was renamed on 2026-08-15 and the code gained a hyphen on 2026-08-17.
>
> So if UptimeRobot really is watching for `N001`, that monitor has been wrong ever
> since: alerting continuously if it fires on absence, or silently never firing if it
> fires on presence. Both are worse than no monitor. **The configuration lives in
> UptimeRobot, not in this repository, so nothing here can catch it** — open the
> monitor and confirm the keyword reads `"productCode":"R-XPS"`.
>
> The same rename broke both in-repo post-deploy gates on 2026-08-15 and again on
> 2026-08-17. Before changing any product identity field, grep `scripts/smoke-*.mjs`,
> `.github/workflows/` **and** re-read this box.

**The detection target is why the external monitor is not optional.**
`uptime.yml` asked for every 15 minutes until 2026-08-18 and GitHub delivered about 27% of that —
median gap 44.7 min, p90 102 min, worst 6.1 h, measured over 100 runs on
2026-08-10. On GitHub's cron alone the honest detection target would be "about an
hour, sometimes six". UptimeRobot's 5-minute check is what makes ≤10 min true.
Treat `uptime.yml` as the *deep* check (it verifies a garment renders) and
UptimeRobot as the *fast* one.

### Who gets told, and in what order

1. **UptimeRobot → email to the owner.** Fastest, and outside the system being
   watched. This is the one that matters.
2. **`uptime.yml` → a GitHub issue**, or a comment on the open one. Deeper check,
   slower and less reliable delivery.
3. **`heartbeat.yml`, every 6 h → an issue if the monitors themselves stopped
   running.** This exists because the alerting branch was silently disabled for 17
   days and nothing noticed.
4. **Sentry → email** on a client-side exception. Not an availability signal; a
   quality one.
5. **`diagnostics-digest.yml`, Mondays** — the weekly read, not an alert.

⚠️ **Layers 2–5 all terminate in one person's GitHub notifications, inside the
system being watched.** That single point of failure is the reason layer 1 exists
and is the reason it must not be switched off to reduce noise. If you ever find
yourself muting UptimeRobot, add a second destination instead.

### What is deliberately NOT covered

- **No paging, no on-call, no 24/7.** One maintainer in one timezone. An outage
  that starts at 02:00 is found at breakfast, and that is accepted.
- **No error budget policy.** Recorded as a decision, not an oversight: with a
  single maintainer there is no release train to halt, so a budget would be a
  number nobody could act on.
- **The website is at `wear-run.com` since 2026-09-28**; the bare apex `wear-run.help`
  served it from 2026-09-06 and now forwards (308) to `wear-run.com` (it
  404'd in ~0.7 s from 2026-08-19, and 522'd after 20.2 s before that). The CMS Worker
  answers it on zone routes; `infra/apex-404/` answers the old `/catalogue` and `/profile`
  (410) and the private document hosts. `scripts/apex-probe.mjs`, run from `uptime.yml`,
  asserts the site, the retired paths and the refusals; the external uptime monitor
  watches the real private links.

## Uptime alerts

> ⚠️ **`uptime.yml` STOPPED BEING A LIVENESS MONITOR ON 2026-08-18.** At
> `*/15 * * * *` it billed roughly **1,200 GitHub Actions minutes a month** — about
> 60% of the entire 2,000-minute Free allowance — because GitHub rounds **every job**
> up to a whole minute, so a 12-second check costs a full one, 40 times a day. The
> quota ran out, GitHub refused to start any job, and that stopped a production
> deploy. Cadence was **daily** from 2026-08-18; it is every 6 hours since 2026-09-29, once the
> public repository's hosted minutes were free.
>
> **Liveness lives on the external uptime service**, which polls every 5 minutes —
> three times more often — and costs no Actions minutes. What stayed in this
> workflow is what that service cannot express: `smoke-live-products.mjs` resolves
> each live garment's model URL out of the API payload and fetches it, catching a
> garment that silently lost its GLB, and `scripts/apex-probe.mjs` asserts the old PDF
> addresses stay retired and the private document hosts refuse without a code. It holds
> no code, because this log is public; since 30 Nov 2026 it and the external monitor
> both ask each document host's code-free `/_health` instead of a real link.
>
> ⚠️ **This said "the catalogue probe asserts the redirect still reaches the PDF"
> until 2026-08-30. It never did.** The old check tested only that a 3xx carried a
> non-empty `Location`, never where it pointed — and after the PDFs moved into R2 on
> 2026-08-28 there was no redirect at all, so it errored on every run while the run
> still concluded `success`. Outage issue #47 was that false alarm.
>
> **If you ever raise the cadence here, do the arithmetic first**: runs/day × jobs ×
> 1 minute, against 2,000/month — the limit while the repo was private; hosted minutes are
> free since it went public on 2026-09-10.



`.github/workflows/uptime.yml` **asks** GitHub to ping `/api/health` and the viewer
every 6 hours (see the cadence note below). On failure it opens a GitHub issue labelled `outage` — or, if one
is already open, **comments on it**.

> ### ⚠️ Measured 2026-08-10 — GitHub delivers about a QUARTER of that cadence
>
> `cron: '*/15 * * * *'` is a **request, not a guarantee**, and on this repo the gap
> between request and delivery is wide enough to change what the monitoring means.
> This page said "every ~15 min … can drift several minutes" until 2026-08-10. The
> drift is not several minutes. Measured over the 100 most recent runs — 94.3 h,
> 2026-08-06 10:38Z → 2026-08-10 08:55Z:
>
> | | |
> |---|---|
> | Runs delivered | **100 of ~377 expected — 27% of the configured rate** |
> | Median gap | **44.7 min** |
> | Mean gap | 57.1 min |
> | 90th percentile | **102.1 min** |
> | Worst gap | **363.6 min (6.1 h)** |
> | Gaps over 60 min | 28 of 99 |
>
> So the honest statement of worst-case detection time *through GitHub* is **around
> an hour and a half at p90, and hours in the tail** — not fifteen minutes. Nothing
> is broken: every run that fires still succeeds, which is exactly why this was
> invisible. Every dashboard was green and the heartbeat correctly stayed silent;
> the fault is in *how often the system looks at itself*, a property almost no
> monitoring measures about itself. GitHub schedules are best-effort and are
> deprioritised under load — this is a private repo on the free Actions tier.
>
> **This is the strongest argument for the external monitor** (see "The watchman
> that is not us" below): it polls every 5 minutes from outside GitHub and does not
> compete for a shared runner queue. That is roughly **18× faster detection** than
> what GitHub actually delivers here.
>
> ⚠️ **It also breaks a stated premise of `heartbeat.yml`.** That file budgets
> **3 hours** for `uptime.yml`, reasoning that each budget is "several times the
> workflow's own interval, so ordinary GitHub cron skew never trips it". The
> observed maximum gap is **6.1 h — twice that budget**. It has not yet produced a
> false `monitoring` issue, but only because no heartbeat run happened to sample
> inside that window; that is luck, not headroom. Raising the budget is a
> *behaviour* change and is deliberately NOT made here — it is recorded so the next
> person decides with the number in front of them rather than the assumption.

> ### ⚠️ Changed 2026-08-07 — and the old behaviour was a 17-day silent failure
>
> This used to be *"if any open `outage` issue exists, do nothing."* That rule has
> no sense of **time**, so a single unclosed issue disabled alerting completely.
> It did: issue #2 was opened automatically on 2026-07-21, nobody closed it, and
> for 17 days every failure would have turned the workflow red in the Actions tab
> and notified **nobody**.
>
> Now a failure comments on the open issue instead of staying silent. GitHub
> notifies on comments, so a new outage always reaches someone, while a quiet
> window (60 min for uptime, 12 h for heartbeat) keeps a sustained outage to about
> one notification an hour rather than four. **You still cannot mute alerting by
> forgetting to close an issue.**
>
> Pinned by `scripts/test-alert-shell.sh`, which runs in CI's `verify` job. It
> reads the shell back out of the YAML and runs it against a stub `gh` — because
> this branch only executes when something is already broken, so nothing else
> would ever catch a typo in it.

**When an `outage` issue appears (or gets a new comment):**

1. `curl -i https://cms.wear-run.help/api/health` — 200 `{"ok":true}` = recovered.
2. If down: Cloudflare dashboard → Workers & Pages → `run-apparel-viewer-cms` →
   Logs (Workers Observability is enabled), and `wrangler tail` for live logs.
   Since 2026-10-15 every 5xx the CMS API answers also reaches Sentry, logger
   `cms.afterError` (`apps/cms/src/lib/reportServerError.ts`). Until then a Payload
   500 was only in that log: issue #189's two 500s were `D1_ERROR: internal error`,
   Cloudflare's database failing for about two seconds, and Sentry held nothing.
   The garment check asks the API once more, 5 s later, before a 5xx counts
   (`scripts/smoke-viewer-payload.mjs`), so a single blip shows as a `::warning::`
   in the run, not an issue; the buyer's page also asks once more after 2–2.5 s
   (`apps/viewer/src/lib/api.ts`).
3. Check the latest CI deploy didn't fail a migration (see above).
4. Once healthy, **close the `outage` issue.** Still worth doing — a closed issue
   keeps the history readable and makes the next alert a fresh issue rather than a
   comment on an old one. It is no longer load-bearing for alerting to work.

To prove the alert path works: run `uptime.yml` via *workflow_dispatch* with a
bogus `target` URL — it should open an `outage` issue (or comment on the open
one). Note this path deliberately skips `actions/checkout`, which is why the alert
shell must stay **inline in the YAML** rather than move to a script file.

Each curl retries twice before failing (`--retry 2 --retry-all-errors`). A single
20-second sample on a best-effort cron was deciding whether to page the owner, so
one transient blip opened an outage issue for a site that was fine.

## Who watches the monitors (`heartbeat.yml`)

**A monitor that fails before it measures anything opens no alert, and silence is
what healthy looks like.** `uptime.yml` gates its issue on
`steps.check.outputs.ok == 'false'`; a job that dies at checkout never sets that
output. That is exactly how the uptime monitor sat dead for ~23 hours on
2026-08-05 while its failures looked like ordinary alerts.

`heartbeat.yml` runs every 6 hours and asks the Actions API when each watched
workflow last **succeeded**:

| Workflow | Scheduled | Actually delivered | Budget before it alerts |
|---|---|---|---|
| `uptime.yml` | **every 6 hours** since 2026-09-29 (daily from 2026-08-18; every 15 min before) | worst gap 13.6 h for a 6-hour cron, measured on `heartbeat.yml` | 24 hours |
| `nightly-backup.yml` | nightly | nightly | 36 hours |
| `diagnostics-digest.yml` | Mondays | first run due 2026-08-10 | 192 hours (8 days) |

The table shows three of the eighteen workflows it watches; `WATCHED` in `heartbeat.yml` lists all
eighteen with their budgets (counted 2026-12-30, when `refresh-skills.yml` lost its timer and
left the list).

Each budget was chosen to be several times the workflow's own interval, so that
GitHub's best-effort cron skew would never trip it. *(For `uptime.yml` it once was not:
its 3 h budget sat under a 6.1 h worst gap. It is 24 h against a 13.6 h worst gap since
2026-09-29.)* Read the
measured block under "Uptime alerts" above before changing this number. On a breach it opens a `monitoring` issue, or comments
on the open one — same change, and same reason, as the `outage` path above. A
watchdog that its own previous bark can mute is not a watchdog.

It asks the API rather than requiring workflows to report in, so a workflow that
stops running *entirely* — disabled, renamed, deleted, or silently skipped — is
caught by the same check as one that fails. "No successful run on record at all"
is treated as stale, not as a pass, because a run whose only job is skipped by an
`if:` also concludes as `success`.

**When a `monitoring` issue appears** it does *not* mean the site is down. It
means a check is not running, so whatever it watches is currently unobserved.
Open that workflow in the Actions tab and read its latest run; if it is failing at
`actions/checkout` with "Repository not found", the cause is a `permissions:`
block missing `contents: read`.

⚠️ **The heartbeat cannot watch itself.** That is the accepted base case — the
blind spot shrinks from "every scheduled job" to "one job that makes a single API
call". Closing it entirely needs a monitor that is not GitHub. See the next
section; this page used to say that was outside the budget, and it is not — the
tier that covers this costs nothing.

## The watchman that is not us (external uptime monitor)

**Every alarm in this project ends in the same place: a GitHub issue, in one
person's notifications.** If GitHub Actions is degraded, if the schedule silently
stops, or if you simply are not looking at GitHub, nothing tells you the site is
down. `uptime.yml` and `heartbeat.yml` both live inside the system they watch.

**This one action is yours to take — it needs an account, so nobody can do it for
you.** About five minutes, and it costs nothing.

1. Go to **uptimerobot.com** and make a free account. The free tier gives 50
   checks every 5 minutes with email alerts, which is far more than this needs.
2. Add **two monitors**, both of type **Keyword** (not "HTTP(s)" — see why below):

   | | URL | Keyword it must find |
   |---|---|---|
   | The page a customer sees | `https://wear-run.com/products/rxps/wine` | `RUN APPAREL` |
   | The data behind it | `https://cms.wear-run.help/api/public/viewer/rxps/wine` | `"productCode":"R-XPS"` |

3. Set alerts to your **email**, and add your phone if you want a push. Do not
   route them back into GitHub — the whole point is that this path is separate.

**Why "keyword" and not a plain up/down check.** A plain check passes on any 200.
The CMS answers `/api/health` with `{"ok":true}` from a worker with an *empty
database* — that is written down here already, and it is why
`scripts/smoke-viewer-payload.mjs` exists. A keyword check fails when the page
still loads but the garment has gone, which is the outage a lead would actually
notice. Both keywords verified live on 2026-08-09: `RUN APPAREL` appears 6 times
in the viewer HTML, `"productCode":"R-XPS"` once in the payload.

**Why those two URLs and not the 3D model.** Neither fetches the GLB. A model
fetch is 27 MB, and at 5-minute intervals that is roughly 230 GB a month of R2
egress against a $5 budget. These two together are **9.3 KB per round — about 79
MB a month**, which is nothing. Never point an external monitor at
`media.wear-run.help`.

⚠️ **If it starts flapping, suspect a bot rule before you suspect the site.**
UptimeRobot polls from datacenters, and free-plan Bot Fight Mode on this zone has
blocked datacenter traffic before — it forced the `cms.wear-run.help` cutover to
be rolled back within the hour. A 403 in the monitor's log means "we were
challenged", not "the site is down". Bot Fight Mode is currently OFF (verified
2026-08-06, and both URLs above answered 200 from a plain client on 2026-08-09; the
owner read it off in the dashboard again on 2026-12-09, and 53 uptime runs from
2026-11-11 to 2026-12-08 hold no 403, so a 403 now is not known to be Bot Fight Mode —
see `.github/CLAUDE.md`).

## Uploading GLB assets to the CMS (and why an upload fails)

**Always run the asset pipeline before uploading — never upload a raw CLO export.**
The CMS media upload streams **through the Worker** (`r2Storage` in
`payload.config.ts` does not set `clientUploads`), so it inherits Cloudflare's
Worker limits on top of the app's own guardrails.

When an upload "just keeps loading" / never completes, check these in order:

1. **Filename.** `checkMediaUpload` (`apps/cms/src/collections/mediaRules.ts`)
   rejects any name with spaces or characters outside `A–Z a–z 0–9 . _ -`. CLO
   exports are named like `cycling uniform 2_Colorway 6.glb` — **rename to
   `n002-navy.glb` style first.** This blocks the file at *any* size.
2. **Size — 40 MB hard cap.** `GLB_HARD_MAX_BYTES = 40 MB` rejects raw/oversized
   GLBs by design (a pipeline-processed file should be well under 8 MB).
3. **Transport — ~100 MB Cloudflare Worker body limit** (free/pro) + 128 MB Worker
   memory. Anything approaching these can't finish transferring. Fix a genuinely
   large-but-valid need by enabling **direct browser→R2 upload**
   (`clientUploads: true` on the `r2Storage` media collection), which bypasses the
   Worker entirely. Not enabled today — see the deferred item below.
4. **Required `alt` field.** The Media collection requires `alt`; leaving it blank
   makes the save fail *after* the file transfers (looks like a hung upload).

Every one of those rejections is now an `APIError(…, 400)`, so the *real* message
reaches the admin panel. Any rejection thrown from a Payload hook **must** be —
a plain `new Error()` is replaced by Payload's generic handler with the useless
"Something went wrong." (`payload/dist/utilities/isErrorPublic.js` hides anything
without a non-500 status). That cost a full diagnostic round-trip on 2026-07-27;
`rawRules.ts` and `mediaRules.ts` were converted on 2026-07-28.

The **private raw-upload inbox** (`raw-uploads`) deliberately relaxes rules 1–3 —
big files and messy names are its whole purpose — but it rejects the characters
`? * < > : | " / \` and trailing dots/spaces. Not cosmetic: Payload builds the R2
object key with `sanitizeFilename` (path + control chars only) and the document
filename with `sanitize-filename` (which also strips those), so such a name is
stored under two different keys and the integrity guard then reports it as a
failed upload.

**The pipeline recipe for a raw CLO file** (the mesh, not the textures, is the cost
— a real export was 9.8 M triangles / 1 MB of textures):

```bash
pnpm run pipeline optimize "raw.glb" --out out.glb --simplify 0.05 --meshopt
pnpm run pipeline validate out.glb          # expect 0 translucent, < 40 MB, no CLO generator
```

**Tuning `--simplify` — read this before turning the dial.** `--simplify` is a
*target*, not a promise: decimation stops early once the error budget binds, and
once it does, **lowering the ratio changes nothing at all**. The knobs that
actually move the output are:

| Flag | Default | Effect |
|---|---|---|
| `--simplify-error <r>` | `0.0001` | Error ceiling as a fraction of mesh radius. Raise it for a smaller file. |
| `--uv-weight <n>` | `1` | How heavily texture distortion counts against that budget. **This is what keeps printed logos intact.** Lower it for a smaller file; raise it if artwork looks smeared. `0` turns texture-awareness off. Applies to **every** UV set the mesh carries, not just `TEXCOORD_0`. |
| `--normal-weight <n>` | `0.5` | Same for shading. |
| `--artwork-quality <n>` | `95` | WebP quality for textures detected as printed artwork. Separate from `--quality` because lossy WebP is 4:2:0 chroma only and bleeds the hard edges logos are made of. |
| `--artwork-max-texture <px>` | `4096` | Resize cap for artwork. Higher than `--max-texture`: thin lettering is the first thing resampling destroys. |

⚠️ **Check `--uv-weight` actually applied.** `optimize` and the shrink report both
print a decimation line. Primitives counted as **fallback** were decimated
position-only, so the flag did nothing for them — usually because an earlier
meshopt pass already quantized the attributes. Never re-run the pipeline on its
own output.

Those two knobs trade directly against each other, and the effect is large — the
measured table is in `tools/asset-pipeline/src/simplify-textured.test.ts`. Note
the effect only exists where the UV map is non-linear, which real garment unwraps
are and a flat test plane is not.

**Calibration of the three Detail levels** (2026-07-28). Measured on a synthetic
draped surface — 243,602 triangles, non-linear unwrap, hard-edged texture —
running the real pipeline. "Texture error" is the distance between the UV the
decimated mesh interpolates at a point and the UV that point should have; the
undecimated control measures 1.3e-6, so the numbers below are signal.

| setting | triangles | size (meshopt) | mean err | p99 err |
|---|---|---|---|---|
| OLD `lockBorder`, err 0.0001 | 58,378 | 0.29 MB | 0.00001 | 0.00013 |
| OLD `lockBorder`, err 0.001 | 12,180 | 0.07 MB | 0.00006 | 0.00073 |
| **fidelity** (uv 2, err 0.0002) | 20,421 | 0.11 MB | 0.00003 | 0.00036 |
| **balanced** (uv 1, err 0.0005) | 12,180 | 0.07 MB | 0.00005 | 0.00054 |
| **small** (uv 0.5, err 0.002) | 4,872 | 0.04 MB | 0.00013 | 0.00161 |

> ⚠️ **The row labels are the presets as they stood on 2026-07-28.** The measurements
> are still valid for the settings named, but two of the names have since moved:
> `balanced` is now **err 0.001** (adopted 2026-08-05, taking N001 from 37.7 MB to
> 27.0 MB), and `small` was **deleted** — at err 0.002 it renders the chest wordmark
> with MILE breaking apart while passing all three blocking gates. Read the row for
> `small` as "what err 0.002 costs", which is exactly why it is gone.
>
> Note also what this table cannot tell you: every number in it is a *UV error*
> metric, and the 2026-08-05 sweep showed those metrics stay comfortable while the
> rendered lettering degrades. `packages/shared/src/shrink.ts` is the source of truth
> for the current values.

Read it this way:
- **At equal size**, texture-aware beats position-only: `balanced` and OLD-0.001
  both land on 12,180 triangles, but p99 error is 0.00054 vs 0.00073.
- **The size win is the big one.** `fidelity` gets p99 error within 3x of the old
  safest setting using **2.9x fewer triangles**; `balanced` uses 4.8x fewer. That
  ratio is what takes the real garment's 58.3 MB down under the 40 MB cap.
- **Caveat, stated plainly:** this surface is one smooth UV patch. A real CLO
  unwrap has many islands, and `lockBorder` freezes every island edge — so its
  real-world cost should be *worse* than measured here, not better. Treat the
  table as directional and re-measure on a real garment when one is available.

Historical numbers on one real 373 MB export at `--simplify 0.05 --meshopt`:
`--simplify-error 0.001` with borders unlocked gave 14.2 MB but tore the printed
logos; `lockBorder` with the same budget gave 36.1 MB; `lockBorder` with
`0.0001` gave 58.3 MB — over the 40 MB publish cap, so unusable. Those all
predate texture-aware decimation; re-measure rather than extrapolate.

For the automatic shrinker, do **not** edit flags in the container — pick the
**Detail** level on the raw upload instead (Balanced or Highest quality;
"Smallest file" was removed on 2026-08-05). The levels map to these flags in `packages/shared/src/shrink.ts`.

**Detail only moves decimation, and it is worth being exact about what that
rules out.** It is the right knob for artwork that comes back *smeared*, warped
or stretched — that is UV distortion from pushing the triangle budget. It does
**nothing** for artwork that is see-through, hidden behind a pale box, or absent:
those come from `alphaMode`, which `solidifyMaterials` decides per material by
reading the actual alpha, identically at every Detail level. Retrying N001 at
"Highest quality" on 2026-08-04 would have produced a byte-for-byte equivalent
failure. Symptom → knob:

| Symptom | Cause | What actually helps |
|---|---|---|
| Graphic smeared, warped, letters stretched | UV distortion during decimation | **Detail → Highest quality.** Also check `artworkAtRisk` in the report: if it names a part, that part's UVs were outside the error budget. |
| Graphic see-through / "half there" | material left on `alphaMode: BLEND`; `<model-viewer>` has no OIT | Nothing the owner can set. Since 2026-09-02 the gate refuses only a hard-edged, fully opaque print still on BLEND (a pipeline fault — report it); a soft-edged or deliberately translucent print is SAVED and listed in the `Report` under "SOFT PRINTED ARTWORK KEPT SEE-THROUGH" — fix it in CLO (opacity 100%) if it should be solid. |
| Graphic covered by a pale box | material forced `OPAQUE`, so the transparent background painted its underlying RGB — measured (240,240,240) on N001 | Nothing the owner can set. Fixed in `d8d745f`; a file built before 2026-08-04 still shows it. |
| Graphic missing entirely | a `MASK` whose effective alpha never reaches `alphaCutoff 0.5`, or a decal drawn from its back face only | Nothing the owner can set. Report it. |

**Deferred (owner request):** remove/raise the 40 MB cap and add an upload
progress %/status in the admin. Both hinge on switching media uploads to
`clientUploads: true` (direct browser→R2) so the Worker body/memory limits and the
opaque "just loading" spinner stop applying. Not yet actioned.

## Model files kept out of search results (`noindex` on `.glb`)

**Why:** on 2026-12-06 Bing listed `.glb` model files as search results. The owner chose one
Cloudflare Response Header Transform Rule per zone that adds `X-Robots-Tag: noindex` to `.glb`
files on `media.wear-run.com` and `media.wear-run.help` only. Reasoning:
`docs/DECISION-MEDIA-GLB-NOINDEX.md`. Risk group 3: nothing below is sent before a review
reports `GAPS: 0`, the checks pass, and the owner says yes.

**Is it working?** One command, plain GETs on both hosts:

```bash
node scripts/media-noindex-check.mjs
```

`PASS` (exit 0) means each model answers exactly `noindex` and each poster and render answers no
`X-Robots-Tag`. Before the rules existed (2026-12-06) it printed `FAIL: 4 passed, 2 failed` with
`got=absent` on the two model lines. A picture passes only when the header is missing: an
`X-Robots-Tag: none` (which means "noindex, nofollow") fails it. A `?` line (403, 429, 503, a timeout) is not a pass: run it
again.

**Adding the rules (once, per zone).** Needs a token with *Zone Transform Rules Write* on that
zone ([Create a response header transform rule via API](https://developers.cloudflare.com/rules/transform/response-header-modification/create-api/),
last updated 2026-08-25, read 2026-12-06). The token is never committed, logged or printed. The
bodies are the two files in `infra/cloudflare/`. Adding one rule is
[`POST …/rules`](https://developers.cloudflare.com/ruleset-engine/rulesets-api/add-rule/) and
removing one is [`DELETE …/rules/{rule_id}`](https://developers.cloudflare.com/ruleset-engine/rulesets-api/delete-rule/)
(both last updated 2026-04-16, read 2026-12-06).

1. `GET /zones/{zone_id}/rulesets`, take the ruleset whose `phase` is
   `http_response_headers_transform`, then `GET /zones/{zone_id}/rulesets/{ruleset_id}` and save
   the answer outside the repository: it is the "before" copy. Stop if any rule there already
   sets `X-Robots-Tag`, or if the zone already has 10 active Transform Rules (the Free plan's
   limit, [Transform Rules availability](https://developers.cloudflare.com/rules/transform/#availability),
   read 2026-12-06).
2. Validate without changing anything:
   `POST /zones/{zone_id}/rulesets/{ruleset_id}/rules?dry_run=true` with
   `-d @infra/cloudflare/media-glb-noindex.<zone>.json`. Cloudflare's
   [Validate rule changes before deployment](https://developers.cloudflare.com/ruleset-engine/rulesets-api/dry-run/)
   (last updated 2026-09-21, read 2026-12-06) says `dry_run=true` works with `POST`, `PUT`,
   `PATCH` and `DELETE` "at the account or zone level", "performs the same authorization and
   server-side validation checks as the requested operation", and "does not create, update,
   delete, or publish any configuration". Its list of what validation includes names
   "Expression syntax", "Permissions, plan entitlements, and rule quotas". Cloudflare's changelog
   of 2026-09-17 adds that a successful dry run answers `result: null`.
   Then read the ruleset again: it must still match the "before" copy exactly. If it gained a
   rule, the dry run was not honoured: stop, delete that rule (Undo below) and do not run step 3,
   or the zone ends up with two rules setting the same header. The body goes in a file, never
   inline: the auto-mode classifier refuses inline JSON (`.claude/rules/deploy-and-live-checks.md`).
3. The same `POST` without `dry_run`. 🔴 **Never `PUT` the ruleset**: a `PUT` replaces the whole
   list and would drop the rule that sets CORP on every poster and model.
4. Read the ruleset again: exactly one rule more than the "before" copy, every older rule's
   expression and headers unchanged. Write down the new rule's `id`: the undo needs it.
5. Do `wear-run.com` first and run the check: its three `.com` lines read `yes`. Then
   `wear-run.help`, and the check prints `PASS`.
6. One GET of the model as the viewer asks for it; everything except the new
   `x-robots-tag: noindex` must match the "before" headers (CORS, CORP, `vary`, `cache-control`,
   `content-encoding: gzip`):
   ```bash
   curl -sS -o /dev/null -D - -H 'Origin: https://wear-run.com' -H 'Referer: https://wear-run.com/products/rxps/wine' -H 'Accept-Encoding: gzip' https://media.wear-run.com/rxps-2026-09-28-optimized.glb
   ```
   Then `node .claude/skills/check-live/check-live.mjs` (exit 0), and in a real browser turn a
   garment on `wear-run.com/products/rxps/wine` and open its media in the CMS admin.
   No purge is needed: Cloudflare applies response header rules after its caching decision, so a
   cached model carries the header at once.

**Undo.** Per zone, `DELETE /zones/{zone_id}/rulesets/{ruleset_id}/rules/{rule_id}` with the id
from step 4, or switch the rule off in the dashboard (zone → Rules → Overview). Read the ruleset
again: it must match the "before" copy. The check then prints `got=absent` on the model lines. No
purge, no deploy. If any line is wrong after adding a rule, undo first and look for the cause
after.

**Afterwards.** Search engines drop an address only when they crawl it again, which "may take
months" (Google's "Block indexing with noindex" page). Search Console's URL inspection of a model
should read as excluded by `noindex`; count `.glb` results for `site:wear-run.com` in Bing
monthly. The daily `scripts/zone-security-probe.mjs` learns this header in a follow-up pull
request only after the rules are live, or the daily run would go red (plan, section 7).

## Posters — the picture a visitor sees while the model downloads

**Since 2026-09-03 (fix plan Rank 6)** the viewer paints the colourway's photo, blurred,
under the loading readout while the model downloads, then cross-fades into the 3D; link
previews on WhatsApp and LinkedIn are built from the same files. The photo comes from
the colourway's poster in the CMS (`posterPreview`), falling back to the product's
"Backup picture". Posters are rendered locally, free, from the finished model:

```bash
npx --yes pnpm@12.15.0 run pipeline posters output/<garment>.glb --product rxps \
  --colours "Colorway 2=wine,Colorway 3=blush,Colorway 4=butter,Colorway 5=lime,Colorway 6=black"
npx --yes pnpm@12.15.0 og:cards rxps
```

Once the garment is live and its CLO renders are uploaded, redraw its cards from the renders
(2026-10-25: a card is 1200x630 with the whole garment, from the render when there is one):

```bash
npx --yes pnpm@12.15.0 og:cards --from-site rxps
```

Judge the set on one sheet before uploading anything — the posters are transparent, so
opened one at a time a white garment is invisible and every per-file check passed five
all-wine skinsuit posters on 2026-09-03:

```bash
cd tools/asset-pipeline && npx tsx scripts/poster-sheet.mjs --out ../../output/poster-sheet.jpg \
  "rxps=../../output/posters:rxps:wine,blush,butter,lime,black"
```

The first writes `output/posters/rxps-<colour>-poster.webp` (and `.png`): front view,
production lighting, transparent background, no caption — 1200×1500. The `--colours`
map is each CMS colourway's slug against the CLO variant it points at (read them off
`GET /api/public/viewer/<product>/<colour>`: `slug` and `variantId`). The second turns
them into the JPEG link cards under `apps/viewer/public/og/` and regenerates the manifest
— commit both. Then, in the CMS, open each colourway and upload its poster as the photo;
the product's "Backup picture" takes any one of them. `scripts/smoke-viewer-payload.mjs`
now fetches every colourway's poster after a deploy and fails on one that is not served.

### The product cards' pictures — Cloudflare image resizing

Since 2026-09-29 the /products cards show card-sized copies of each picture, resized by
Cloudflare on the page's own address (`/cdn-cgi/image/…`, built by
`packages/shared/src/cardImage.ts`, quality 90 by the owner's choice). The full studio renders
(365–791 KB) had taken the phone score to 0.67; measured with the copies, 0.86. Since polish S6
(2026-10-04) the garment pages' "More from <category>" cards ask for the same copies, from the
same builder.

It depends on two things no code can see:

- **The setting.** Cloudflare dashboard → Images → Transformations → `wear-run.com`:
  **enabled**, Sources **"This zone only"** (enabled 2026-09-29 at the owner's instruction).
  "This zone only" means anyone asking wear-run.com to resize someone else's image gets a
  403, so nobody else can spend the quota that way.
- **The free quota.** 5,000 unique resizes a month on the free plan; the site asks for about
  3 sizes × 200 pictures. Past the quota a NEW resize fails rather than bills (there is no
  charge on the free plan).

- **The firewall rule.** "Only the card picture sizes may be resized" on `wear-run.com`
  (Security → WAF → Custom rules, added 2026-09-29) blocks every `/cdn-cgi/image/` request
  except the three card sizes at quality 90 from media.wear-run.com, so nobody can spend the
  quota on odd sizes. 🟡 **Change the sizes or the quality in `packages/shared/src/cardImage.ts`
  and you must change this rule in the same breath**: a blocked picture is a 403, which the
  fallback below does NOT catch, so every card would lose its picture. The test
  `cardImage.test.ts` → "asks only for the three sizes the firewall rule allows" fails first.

Either a switched-off setting or a spent quota does not break a card: `onerror=redirect` sends
the browser to the original file (a 307). The page just gets heavy again. `scripts/preconnect-probe.mjs` fails on that
fallback, and runs in `lighthouse-live.yml` after every deploy and weekly:

```bash
node scripts/preconnect-probe.mjs   # exits 1 if the cards are not resized or fell back
```

If it fails with "fell back to the original": check the setting above first, then the
month's count in the dashboard (Images → Transformations → Analytics).

### The HD picture inside the 3D window — screen-sized copies

Since polish D9 / F16 (2026-10-04) "HD IMAGE" on a garment page shows the colour's studio
render inside the 3D window, and FULL SCREEN opens the full render with zoom. The window
draws a smaller copy, not the render: each colour's **HD render, screen-sized copy** in the
CMS (`renderScreen`, `apps/cms/src/fields/colourways.ts`). The 113 copies made on 2026-10-04
took the window's pictures from 87.7 MB in all to 22.3 MB (median 175 KB). They do NOT
remove the ripple lines seen on fine knits (F16): those are in CLO's render itself, at full
size, and no resize removes them; the fix is in the render, in CLO.

A copy is used only while its file name is the render's with `-screen` added
(`r-gtd-ash-render.webp` → `r-gtd-ash-render-screen.webp`, `screenCopyName` in
`apps/cms/src/endpoints/projectViewer.ts`), so after a render is replaced the page shows the
new render at full size until a new copy is made. Nothing breaks without a copy; the window
only downloads more. To make one for a new render, with Pillow (installed on the owner's Mac):

```bash
# Plain python3 has no Pillow on this Mac (checked 2026-10-24); use the imaging venv.
~/.venvs/imaging/bin/python -c "
from PIL import Image; import sys
im = Image.open(sys.argv[1]); h = 1400
if im.height > h: im = im.resize((round(im.width * h / im.height), h), Image.Resampling.LANCZOS)
im.save(sys.argv[2], 'WEBP', quality=82, method=6)" r-xyz-wine-render.webp r-xyz-wine-render-screen.webp
```

Upload it in Photos & 3D files, then pick it on the colour, under the HD render.

**Replacing many renders at once: `scripts/attach-renders.mjs`** (since 2026-12-10, when 49
brightened renders replaced live ones). Put `<product>-<colour>-render.webp` and its
`<product>-<colour>-render-screen.webp` in one folder per product and run
`node scripts/attach-renders.mjs <product> --dir <folder> --dry-run`, then again with
`--production` and without `--dry-run`. It uploads both and sets `renderImage` and `renderScreen`
in one write. A replaced render's name is already taken, so Payload stores it as
`<product>-<colour>-render-1.webp`; the script names the copy from that stored name, and stops
before writing to the garment if the copy is stored under any other name. A stray or misspelt
file in the folder stops the run before anything is uploaded. The old pictures are not deleted.

### Is a poster too heavy? — `scripts/poster-sizes.mjs`

Since 2026-09-17 (audit L-11/IM-02) this reads every live product's poster and judges
it against the median for its OWN `category` (Sportswear, Outerwear, …) — a Teamwear
kit's poster legitimately carries more print than a plain tee, so the comparison is
never against the whole catalogue. A poster at `FLAG_AT` (2×) its family's median or
heavier is flagged, unless the product is named in `OWNER_EXCEPTIONS`: `r-wzu`, ceiling
3×, the owner's 2026-09-17 call on "Shrink gently" (*the vest keeps its detail*), and six
products the owner reviewed on 2026-09-29 and kept as they are (`r-csp` 3×; `r-ifs`,
`r-xmp`, `r-cch`, `r-asb`, `r-pps` 2.5×), and `r-sps` 3×, the owner's call of 2026-10-08 on its studio renders. Past its own ceiling an exception stops
covering the product; it is flagged same as anything else.

🟡 **Since 2026-09-29 the medians are FROZEN** (`BASELINE_MEDIANS`, all 200 live posters
that day). A live median moved whenever garments were added: the 2026-09-27/28 rollout
dropped the Sportswear median from 50,517 B to 46,635 B, and `r-asb`'s unchanged,
approved trims went from 1.96× to 2.12× and "flagged". A new category is judged against
its own live median until someone measures it and adds it.

```bash
node scripts/poster-sizes.mjs           # exits 1 if anything is flagged, 2 if anything
                                         # could not be read, 0 otherwise
node scripts/poster-sizes.mjs --report  # same table, always exits 0
```

Measured live 2026-09-17, before that day's trim: Teamwear & Uniforms median 63952 B
(40 posters), Sportswear 50517 (20), Outerwear 46816 (10), Casual Wear 35502 (10).
Exactly 7 posters were at or above 2× — all five `r-wzu` colourways (above even the
3× exception ceiling) and two of `r-asb`'s. The next highest was `r-cch` blush at
1.96×, comfortably under. `apps/cms/src/posterSizes.test.ts` pins the median rule, the
exception ceiling and that measurement. The next section is the script that brought
`r-wzu` and `r-asb` back under it.

### "Shrink gently" — `scripts/shrink-posters-gently.mjs`

The script that answers the median check above. `GENTLE_TRIMS` names the seven
posters the owner looked at and approved on 2026-09-17 (`r-asb` blush and pebble;
all five `r-wzu` colourways) with the exact settings for each — chosen by looking at
the rendered picture, never by tuning against file size (root CLAUDE.md's standing
rule). Both the dry run and `--apply` always resolve a colour's CURRENT poster
through its real product/media relation (never a guessed filename — a 2026-09-23
fix, since a guessed name cannot see a Payload-suffixed re-upload), classify it as
already-`done`, still-`ready` to trim, or `changed` since this was written, and stop
naming the actual bytes/sha256 if it is the last of those. The dry run (the default,
read-only) does this from the live viewer payload and either reports a colour
already at the approved bytes or re-encodes it in memory and checks the result
against the approved sha256; nothing is uploaded.

**Re-running this is safe.** `--apply` asks for a CMS key with a hidden prompt
(never on the command line — on 2026-09-16 a `CMS_API_KEY=…` command block ran with its
placeholder twice and writes a real key into shell history; see the header of
`scripts/shrink-posters-gently.mjs`), then
per product: skips any colour already at the approved bytes and, once every
trimmed colour on a product is already done, sends no PATCH for it at all and says
so. For a colour that still needs trimming, it checks the Media library for an
upload a previous, half-finished run may already have made with the right bytes
under a Payload-suffixed filename, and reuses it instead of uploading a duplicate —
**if that check itself cannot be completed** (the Media listing answers anything
but 200), the whole run stops there, before any upload or PATCH, and says plainly
that the reuse check could not run and nothing was changed; it never falls through
to uploading a possible duplicate. Only when the check succeeds does it upload,
repoint `posterPreview` on the affected colourway rows, read the product back and
compare every field, and poll the public payload for up to 120 s before moving to
the next product. It deletes nothing — the superseded poster media documents stay
in the CMS for `scripts/find-orphan-media.mjs` to report once nothing references
them.

**The owner runs this, only after the deploy that ships it**, from their own
Terminal. **Run the dry run first — no flag — and read all seven rows: only once
every one says `done` or `ready`, never `problem`, move on to `--apply`** (M9 +
Recommendation 4, 2026-09-23).

```bash
cd ~/Sites/Model-Viewer-main && git switch main && git pull --ff-only && \
  npx --yes pnpm@12.15.0 install --frozen-lockfile && \
  node scripts/shrink-posters-gently.mjs --production
```

Once all seven read `done` or `ready`:

```bash
node scripts/shrink-posters-gently.mjs --apply --production
```

**Do not edit `r-asb` or `r-wzu` in the admin while this runs.** Each product's
PATCH sends back the WHOLE `colourways` array, read at the start of that product's
own turn — an edit made in the window before it writes is silently overwritten,
and the read-back would still pass, because it compares against what THIS run sent.

Afterwards, `node scripts/poster-sizes.mjs` should exit 0 with 0
flagged (how many it lists as excepted depends on the live posters; eight products may be). `apps/cms/src/shrinkPostersGently.test.ts` pins every settings/bytes/sha256
triple above.

## Which CMS a script talks to (since 30 Nov 2026)

Every script in `scripts/` that talks to the CMS goes through `scripts/cms-client.mjs`, and
**with nothing said it talks to the CMS on this Mac (`http://localhost:4174`), never the live
one** (audit finding INF-13). Five of them write unless given `--dry-run` (`attach-renders`,
`ingest-local-glb`, `publish-garment`, `swap-live-model`, `upload-posters`), so until then a
command pasted into the wrong Terminal changed live garments.

To work on the live CMS, say so once, either way:

```bash
CMS_API_KEY=… node scripts/swap-live-model.mjs <slug> --media <id> --report <report.json> --dry-run --production
```

or `export CMS_API_BASE=https://cms.wear-run.help` for the whole Terminal session. A client
that may write to the live CMS prints `cms-client: writing to the LIVE CMS
(https://cms.wear-run.help).` before it starts. `--production` beside a `CMS_API_BASE` that
names another address is refused, rather than guessing which one you meant. The key kept in
the Keychain (`run-apparel-cms-api-key`) is the live CMS's, so a script reads it only when aimed
at the live CMS; for the CMS on this Mac, export that CMS's own key as `CMS_API_KEY`.

The weekly live-site checks (`poster-sizes`, `glb-provenance-probe`) still read the live CMS by
default: they hold no key, cannot write, and exist to check what visitors are served.

## Publishing a garment before its 3D file ("3D coming soon")

**When you need this:** a garment should go online now, but its CLO export cannot be used yet.
First used 2026-10-08 for Structure Polo Set, whose export then held one look and no colour links
(`docs/CLO-EXPORT-CHECKLIST.md`, item 1); its 3D arrived on 2026-12-23, and no garment is waiting
since.

Tick **3D coming soon (publish with pictures only)** on the garment's "3D file" tab
(`modelComingSoon`, `apps/cms/src/collections/Products.ts`). While it is ticked AND no model is
attached, the publish gate asks for a photo on every colour instead of a 3D file
(`apps/cms/src/collections/publishGating.ts`), and the garment page shows the colour's HD picture
with "The 3D view of this garment is coming soon…" instead of the "not available" text, and
reports no fault (`apps/viewer/src/components/Stage.tsx`). Attach a model and every 3D check
applies again, ticked or not.

1. Put the approved colour names in `scripts/colourway-names.json`, each with its CLO colour name
   (`Colorway A`, `Colorway 1`, …) as `variantId` so the future file maps onto it, then run
   `scripts/publish-garment.mjs <slug> --coming-soon --production`: on a draft with no colour
   rows it creates them from that plan, in its order, switched on, and ticks the box (since
   2026-12-10; Structure Polo Set's rows were typed in by hand).
2. Photos and HD pictures: the studio renders, brightened to the model where one exists (the
   2026-10-08 method: one linear-light exposure for all five colours), uploaded with
   `scripts/upload-posters.mjs` and attached as renders with their `-screen` copies.
3. Add the row to `scripts/live-products.mjs` with `modelComingSoon: true` in your checkout and run
   step 1 again with `--publish` (the script refuses a garment the list does not name). Merge the
   row after the page is live, so the post-deploy check (`scripts/smoke-viewer-payload.mjs`, which
   demands every picture instead of a model) finds it published; `scripts/glb-provenance-probe.mjs`
   skips the row.

**When the 3D arrives:** run `scripts/process-local.mjs` (it only makes the Media file for a live
garment), check it beside the pictures, then `scripts/swap-live-model.mjs`, which refuses a file
whose colour names differ from the rows. Both talk to the CMS on this Mac unless told otherwise:
add `--production` to each command for the live garment (next section). Then untick the box, remove `modelComingSoon` from the
row (the smoke check prints a reminder once a model is there), and re-make the posters from the
3D as for any garment.

## Giving a live garment a new design

**When you need this:** the owner replaces a garment that is already live with another design under the same
name and code. First used 2026-12-24 for the Training Trouser (D63 in `docs/DECISIONS-BETA-WEBSITE.md`).
`scripts/swap-live-model.mjs` refuses such a file, because its colours are not the live ones.

1. On a branch: the new export in `raw/CANONICAL.json`; names and addresses in `scripts/colourway-names.json`;
   facts and description in `scripts/catalogue-products.json`; steps in
   `docs/CUSTOMISATION-COPY-2026-09-04.md`; the Russian in `apps/cms/src/lib/productDescriptions.ru.ts` and
   `apps/cms/src/lib/productCustomisation.ru.ts`; the new row in `scripts/live-products.mjs`; the link cards.
   Each old colour address goes in `MOVED_COLOURS` (`packages/shared/src/slugs.ts`), with the owner's word.
2. Show the owner the page and get his yes. Open the pull request **as a draft** and get it green. 🟡 It stays
   a draft until step 3 is done: a ready one merges by itself here, and its release then stops at the live
   checks, because the CMS still has the old colours. Let every other release finish, and have nothing else
   about to merge: between steps 3 and 4 any other release stops at the same checks.
3. Back up D1, and see in the CMS that the garment's Versions holds one from before today. Then, each first
   without `--apply`:
   `scripts/process-local.mjs <slug> --folder "<folder>" --production --apply` (for a live garment it makes the
   Media file and nothing else), and `scripts/replace-live-design.mjs` (its header has the full command: the
   pictures go up where no page uses them, then 3D, colours, facts and all text change in one save).
   🟡 If that save reports a failure, or stops without saying it saved, **always restore** the newest
   published version with the old 3D file and the old colours: undo step 2 alone, while the pull request is still
   a draft. Then run it again with a new `--save-before` name. The database has no transaction, so the garment
   may be half changed in a way that is easy to miss, and the live page still shows a kept copy of the old one.
4. Mark the pull request ready and merge it at once. Until its release ends, an old colour link opens the first
   colour with the "no longer active" notice, and the Russian page shows the English text.

**To undo, in this order.** 🟡 Reverting first fails: that release would look for the old colours in a CMS that
still has the new ones, and stop.

1. Open a pull request that reverts the change, **as a draft**, and get it green.
2. In the CMS open the garment → Versions → restore the **newest published** version that holds the old 3D file
   and the old colours; older ones may be drafts, which take the page offline, or lack later text. The old 3D file
   and pictures were kept. For the Training Trouser: version 681 of 23 Dec 2026, 3D file Media #896
   (`r-tt-2026-12-10-optimized.glb`), colours `heather-grey`, `charcoal`, `royal-blue`, `crimson`, `lilac`.
3. Mark the revert ready and merge it at once. Until its release ends, the five old addresses still forward to
   colours that are gone, which open the first colour with the notice. A browser may keep a forward for one day.

A garment that only got pictures needs step 2 alone: for The Aggressor Uniform, the same day, version 537 of
26 Oct 2026, whose colours `powder-blue` and `pebble` have no studio picture.

## Re-processing a garment (the Retry tick-box)

**When you need this:** the pipeline was fixed and you want the fix applied to a
garment already uploaded. If the raw export is **still in the R2 ingest bucket**,
you do not re-upload the file — Retry re-runs the pipeline on the original.

> ⚠️ **Corrected 2026-08-07.** This paragraph said the ingest bucket "has no
> lifecycle rule", which made Retry sound permanently available. It is not: the
> bucket carries `expire-raw-uploads` — **14 days, all prefixes** — verified live
> 2026-08-06 and documented ~450 lines above under "The canonical raw garment".
> **After 14 days there is nothing to retry**, and `scripts/backup-r2.mjs` mirrors
> the *media* bucket and the apex PDFs — never *ingest* — so no backup can restore
> it either.
>
> This claim has now been wrong in **both** directions — asserted as fact before
> the rule existed (corrected 2026-07-28), then asserted absent after it was added
> — and this section is the third copy to carry a stale version of it. The
> standing instruction in `RAW-UPLOAD-PIPELINE.md` applies here too: **run the
> list command rather than trusting any paragraph**, including this one.
>
> ```bash
> pnpm --filter @run-apparel/cms exec wrangler r2 bucket lifecycle list run-apparel-viewer-ingest
> ```

**Since 2026-09-03 (fix plan Rank 12) the tick-box is honest about the two cases
above.** It shows only while `Status` is **Failed** or **Ready to review** — ticked
while a run was still queued or processing, it used to start a second run of the same
file. And before queuing anything the hook asks the ingest bucket whether the file is
still there: after the 14 days it writes *"This file has expired from the upload
store … Upload the CLO export again"* into `Report`, sets Failed, and queues nothing
(`apps/cms/src/collections/rawUploadRetry.ts`). The robot answers the same way if
the file expires while a job waits. **There is no off-machine copy to fall back on**:
an R2 bucket once covered this gap by keeping every successful run's raw export under
its own copy with no expiry, but that bucket existed only from 2026-09-02 to
2026-09-24, when the owner retired it (docs/BACKUP-RESTORE.md). After the 14 days the
only way back is the path every first-time garment already uses: upload the CLO export
again as a new raw upload, from the owner's own copy (kept on the Mac only), and point
it at the same product.

**This is the only way to start a re-run.** The job is enqueued by an `afterChange`
hook on the collection (`apps/cms/src/collections/RawUploads.ts`), which fires only
on `create` or on `retry` flipping `false → true` through a save. Writing to D1
directly, or calling the REST API to set the column, enqueues **nothing** — the
row changes and no work happens. There is no developer shortcut for this step.

### Doing it

1. Open `https://cms.wear-run.help/admin/collections/raw-uploads/<id>`
   (the first real garment is id **1**).
2. In the right-hand sidebar, **leave Detail as it is** unless you have a reason —
   see "What Detail can and cannot fix" above. Changing it changes the experiment.
3. Tick **"Retry"**.
4. Press **Save**.

Processing takes roughly ten minutes. Refresh the page rather than waiting on it.

### Reading the outcome

| `Status` | What it means | What to do |
|---|---|---|
| **Queued** / **Processing** | Picked up, still working. The tick-box has already reset itself to unticked and `Report` reads "Trying again…". | Wait, refresh. |
| **Ready to review** | It produced a file. `The shrunk, pipeline-processed GLB` (`resultGlb`) carries today's date, and `Report` lists the final size and the colours found. | Go to visual acceptance below. |
| **Failed** | The pipeline **refused to save**, which since 2026-08-03 is a designed outcome, not a crash. | Read `Report` — copy it verbatim to whoever is fixing it. |

**The `Report` box is the gate speaking in plain English.** Three structural
findings make the shrink worker throw `PermanentJobError` and save nothing: printed
artwork decimated without its UVs in the error budget, an artwork material left on
`alphaMode: BLEND`, and an artwork `MASK` whose `alphaCutoff` drifted off 0.5. Each
names the offending materials. Do not treat a Failed status as a bug report until
you have read it.

**If the row is stuck or unusable**, uploading the file again creates a new
`RawUploads` row, and `create` enqueues by the same path. That is the fallback, not
the first move — it costs a 350 MB+ upload.

### Visual acceptance — the sign-off

Processing successfully is **not** the same claim as the garment looking right.
This repo keeps those separate on purpose. The 2026-08-04 fix was later rendered and the
artwork issue CLOSED on 2026-08-05 (`docs/OPEN-ISSUE-ARTWORK.md`); run this check after any
change to the pipeline's texture handling.

- [ ] Open the new `resultGlb` — CMS preview, or attach it to the product in a
      draft and open the viewer.
- [ ] **Zoom right in on the chest logo, on a phone.** For N001 the wordmark must
      read `✳ THE EXTRA MILE` in full.
- [ ] It is **not** see-through and **not** sitting in a pale box. (The 2026-07-29
      file rendered a near-white box measured at (240,240,240).)
- [ ] It is **not missing entirely.** A logo that vanished is a different fault —
      a decal whose faces point inward and is no longer double-sided.
- [ ] Edges are clean, not smeared or torn. *That* one is a Detail problem.
- [ ] Screenshot the chest crop and attach it to `docs/OPEN-ISSUE-ARTWORK.md`.

If that screenshot shows damage, reopen `docs/OPEN-ISSUE-ARTWORK.md`: a green test suite does
not close it.

**After attaching the re-shrunk model, before telling the owner it is live**, run
`node scripts/glb-provenance-probe.mjs <product>/<colourway>` — confirms
`asset.copyright` is set, the file carries no CLO/Marvelous Designer leftover (text,
CLO keys such as `MetaData`, raw drive paths, or an `extras` key other than
`depthBias` on a material and `uvRemap` on a mesh primitive), a repeat GET is served
from the edge cache, and the model is within 2x its family's median size. With no
argument it checks every file every live product serves, and since 2026-09-25
`perf-watch.yml` runs it that way every Monday (it reads 600 KB of each file, and R2
egress is free).

## API + media domain cutover

> ✅ **Status (re-read 2026-10-23): BOTH HALVES DONE.** The viewer calls the API at
> `https://cms.wear-run.help` (repository variable `VITE_API_BASE_URL`), the CMS Worker's
> `workers_dev` is `false` (2026-08-31), and public pages read media from
> `media.wear-run.com` since the 2026-09-28 move (the admin keeps `media.wear-run.help`).
> Everything below is the record of how it got there.
>
> **Status (2026-07-22): MEDIA HALF DONE, API HALF BLOCKED on the free plan.**
> - **Media:** ✅ cut over. Served direct from R2 at `media.wear-run.help`
>   (R2 custom domain, Active) with a 30-day edge Cache Rule
>   (`viewer-media-30d-edge-cache`) and a bucket CORS policy (viewer origins,
>   GET/HEAD). `PUBLIC_MEDIA_BASE_URL=https://media.wear-run.help` is set in
>   `wrangler.jsonc` and live. Reliable from datacenters too (edge-cached
>   responses bypass Bot Fight Mode) — verified 6/6 from GitHub runners.
>   **Incident found during this work:** the deployed var had been mis-set to
>   the literal `RUN` (stray dashboard edit) → all media URLs became
>   `<origin>/RUN/<file>` → **every poster/GLB 404'd and the streaming fallback
>   500'd on the live site**. If media ever breaks across the board, check this
>   var first. Emergency fallback: set it to `""` (media streams through the
>   CMS worker) and purge the `media.wear-run.help` hostname cache. Note R2
>   sends `Vary: Origin`, so per-origin cache entries self-heal after a CORS
>   policy change — but purge the hostname once after editing the policy.
> - **API:** ✅ **DONE 2026-08-31.** `VITE_API_BASE_URL` is
>   `https://cms.wear-run.help`, the live bundle contains **zero** references to
>   `workers.dev` (index.html plus all four JS chunks — control: the same grep
>   finds `cms.wear-run.help` twice in the same chunk), and
>   `apps/cms/wrangler.jsonc` now sets `workers_dev: false`.
>   **The Pro plan turned out not to be needed.** The blocker below assumed free
>   Bot Fight Mode was on; it was switched **off on 2026-08-06**, and
>   `cms.wear-run.help/api/public/viewer/rxps/wine` answered 200 on four
>   consecutive plain GETs, with `/admin` answering 200 on ten out of ten from a
>   datacenter-shaped client. Measured, not assumed — the warning below about
>   casual curls giving false confidence is still right in principle, which is why
>   the check was repeated rather than run once.
> - ⚠️ **The "Exempt CMS API" WAF Skip rule is still load-bearing — do not delete
>   it.** It was NARROWED on 2026-08-31 from the whole host to
>   `starts_with(http.request.uri.path, "/api/")`, because as written it also
>   switched the WAF off for `/admin`. It is deliberately **not** narrowed to
>   `/api/public/`: `apps/shrink` and the scripts call `/api/products`,
>   `/api/raw-uploads`, `/api/media` and `/api/health` as non-browser clients.
>
> ### ⚠️ RE-TEST THIS (noted 2026-08-07): the stated blocker may no longer exist
>
> The whole rollback above rests on **free Bot Fight Mode being ON**. It was
> turned **OFF on 2026-08-06** — `fight_mode: false`, set and verified through the
> zone `bot_management` endpoint — as a side effect of fixing the CSP violation
> ([SESSION-2026-08-06.md](https://github.com/hateem2121/RUN-APPAREL-W.D/blob/bd384f3c0dc3df196047b1dd5e6d6b399bd3d4a1/docs/archive/sessions/SESSION-2026-08-06.md) §11 and CLAUDE.md). Nobody re-tested the cutover
> afterwards, so "needs Cloudflare Pro (~$20/mo)" is a **conclusion drawn under
> conditions that have since changed**, not a re-measured fact.
>
> One residential `curl` to `cms.wear-run.help/api/health` returned `{"ok":true}`
> on 2026-08-07. **That is not evidence and must not be treated as any** — this
> very section says so, and the 2026-07-22 rollback happened *after* residential
> curl, a browser fetch and one runner check all passed.
>
> **How to actually test it**, before touching `VITE_API_BASE_URL`:
> sample from the runner pool, repeatedly, because the failure was
> *intermittent*. A temporary `workflow_dispatch` job looping ~30 requests and
> counting non-200s is enough. `uptime.yml` accepts a `target` override for
> exactly this kind of probe, but note it only samples **once** per run:
>
> ```bash
> gh workflow run uptime.yml -f target=https://cms.wear-run.help/api/health
> ```
>
> If the 403s are genuinely gone, the cutover is a repo-variable change plus
> step 4 below — and it retires a customer-facing dependency on a `workers.dev`
> URL containing a personal account handle. If even one sample 403s, stop: the
> Pro-plan conclusion stands and this note should be dated and closed.

**Where we were on 2026-07-22** (see the status at the top of this section for today). The viewer called the CMS API via the worker's
`run-apparel-viewer-cms.<account>.workers.dev` URL (the `VITE_API_BASE_URL` repo
variable), because the `wear-run.help` zone's **Bot Fight Mode** (protecting the
separate live commercial site) challenges automated requests to
`cms.wear-run.help` and — unlike Super Bot Fight Mode — it cannot be exempted
per-hostname. Media is served from `media.wear-run.help` (done). Visitors only
ever see `viewer.wear-run.help`; the workers.dev URL is internal.

**Target end state.** API served from `cms.wear-run.help` (Bot Fight Mode
resolved via Pro/Super Bot Fight Mode), media served direct from R2 at
`media.wear-run.help` (done), and the workers.dev URL retired.

Do this as one coordinated cutover — **in this order**, so live media/API never
break mid-flight (each config flip is a one-liner already commented in
`apps/cms/wrangler.jsonc`):

1. **Resolve Bot Fight Mode for the API host.** In the zone → *Security → Bots*,
   turn on **Super Bot Fight Mode**, then *Security → WAF → Custom rules* add a
   **Skip** rule (skip Super Bot Fight Mode) for
   `http.host eq "cms.wear-run.help"`. Verify a plain `curl -fsS
   https://cms.wear-run.help/api/health` returns `{"ok":true}` with no challenge.
2. ✅ **Connect the media domain — DONE (2026-07-22).** R2 →
   `run-apparel-viewer-media` → custom domain `media.wear-run.help` (Active),
   Cache Rule `viewer-media-30d-edge-cache` (Edge TTL 30 days, ignore origin
   cache-control), bucket CORS policy for the viewer origins.
3. **Point the viewer at the custom domain:**
   `gh variable set VITE_API_BASE_URL --body https://cms.wear-run.help`.
4. **Flip the two worker config values** in `apps/cms/wrangler.jsonc`:
   `PUBLIC_MEDIA_BASE_URL` → `"https://media.wear-run.help"`, and once step 3 is
   live, `workers_dev` → `false`. Commit + deploy (the next push/merge).
   ✅ **Both done — media 2026-08-xx, `workers_dev` 2026-08-31.** The invariant is
   now enforced by `apps/cms/src/workerConfigs.test.ts`, which asserts that **no**
   Worker sets `workers_dev: true` and carries a negative control proving the
   detector fires. The older version of that test pinned `apps/cms` as an approved
   exception and told you to delete it on cutover; it was inverted instead, because
   deleting it would also delete the guard against the next Worker turning it on.
5. **KEEP the "Exempt CMS API subdomain from bot challenges" custom rule** —
   this supersedes older advice to remove it. It is load-bearing (skips managed
   rules / Browser Integrity Check / Security Level for the cms host, and
   deliberately does *not* skip rate-limiting rules, so the merged
   login-rate-limit keeps firing). With Super Bot Fight Mode on, its "All Super
   Bot Fight Mode Rules" checkbox becomes the step-1 exemption — one rule doing
   both jobs.
6. **Verify:** the CSP already allows `*.wear-run.help`, so no viewer change is
   needed. Check `curl` on the API + a `media.wear-run.help/...` URL (long
   `cache-control`), then load `wear-run.com/products/rxps/wine`; run the QA
   checklist. Roll back by reverting step 4 and re-pointing `VITE_API_BASE_URL`
   at the workers.dev URL if anything regresses.

The admin panel is reachable at `cms.wear-run.help/admin` throughout (a real
browser solves any challenge automatically).

## Viewer: rolling back a deploy

The viewer is a **Worker with Static Assets** (`run-apparel-viewer-site`,
`apps/viewer/wrangler.jsonc`) and nothing else. It draws the garment pages at
`wear-run.com/products/<product>/<colour>` (since 2026-09-28); `viewer.wear-run.help`
only forwards there (301), for the printed QR tags.

**To undo a bad viewer deploy** (Cloudflare's Workers rollback docs, read 2026-10-23):

1. Dashboard → **Workers & Pages** → `run-apparel-viewer-site` → **Deployments** → the
   three dots on the last good version → **Rollback**. Or from a checkout:
   `npx --yes pnpm@12.15.0 --filter @run-apparel/viewer exec wrangler rollback` (the version
   before the latest), or `… wrangler rollback <version-id> --message "why"`.
2. Any of the 100 most recent versions can be restored; the rollback is live at once on
   every route and domain. It does not change bindings or data.
3. Then fix forward on a branch: the next merge to `main` deploys over the rollback.
4. Check the result the usual way: `wear-run.com/products/rxps/wine` on a phone, and
   `/check-live`.

### History: the Pages → Worker cutover (2026-07-22)

The viewer moved from Cloudflare **Pages** to the Worker on 2026-07-22, and the
`run-apparel-viewer` Pages project was **deleted** that day. Two CI steps behind
`VIEWER_DEPLOY_TARGET=pages` were kept as a "rollback to Pages" until **2026-10-23**, when
they were removed (owner decision): the project they would recreate was gone, the garment
pages had moved to `wear-run.com/products/…` on this Worker, and a Pages build would have
served neither — nor the per-garment link previews, which need the Worker's script.

Notes learned during the cutover, still true:

- SPA fallback comes from `not_found_handling: "single-page-application"` in
  `apps/viewer/wrangler.jsonc`. A Pages-style `_redirects` file
  (`/* /index.html 200`) is **rejected** by Workers Static Assets as an
  infinite-loop rule (code 100324); the repository's copy and the CI step that
  deleted its built copy were removed on 2026-10-24. `dist/_headers` (CSP +
  immutable caching) is honoured natively.
- A Worker custom domain refuses a hostname that already has DNS records
  ("externally managed DNS records"): the old proxied CNAME
  `viewer → run-apparel-viewer.pages.dev` had to be **deleted in DNS → Records
  first**, then the domain added to the worker (brief downtime between the two
  steps; the worker then manages its own record).
- Immediately after deploy/domain changes, expect a few minutes of DNS/route
  propagation (transient 404s or stale resolution) before judging health.

The `VIEWER_DEPLOY_TARGET` repository variable did nothing after that and was deleted on
2026-10-24 (owner's decision; its value was `worker`). Nothing reads it: only this note, the
history in `docs/HARDENING-LOG.md` and a comment in `ci.yml` still name it.

## Earlier releases' files (a page opened before a deploy)

A page a visitor opened before a deploy keeps asking for the script and style files its own
release named. Since the change that added `scripts/keep-earlier-files.mjs` (23 Nov 2026), each
release also carries the hashed files of the releases before it:

| Build | Files | Its list |
|---|---|---|
| Viewer (`run-apparel-viewer-site`) | `/assets/…` | `/assets/release-files.json` |
| Website, site-only build | `/_next/static/…` | `/_next/static/release-files.site-only.json` |
| Website, whole build | `/_next/static/…` | `/_next/static/release-files.whole.json` |

A file stays for 7 days after the last release that used it, up to 20 MiB of kept files per build.
In each list, `lastLive: null` marks the release's own files and a date marks a kept one.

**Reading a deploy.** The keep steps print one line each, for example `… 31 files of this release,
12 earlier files kept …`. A `::warning::not kept:` line names a file the live site did not answer
with its own type and size; it is left out and the release goes on. The step "Post-deploy check
that earlier releases' files still answer" asks the live site for every kept file afterwards.
Since 24 Nov 2026 that step fails the run when a live list does not name the new release or a kept
file does not answer (it was a warning for its first two deploys, both clean). The site is already
live by then and nothing is rolled back: it is the last post-deploy step, so the search-engine
ping and the regions' warm-up have run. Read which file it names, then decide with the owner
whether to deploy again; a failed deploy is never re-run without the owner's yes.

**What it does not cover.**
- For the few seconds a deploy takes to reach every Cloudflare location, a NEW page's file
  request can reach a location still on the old version (Cloudflare, "Version skew and static
  assets", last updated 12 Nov 2026). Garment pages mend themselves: the next section.
- A rollback restores an older version with its own file set: files of releases newer than it
  are not in it.
- With KV `front-door` = `full` or `off` the site-only build's list is not reachable from outside,
  so that build keeps nothing until the switch is back.

**To stop it:** remove the keep step from `.github/workflows/ci.yml` and the
`keep-earlier-files.mjs` call from the two `upload` scripts in `apps/cms/package.json`. The next
release then carries only its own files.

### A garment page opened while a deploy is spreading

**What happened.** On 23 Dec 2026 a release switched versions from 23:48:23 to 23:48:34 PKT (run
51408235018), and three openings of the live site between 23:48:23 and 23:48:40 had no 3D after two
minutes; two of them reported their script answered as `text/html`. The new page asked for its
script, a location still on the old version did not have it, and the viewer answers any missing
`/assets/` file with the page's HTML, status 200, marked `max-age=31536000, immutable`.

**What the visitor had** (the live page with that answer planted, 24 Dec): the first screen the
Worker draws, so the photo, the text and the Ask, WhatsApp and Email links. No 3D, and colour dots
that do nothing. When the Worker had no data in time, only "PREPARING…". And the browser keeps the
bad answer: on a test copy giving it once, Chrome was still broken after a reload and in a new tab,
Safari's engine after a reload; Firefox recovered on a reload.

**What the page does since then.** When its script fails, it asks for its own script files again
past the browser's cache, at once and then after 4, 8, 16 s and so on, and reloads when all of them
are scripts. Three reloads at most in a tab, and none within 10 seconds of a tap, or of a page change
the browser announces (an iPhone may not). Offline, it never reloads. It is the first inline script in `apps/viewer/index.html`; the test is
`apps/viewer/e2e/release-gap.spec.ts`. With a gap of 10 seconds on the test copy, which caches as a
visitor's browser does, Chromium, WebKit and Firefox each recovered after 12 seconds with one reload.

**What did not work, so nobody tries it again** (24 Dec 2026).
- A plain reload: in Chrome it finds the kept copy (still broken after four page loads).
- Asking for the script under another address (`?retry`): six later pieces, the footer among them,
  import the main script by its exact name, so the app would start twice.
- `not_found_handling: "none"` in `apps/viewer/wrangler.jsonc`: in Cloudflare's local runtime a
  missing file then answers 404 and still carries `max-age=31536000, immutable`, from `_headers`.

A Cloudflare rule marking such answers `no-store` was offered and turned down (owner, 24 Dec 2026):
the page no longer needs it. Not covered: a background piece asked for in the same seconds.

## Link previews — what a shared link looks like

Paste `https://wear-run.com/products/rxps/wine` into WhatsApp, email or LinkedIn
and the recipient sees a card: the garment's own picture, "R-XPS X-MILO PRO
SKIN-SUIT — Claret Red" (read live 2026-10-24), and its fabric and fit. Every colourway gets its
own card.

**How it works, in one line:** link crawlers do not run JavaScript, so the viewer
worker rewrites the `<head>` for them before the page is sent.

### Adding a garment — the one command

After a new garment's posters have been rendered to `output/posters/`:

```bash
pnpm og:cards n002
```

It draws `output/posters/n002-*-poster.webp` into 1200x630 cards at
`apps/viewer/public/og/n002/<colour>.jpg` and updates
`apps/viewer/worker/og-cards.ts`. **Commit both.** Once the garment is live and its renders are
uploaded, `pnpm og:cards --from-site n002` redraws them from the renders. The product slug must match
the CMS slug exactly — that is the key the worker looks the card up by, and a
mismatch shows up as "the preview is right but the picture is the poster".

**If you skip this step nothing breaks.** The worker falls back to the
colourway's own poster from the CMS, so the card still shows the right garment in
the right colour — just as a WebP, which LinkedIn and iMessage do not render.
Slack, X, Facebook, Discord and Telegram do. So: skipping it costs you the two
channels you are most likely to send a link on.

### Checking it

One garment:

```bash
node scripts/smoke-viewer-preview.mjs https://wear-run.com/products rxps wine
```

All of them — this is what CI runs after every deploy, since 2026-09-04:

```bash
node scripts/smoke-live-previews.mjs https://wear-run.com/products
```

Either asserts the card names the garment, that `og:url`/`canonical` are
per-colourway, that the picture really fetches, **and** — the negative control —
that a plain browser request is *not* rewritten.

⚠️ **Until 2026-09-04 CI ran only the first form**, which reads `DEFAULT_PRODUCT`
and so checked exactly one garment out of eleven. Nine products were published
that day with 45 preview cards between them; they were verified by hand once and
by nothing after. The runner costs 9.5 s for all eleven, measured — a preview card
is 38 KB and the crawler path is 0.68 s cold, 0.03 s warm.

A **403 or 429 exits 0 as inconclusive**, deliberately: it asks for a page with a
crawler user-agent from a datacenter IP, which is the most challengeable request
shape there is, and a bot rule must never read as "the previews are broken".

⚠️ **It retries, and the reason is worth knowing.** `wrangler deploy` returns when
Cloudflare has accepted the upload, not when every colo is serving the new
version. The very first CI run of this check ran about a second after the deploy
step, read the *previous* version, and reported all five assertions failing in
convincing detail — while the same URL checked by hand minutes later passed every
one. Six attempts, ten seconds apart. If you add another post-deploy check
against the viewer, give it the same treatment.

### The website pages' own pictures (polish X14, 2026-10-05)

A website page (not a garment page) shares its page type's own 1200x630 JPEG from
`apps/cms/public/share/`: the home page, /products (four garments, one per family), /contact (the
showroom), each category page (four of its garments), the guides index and each guide (its title).
Privacy and terms share the home page's. Until then all 17 shared `og-default.png`, made before the
domain move and still showing `wear-run.help`; it stays in `public/`, unchanged, for links already
shared.

The words and pictures are listed in `apps/cms/src/lib/shareImages.ts`, which takes them from the
pages. After a page's label or headline changes, remake the files and look at every one before
committing:

```bash
tools/asset-pipeline/node_modules/.bin/tsx apps/cms/scripts/gen-share-images.mjs --force
```

`apps/cms/src/lib/shareImages.test.ts` fails when a file is missing, is not 1200x630, is over
300 KB, or no longer carries its page's words. A platform keeps a card it has already fetched for a
while, so a remade picture can take days to show on a link shared before.

### What a search robot reads on a garment page (since 2026-09-30)

A robot's copy of a garment page also carries the garment's own words in its body, not
only in its head. Measured live on 2026-09-30, fetching `/products/rxps/wine` as Googlebot:
a complete head, and a body with no heading, no picture and no sentence, because every
visible word is drawn by JavaScript. Google runs JavaScript late, Bing runs little, and the
AI answer engines that `robots.txt` invites run none.

So the Worker appends a plain block inside `#root`: the family and code, the name as the
page's one `<h1>`, the colour, the picture, the owner's description, the specification
lines and a link to every colour's page (`buildCrawlerBody` in
`apps/viewer/worker/preview.ts`). It holds only what the loaded page itself shows; serving
a robot words a visitor never sees is cloaking. The app replaces the block the moment it
starts, so a robot that does run JavaScript still ends with one heading.

The same day, for robots only: **a garment that does not exist answers 404.** A person
still gets the branded page with a 200, because a person's request must never wait on the
CMS. A robot's request already waits on it, so the answer is free (`isMissingGarment` in
`apps/viewer/worker/notFound.ts`). Only the CMS's own 404 counts; a timeout or a 5xx keeps
the old behaviour, so an outage can never tell Google a live garment is gone.
`scripts/smoke-viewer-preview.mjs` checks both after every deploy.

### The page title, and the garment type behind it (since 2026-09-30)

Every live product name is a brand name ("MINECUT MOTION"), so until this day no garment
page's title said what the garment is. Each product now has an optional **Garment type (for
Google)** box in the CMS (`garmentType` in `apps/cms/src/collections/Products.ts`), and the
title reads `NAME — Garment Type, Colour | RUN APPAREL`. When that is longer than a search
result shows, the brand is dropped first. Still too long: the main colour's page (the one in the
sitemap) drops its colour, and every other colour's page drops the type and keeps its colour, so
each colour page keeps a title of its own (owner, 15 Nov 2026). A garment with an empty box keeps the
code-led title it had.

One function builds it, `garmentPageTitle` in `packages/shared/src/pageTitle.ts`, and both
writers call it: the Worker for the HTML a robot first receives, and `apps/viewer/src/App.tsx`
for `document.title`. They must agree because Google reads the title after running the
page. A shared link's title (`og:title`) is separate and still leads with the product code.

The 40 owner-approved types are written by a script, once, after the deploy that adds the box:

```bash
node scripts/apply-garment-types.mjs --production
```

That is a dry run; it prints what it would write and needs no key. With `--apply` and
`CMS_API_KEY` exported it writes each type into an EMPTY box only, reads every write back,
and corrects the one misspelled name (R-SRS, RAGNAL to RAGLAN). A box the owner has typed
in is left alone. Run before the deploy, every write is accepted and stored nowhere (Payload
drops a field it does not know), which the read-back reports as "not stored".

### The whole-site search check (`scripts/seo-crawl.mjs`)

```bash
node scripts/seo-crawl.mjs
```

Reads the live sitemap, fetches every page as a search robot and reports what a search
engine would find wrong: a missing or duplicate title, a missing description, no `<h1>` or
more than one, a canonical pointing elsewhere, a `noindex` on a page the sitemap offers, an
image with no alt text. It groups by rule, so 200 pages failing one way read as one
problem. Read-only, four requests at a time, about a minute for 205 pages. It stands in for
a desktop crawler, by the owner's choice; the rules and a planted defect for each are in
`scripts/seo-page-rules.mjs` and `apps/cms/src/seoPageRules.test.ts`. Its first run found
exactly one thing: 200 garment pages with no heading for a robot.

### The buyer pages (since 2026-09-30)

A buyer page is a page for one product family, written for the words a buyer searches.
There are six: `/custom-teamwear-manufacturer`, `/custom-activewear-manufacturer` (the
Sportswear family; "activewear" so it does not compete with the home page's title),
`/custom-outerwear-manufacturer`, `/private-label-casual-wear-manufacturer`,
`/custom-sports-accessories-manufacturer` and `/custom-soccer-ball-manufacturer`, the one page
for a product line inside a family (`productLine` in `familyPages.ts`). The owner approves every page's words before it is
built; nothing on one may state a fact the home page does not, except a sentence taken word for word from
/about, /inside-the-factory or a case study (owner, 2026-12-04). Each page's words have a Russian twin in
`familyPages.ru.ts`, which `apps/cms/src/ruParity.test.ts` holds to the same questions, lines and figures.

To add one, after the owner has approved its text:

1. Add its words to `apps/cms/src/lib/familyPages.ts`.
2. Add its address to `FAMILY_PAGE_SOURCES` in `apps/cms/publicViewerHeaders.mjs`. That gives
   it its security policy and its redirect from the admin host.
3. Copy the folder `apps/cms/src/app/(frontend)/custom-teamwear-manufacturer` under the new
   address and change `PATH` in its `page.tsx`.
4. Add the address to `apps/cms/e2e/csp-nonce-edge.mjs`, and its heading to the `PAGES`
   list in `apps/cms/e2e/pages.spec.ts`. The other browser tests read
   `FAMILY_PAGE_SOURCES` and follow step 2 on their own.

The sitemap, `/llms.txt` and the home page's family card follow step 1 on their own.
`apps/cms/src/lib/familyPages.test.ts` fails when steps 1 to 3 disagree. The address may not
start with `/products/`: the viewer Worker answers everything there.

**The buyer guides** work the same way, one level simpler: the words are in
`apps/cms/src/lib/guides.ts`, the addresses in `GUIDE_PAGE_SOURCES` in
`apps/cms/publicViewerHeaders.mjs`, one folder each under
`apps/cms/src/app/(frontend)/guides`, and `apps/cms/src/lib/guides.test.ts` fails when
the three disagree. The footer's "Guides" link opens their index at `/guides`. A guide may
only state what the site already states; a topic with no facts on the site (shipping and
duties, today) waits for the owner. The printing, fabrics and packaging guides state facts
the owner gave on 2026-09-30; the comment above them in `guides.ts` records which.

`scripts/public-security-probe.mjs` checks the live site, so add a new page to it only
AFTER the page is live. Added before, the daily check fails until the deploy finishes.
The four buyer pages, the guides index and all nine guides are in it (2026-10-24), and
`apps/cms/src/publicSecurityProbe.test.ts` fails when a fixed page in `PUBLIC_PAGE_SOURCES`
(`apps/cms/publicViewerHeaders.mjs`) is missing from it: the cost and country guides went
unprobed for sixteen days because the test's own lists were copied from the probe.

### The company pages, FAQ and glossary (since 2026-10-07)

The policies hub, seven policy pages, careers and community work like the buyer pages,
one level of test deeper. The words are in `apps/cms/src/lib/policies.ts` and
`apps/cms/src/lib/companyPages.ts` (the owner approved every word on 2026-10-07; the
anti-harassment policy is deliberately absent until its complaints committee exists), the
addresses in `POLICY_PAGE_SOURCES` and `COMPANY_PAGE_SOURCES` in
`apps/cms/publicViewerHeaders.mjs`, one route folder each under
`apps/cms/src/app/(frontend)/`, and `apps/cms/src/lib/policies.test.ts`,
`companyPages.test.ts` and `newPagesWiring.test.ts` fail when any of the registrations
disagree: the security-policy list, the admin-host redirects (`siteHostRules.mjs`), the
sitemap (`src/lib/searchVisibility.ts`), `/llms.txt` (`src/lib/llmsTxt.ts`), the edge
script's page list (`apps/cms/e2e/csp-nonce-edge.mjs`), and the route folder itself. A
share card per page is drawn by `apps/cms/scripts/gen-share-images.mjs` from
`src/lib/shareImages.ts` into `apps/cms/public/share/` — run it with
`tools/asset-pipeline/node_modules/.bin/tsx apps/cms/scripts/gen-share-images.mjs --force`
and LOOK at the result. After any routing or header change:
`npx --yes pnpm@12.15.0 --filter @run-apparel/cms exec opennextjs-cloudflare build`, then
`test:routes` and `test:built-config`. The careers "How to apply" line names the
applications inbox, `APPLICATIONS_TO` in `apps/cms/src/lib/application.ts` (since Phase 2,
next section) — never type an address into `companyPages.ts` (`companyPages.test.ts`
refuses one). The footer's "Company" group lives in
`packages/shared/src/siteFooter.ts` (`SITE_FOOTER_COMPANY`, live links only) and must be
drawn in BOTH `apps/cms/src/components/site/SiteFooter.tsx` and
`apps/viewer/src/components/Footer.tsx` in the same change, or both aria-snapshot suites
fail. The "Learn" group (Guides, FAQ, Glossary, Journal) is `SITE_FOOTER_LEARN` in the same
file; "Company" also carries Case studies and Press.

**The FAQ, the glossary and the press page.** The answers are in `apps/cms/src/lib/faqs.ts`
(five topics; "Working with us" since 2026-10-07), the terms in `apps/cms/src/lib/glossary.ts`,
and the press page's facts and downloads in `apps/cms/src/lib/press.ts`, with its headings in
`PRESS_PAGE` (`companyPages.ts`). The owner approved every word on 2026-10-07. Two tests refuse
words nobody approved: `faqs.test.ts` lets an answer carry only a number the site already
states (`FACTS`, `LEAD_TIME`, the guides) or one of `OWNER_FIGURES` (the owner's own answers),
and `glossary.test.ts` holds each term to `APPROVED_AS_WRITTEN`. The press page offers every
photo in `apps/cms/src/lib/factoryPhotos.ts` for download, on the owner's word that the people
in them agreed to press use, so a new photo showing a person needs that consent before it is
added there. Journalists write to press@wear-run.com (`PRESS_EMAIL`, an alias on the owner's
mailbox; media@ until 2026-10-11); the page's "News" band appears only once a Journal post in the "Company news" topic
is published.

**The privacy page's "When we write to you first" (`/privacy#outreach`).** It describes the
owner's own emails to businesses that have not written first: the sources, the services that
handle the addresses, two years' keep and the do-not-contact list. Every sentence is the
owner's (DECISIONS-BETA-WEBSITE, D33). Data requests go to privacy@wear-run.com
(`PRIVACY_EMAIL` in `apps/cms/src/app/(frontend)/privacy/page.tsx`); `inquiry@`, the Site
Settings email (partner@ until 2026-10-11), is the buyers' address everywhere else. The section names each service, so changing a service means
changing these words, with the owner's approval; `apps/cms/e2e/privacy.spec.ts` holds its place, its anchor and the right-to-object
paragraph word for word.

**The about and factory pages (since 2026-10-09).** `/about` and `/inside-the-factory` are company
pages too: their words are in `apps/cms/src/lib/aboutPages.ts` (the owner approved every word on
2026-10-09, and /about's again on 2026-12-24, D66; the numbers are `companyFacts.ts` constants), they join `COMPANY_PATHS` through `ABOUT_FACTORY_PATHS`, and so every registration
above covers them. `/factory` forwards to `/inside-the-factory` on the site's host, exact path only
(`apps/cms/siteHostRules.mjs`), because the factory photos really live at `/factory/<file>.webp`;
`apps/cms/src/hostRulesManifest.test.ts` proves it on the BUILT manifest. Four things are their own:
- **No mission quote (since 2026-11-28).** /about's mission sentence was the owner's, word for word,
  inside `<blockquote data-quote>`, and the readability test (`apps/cms/e2e/legibility.spec.ts`) and
  the buzzword check (`apps/cms/e2e/copy.spec.ts`) skipped it (owner, 2026-10-09). The owner took it
  off the page on 2026-11-28, and both skips went with it: every sentence on /about is held to them.
- **The photo viewer.** Each gallery photo on the factory page is a plain link to its largest
  file, and `apps/cms/src/components/site/FactoryPhotoViewer.tsx` (base-ui's Dialog, as the
  garment pages' HD picture) opens it full screen once scripts run. It uses base-ui's own page
  lock, not `holdPage` as well: the smooth scroll already reads that lock (`pageHeld`), and a
  second lock can leave the page held after closing. `apps/cms/e2e/aboutFactory.spec.ts` proves
  the trap, the hidden page and the still page, in three engines.
- **The preloader.** `/about` opens on a counter from 1889 to this year only for a visitor arriving
  from OUTSIDE the site (a search, another site, a typed address) — never on a reload, from the
  site's own pages, under reduced motion or automation, or without JavaScript — and it stores
  nothing (`apps/cms/src/lib/preloader.ts`; owner, 2026-10-09, because the privacy page promises a
  plain visit stores nothing and `apps/cms/e2e/headers.spec.ts` holds it). It is the FIRST thing
  cut if a speed check fails. Its inline script needs the edge nonce:
  `node e2e/csp-nonce-edge.mjs` covers `/about`.
- **/about's pictures.** The build script writes them all, the garments of "What we make" included, which
  it takes from the live site's own studio pictures. To remake one:
  `node scripts/build-factory-photos.mjs "<folder with the originals>" works-front-wide make-teamwear`.
  Each has an AVIF twin the page offers first (`ABOUT_AVIF`), and `aboutScroll.spec.ts` fails on one that
  is stretched while a wider file exists.
- **The motion.** Every scroll effect on the factory page is CSS behind the site's guards, in
  `apps/cms/src/app/(frontend)/about-factory.css` — their own sheet, imported by the two
  `page.tsx` files only, because added to `site.css` they made the build split the site's one
  stylesheet in two on every page (D35, D36). DESIGN.md §5, "The factory page moves with
  the scroll", has the patterns; /about holds nothing still since 24 Dec 2026. Firefox, reduced motion, print and a screen under 700px tall get
  the still layouts. `aboutFactory.spec.ts` is in WebKit's
  file list in `apps/cms/playwright.config.ts`, because the sticky sections and scroll timelines
  are where engines differ.

🟡 **A footer picture taken locally must show the real footer.** On 2026-10-07 the owner approved
a picture of the new group that had no Capacity, Standards or Elsewhere blocks: `next start`
without `PAYLOAD_LOCAL_D1=1` cannot reach the local D1, so every read falls back to defaults
(`apps/cms/e2e/serve.mjs` says so), and those blocks render nothing while blank. With the real
facts, the layout differed, and only `apps/viewer/e2e/siteFooter.spec.ts` showed it. So, before a
footer picture: migrate and seed the local D1 (`migrate`, then `seed:cms`, as CI's `e2e-shard`
does), sign in to the local CMS admin (`/admin/globals/site-settings`) and enter the owner's
footer facts from `FOOTER_FACTS` in `scripts/apply-footer-facts.mjs` (the same values the live
site has; API keys can no longer write Site Settings since 12 Dec 2026), and start `next start`
with `PAYLOAD_LOCAL_D1=1`. The CMS browser suite needs the seed too: without it,
`apps/cms/e2e/footer.spec.ts` gets a 404 for `/api/public/viewer/n001/wine`.

### Job applications from the careers form (since 2026-10-07)

The form under "How to apply" on `/careers` posts to
`apps/cms/src/app/(frontend)/careers/submit/route.ts`, which works like the contact form's
route: the honeypot is thanked and dropped, the words are checked
(`apps/cms/src/lib/application.ts`), the CV is checked by its bytes against
`APPLICATION_FILE_KINDS` (`apps/cms/src/lib/applicationFileTypes.ts`: PDF, Word, JPG or PNG,
up to 10 MB, one file), and the per-address limit has its own counters
(`apps/cms/src/lib/applicationRate.ts`). Then it **stores first and emails second**: the
application is a row in **Buyers and applicants → Job applications** and the CV a row in **Application
files**, kept in the private inquiry bucket under the `careers` prefix with no public address
— only a signed-in person can download one. Only then does Resend send the notification to
`APPLICATIONS_TO` (`hr@wear-run.com`, fixed in code by the owner's choice; changing it is a
code change and a deploy). A failed email is written on the row (`notified`, `notifyError`)
and never loses the application. The page's address carries codes only (`sent=1`,
`error=…`), never a typed value.

**Deleting old applications — the owner, once a month.** The privacy notice promises 12
months (`/privacy#job-applications`). Each row's **Delete after** date is set once, when it
arrives, and a later status change never moves it (`setDeleteAfter` in
`apps/cms/src/collections/JobApplications.ts`). Once a month, open Job applications, sort by
Delete after, select every row whose date has passed, and delete them: the CV is deleted with
its application. Only an admin can delete. **Claude never deletes an application**; it may
list the overdue ones for the owner to click.

The tables come from a hand-written migration,
`apps/cms/src/migrations/20261007_140000_job_applications.ts`: `migrate:create` stops at an
interactive prompt (the last JSON snapshot is from 2026-07-29), so its columns were copied
from `payload generate:db-schema`, and `apps/cms/src/migrationReplay/replay.test.ts` replays
it up and down. Its `down` rebuilds `payload_locked_documents_rels` first, as every migration
here does.

**After the deploy that ships it:** the owner sends one test application and confirms it
reaches hr@wear-run.com, then deletes that test row.

### The Journal and case studies (since 2026-10-07)

Unlike every other page on the site, these are written in the CMS: **Website → Journal
posts**, **Case studies** and **Authors** (`apps/cms/src/collections/JournalPosts.ts`,
`CaseStudies.ts`, `Authors.ts`). The hub words, the five topics and the "Read more" choices
are code (`apps/cms/src/lib/journal.ts`, `apps/cms/src/lib/caseStudies.ts`).

**Writing and publishing a post — the owner or an editor.** Open Journal posts → Create new.
Fill the title, the address (`slug`: lowercase words joined by hyphens), the description, the
topic, the hero picture, the share picture (at least 1200 × 630; a smaller one is refused) and
the body, and choose at least one buyer guide and one "What we make" page under Read more.
Leave Author empty to show RUN APPAREL; name a person only after their signed consent form is
on file (Authors refuses to save without the tick). If AI helped draft it, tick "Drafted with
AI help" and name who checked it. **Save draft** as often as needed: a draft is never shown,
its address answers 404 to anyone signed out. **Publish** puts it live within about a minute.
Once published, its address can never change (`lockPublishedSlug` in
`apps/cms/src/lib/journalHooks.ts`), because shared links would break. Case studies work the
same way; the client's name or words are shown only with the "client agreed" tick, and the
CMS refuses to save a shown name or a quote without it.

**What shows from the start, and what switches on by itself.** The owner chose to show both
hubs straight away (2026-10-07): with nothing published, `/journal` and `/case-studies` answer
200 with their hub words, are indexable, and are listed in the sitemap and `/llms.txt`
(`sitemapFor` in `apps/cms/src/lib/searchVisibility.ts`, `buildLlmsTxt` in
`apps/cms/src/lib/llmsTxt.ts`, a static file). Each published entry adds its own page to the
sitemap, and the Journal's feed link appears with the first post. A publish changes the page's date in the
sitemap, and within the hour `.github/workflows/indexnow-cms.yml` tells IndexNow (below, "Bing
hears when a garment changes").

**Drafts stay private in two places.** The collections' `read` lets an anonymous REST reader
see published rows only, and the site's own readers (`apps/cms/src/lib/journalPublic.ts`,
`caseStudyPublic.ts`) ask for published rows and refuse anything else, because Payload's local
API skips access control. `apps/cms/e2e/journal.spec.ts` writes a published and a draft post
and checks both.

**Deleting a picture a post uses.** `scripts/find-orphan-media.mjs` counts the pictures these
collections use (`CONTENT_REFERENCES`, `CONTENT_RICH_TEXT`), drafts included, so it never lists
one as unused. The Media library's own delete guard still checks published garments only:
delete a post's picture from the post, not from Media.

The tables come from `apps/cms/src/migrations/20261007_160000_journal_case_studies.ts`,
hand-written from `payload generate:db-schema` like the job applications' migration.

### Findability: robots, the sitemap, bylines and labels (since 2026-10-08)

From the 8 October findability audit (kept privately). Each part has a test that fails the way
the site would.

**Which robots get a garment page's plain copy.** The list is `CRAWLER` in
`apps/viewer/worker/crawlerAgents.ts`. Until that day it matched "bot", "crawler" and "spider",
so the AI helpers that fetch a page because a person asked (Claude-User, Perplexity-User,
ChatGPT-User and others whose names hold none of those words) got the 16-word loading shell. To
add a robot, add its name to `AI_CRAWLER_UAS` in `apps/cms/htmlLimitedBots.mjs`;
`apps/cms/src/viewerCrawlerAgents.test.ts` fails until `CRAWLER` matches it too. Take a name only
from the vendor's own page: the owner chose to wait for DeepSeek and xAI to publish theirs.

**The sitemap lists each garment once.** `sitemapFor` in `apps/cms/src/lib/searchVisibility.ts`
lists a garment at its default colour (`defaultColourSlug`, else the first colour row) with a
picture of every colour, not one entry per colour: Google had left 208 colour pages "Discovered –
currently not indexed". Every colour page still answers, names itself as canonical and is linked
from `/products` and from its garment's other colours, so none is orphaned. A website page's
`lastmod` is its byline date (next paragraph), never the build time.

**Bylines and "Last updated" dates.** Guides, policies and careers say who wrote them and when
their words last changed: `apps/cms/src/lib/bylines.ts`, drawn by
`apps/cms/src/components/site/Byline.tsx`. The dates were measured, not remembered.
`apps/cms/src/lib/bylines.test.ts` keeps a fingerprint of each page's words, so after any change
to a guide's or policy's text it fails and prints the new fingerprint. Then set that page's
`changed.on` to the time the change goes live (with `+05:00`) and paste the new fingerprint; a
policy's `lastReviewed` must be the same day. Never update the fingerprint alone: the date is
what readers and Google see.

**What the labels tell Google.**

- A garment page carries NO product label (decision D38, 11 Oct 2026). Without a price Google could
  show no rich result for it, and Search Console reported errors on every garment. It keeps its
  breadcrumbs (`buildBreadcrumbJsonLd` in `apps/viewer/worker/preview.ts`). If Search Console's
  "Merchant listings" or "Product snippets" issues come back, something added a product block
  again: read D38 before keeping it. Never a price (D10).
- The site name is `SITE_NAME` (`apps/cms/src/lib/seo.ts`); the legal name `LEGAL_NAME` is in
  `apps/cms/src/lib/companyFacts.ts`, and `apps/cms/src/lib/structuredData.ts` reads both. The
  phone is the CMS's **Settings → WhatsApp number**, the company's ONE number for calls and
  WhatsApp (owner, 26 Oct 2026; a second call line was removed that day).
  `apps/cms/src/singlePhoneNumber.test.ts` fails if another real number appears in the code. The `sameAs` list of profiles is the
  CMS's **Settings → Social links** (the footer's "Elsewhere"), so a profile added there reaches
  Google with no code change. A chat link (wa.me) is not a profile and is left out.

**Test robots do not count as visitors.** Cloudflare's visit counter starts from a small script
that skips automated browsers (`beaconLoader` in `packages/shared/src/analyticsBeacon.ts`). The
garment page's `apps/viewer/index.html` carries the same script typed out, and
`apps/viewer/src/analyticsBeacon.test.ts` fails when the two differ. It must stay a classic
script: Vite moves an inline `type="module"` script out of the page, where
`scripts/beacon-probe.mjs` cannot see the counter.

**The garment page's HTML carries no developer notes.** The viewer build strips HTML comments
from `index.html` (`apps/viewer/scripts/htmlComments.mjs`): 19,603 bytes became 7,664. Nothing in
the Worker uses a comment as a marker; keep it that way.

**Bing hears when a garment, a Journal post or a case study changes.** Since 10 Dec 2026 the CMS
sends nothing itself: from its Worker every IndexNow request got 525 (Sentry CMS-F and CMS-K, 20
events from 21 Nov), Cloudflare's own answer when its secure connection to Microsoft's server does not
complete. Instead `.github/workflows/indexnow-cms.yml` runs hourly and sends every sitemap address
whose date is later than its last successful run (`scripts/ping-indexnow.mjs --since`). A red run
leaves those pages to the next one. To send a stretch again by hand: Actions → "IndexNow for CMS
saves" → Run workflow, with a `since` time. A page taken off the site is not announced; search
engines find its 404 on their next visit.

**The scanner rule.** A Cloudflare custom rule on the wear-run.com zone, "Block secret-file
probes" (Security → WAF → Custom rules, the third rule), refuses paths no real page uses:
`.env`, `/.git`, `/wp-admin`, `phpinfo` and the like, on `wear-run.com`, `www.`, `assets.` and
`media.` only, never the email project's hosts. It matches anywhere in a path, so ⚠️ **never name
a file with `.env` in it**. The 3D lighting file is `/env/studio-soft.hdr` (`ENVIRONMENT_IMAGE` in
`apps/viewer/src/components/stageConfig.ts`, no dot before `env`) and answered 200 on 8 October.

**Two speed findings, so nobody repeats them.** The home headline's font swap had moved the page
(0.153 in Google's mobile test); its stand-in faces are now sized to its words (`.hero-home` in
`apps/cms/src/app/(frontend)/site.css`, checked by `apps/cms/e2e/fontSwap.spec.ts`). A garment
page's 13-second "total blocking time" in Google's test is mostly that test machine having no
graphics chip: measured on the live page with the processor slowed four times, 4,259 ms drawing 3D
in software and 449 ms with a graphics chip. Starting the 3D later only moves that work, and
unpacking the model on helper threads measured no gain, so neither shipped.

### Why only crawlers get the rewrite

Measured 2026-08-08, warm connection, five requests each:

| Request | Time to first byte |
|---|---|
| `viewer.wear-run.help/n001/wine` (static HTML) — measured pre-rename; the path is `rxps` now | 0.106 – 0.155 s |
| `cms /api/health` | 0.428 – 0.657 s |
| `cms /api/public/viewer/n001/wine` — measured pre-rename; the path is `rxps` now | **1.77 – 2.27 s** |

The payload endpoint costs about 1.9 s and is not edge-cached on either host
(`cf-cache-status` came back empty on `cms.wear-run.help` and on the workers.dev
URL alike — a Worker's own response does not pass through the edge cache, so its
`s-maxage=60` buys nothing). Serving that to visitors would turn a QR scan from
~0.11 s into ~2 s. A crawler is fetching precisely because it wants the head, and
allows around 10 s, so it waits and the visitor does not.

⚠️ **That ~1.9 s is a real cost the viewer already pays today**, on the browser's
own fetch of the same endpoint — it is why the loading state is visible on a QR
scan. Unrelated to previews; recorded here because this is where it was measured.

### Two things that will bite whoever changes this

- **An HTMLRewriter selector that matches nothing is a silent no-op.** Delete a
  `<meta>` from `apps/viewer/index.html` and the worker keeps returning 200 while
  quietly ceasing to set that value on every link. `worker/preview.test.ts`
  asserts every rewritten tag still exists in that file — keep it in step.
- **Asset requests never reach the worker**, so `/assets/*` keeps its
  zero-overhead path. Verified by logging every entry to the handler:
  `/assets/index-*.js`, `/og/n001/wine.jpg` and `/` produced no log line;
  `/n001/lime` produced one. Setting `run_worker_first` would undo that.
  (Both `n001` paths are pre-rename; the cards moved to `/og/rxps/…` on
  2026-08-21. The finding is unchanged — only the example URLs are historical.)
- **…and what its absence costs, which this list omitted until 2026-09-07.** A
  request carrying `sec-fetch-mode: navigate` is answered by the asset router, so
  the worker never runs and the per-garment rewrite silently does not happen.
  Measured against the live viewer, same URL and crawler user-agent, one header
  apart: **12,491 bytes with a per-garment `<title>` and 1 JSON-LD block**
  without the header, **11,204 bytes with the generic title and 0 JSON-LD** with
  it. `run_worker_first` is the documented fix and a real trade — it also puts
  the worker in front of every asset request. Both sides are in
  the 2026-09-05 product-page audit (kept privately); the same audit establishes Google had
  never crawled these pages, so the impact so far is nil. Do not read the bullet
  above as an argument on its own.

## Login protection

The admin login locks an account for 10 minutes after 5 failed attempts
(`maxLoginAttempts`/`lockTime` on the Users collection). A Cloudflare rate-limit
rule on `cms.wear-run.help/api/users/login` adds an IP-level edge layer — see
[CLOUDFLARE-SETUP.md](CLOUDFLARE-SETUP.md) §3 for the exact rule.

## Admin accounts & roles

Two roles by design (enforced in `apps/cms/src/access/roles.ts`):

| Role | Value | Can do |
|---|---|---|
| **Admin / Director** | `admin` | Everything: products, colourways, media, **users**, **site settings** |
| **Editor** | `editor` | Products, colourways, media only — never users, roles or settings |

"Director" is the admin role's label, not a separate tier. Editors can read only
their own user record (needed for their session); only admins create/modify users
or change roles.

**Verify / rotate the `admin@wear-run.help` account** (do this on go-live and
periodically):

1. Log in at `https://cms.wear-run.help/admin` → *Users*. Confirm exactly the
   intended people exist and that `admin@wear-run.help` has role **Admin /
   Director**. Delete or downgrade any stray accounts.
2. Rotate its password from the user's *Account* screen (or *Users → edit*). This
   is independent of `PAYLOAD_SECRET` — rotating the secret logs everyone out and
   switches off every API key, but does not change passwords (see "Rotating
   PAYLOAD_SECRET").
3. The production database must **never** contain the local dev seed admin. The
   seed only creates it when `SEED_DEV_ADMIN=1` (local `seed` script) and never
   in production (`apps/cms/src/seed/seed.ts` guards this); confirm no
   known-password dev admin exists in prod.

## Viewer security headers (CSP)

The viewer ships a Content-Security-Policy plus `X-Content-Type-Options: nosniff`
and `Referrer-Policy` via `dist/_headers`, honoured by Workers
Static Assets (Cloudflare Pages is gone since 2026-07-22). `_headers` is **generated** by
`apps/viewer/scripts/gen-headers.mjs` at build time — do not hand-edit
`dist/_headers`. The generator:

- hashes the inline theme `<script>` so `script-src` needs no `'unsafe-inline'`;
- bakes the API origin in from `VITE_API_BASE_URL`, and allows `*.wear-run.help`
  and `media.wear-run.com` (media);
- allows `blob:` in `connect-src` and `worker-src` — the Meshopt decoder builds
  its worker's source as a Blob, and every production GLB is Meshopt-compressed.

**No third-party origin is allowed for decoders.** `www.gstatic.com` used to be
in `connect-src` for model-viewer's built-in Draco and KTX2 locations;
`apps/viewer/scripts/copy-decoders.mjs` now self-hosts all three and `Stage.tsx`
points at the local copies, so it was removed. Adding a codec means adding its
decoder to that script, not re-opening the CSP.

To change what the viewer may load, edit the generator (not the output) and
re-run the build; the webgl e2e spec fails on any CSP violation, so a missing
directive is caught in CI. If a subresource ever breaks in production, widen the
relevant directive there. The CSP is validated against the real 3D-model load in
`apps/viewer/e2e/webgl.spec.ts`.

## The home-directory git footgun (developer note)

`~` (the home directory) is itself a git repo on the original author's machine.
This project has its **own** `.git`, so commands run from inside it are safe —
but never run `git` from `~` or a parent directory, and never `git add -A` there.

## Proving which CLAUDE.md files actually loaded

Added 2026-08-19. The root `CLAUDE.md` states three things about its own loading —
the root file loads at session start and is re-injected after `/compact`, a nested
`CLAUDE.md` loads only when Claude reads a file in its directory, and a trap moved
out of the root can therefore be missing from a compacted session until something
touches that directory. That third one is the price the 2026-08-19 pipeline split
paid, so it is worth being able to check rather than believe.

`.claude/hooks/log-instructions-loaded.mjs` records every load. It is wired to the
`InstructionsLoaded` event in `.claude/settings.json` and writes a tab-separated line
per load to `.claude/instructions-loaded.log` (gitignored — it is a per-machine
measurement, not shared state):

```bash
cat .claude/instructions-loaded.log
```

Each line is `timestamp · load_reason · path · size`. The `load_reason` is the
useful column, and it distinguishes exactly the cases the claims are about:

| `load_reason`      | What it means                                              |
| ------------------ | ---------------------------------------------------------- |
| `session_start`    | loaded at launch — the root file, and user-scope files      |
| `nested_traversal` | a subdirectory `CLAUDE.md`, loaded because a file was read  |
| `path_glob_match`  | a `.claude/rules/` file whose `paths:` glob matched         |
| `include`          | pulled in by an `@path` import                              |
| `compact`          | re-injected after `/compact`                                |

**What to look for.** After a session that has compacted, every path appearing with
`compact` is what actually survived. If a nested file shows up there, this repo's
compaction paragraph in `CLAUDE.md` is wrong and should be corrected — that is the
reason to log it rather than to re-read the docs. If `tools/asset-pipeline/CLAUDE.md`
appears only with `nested_traversal` and never with `compact`, the paragraph is right,
and the root file's one-line index of each nested file (plus the
`recall-nested-instructions.mjs` reminder) is what carries a session across it.

The hook never blocks and never fails a session: the `InstructionsLoaded` exit code is
ignored by design, so it exits 0 on every path, including malformed input. Its cases
are in `.claude/hooks/log-instructions-loaded.test.mjs`, run directly — `.claude/` is
not a workspace package, so `pnpm test` never sees it:

```bash
node .claude/hooks/log-instructions-loaded.test.mjs
```

To stop logging, delete the `InstructionsLoaded` block from `.claude/settings.json`.
