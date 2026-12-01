# Security policy

> **In short.** These are plain words. The full policy below is what counts.
>
> 🔍 Found a way to break in, or a leak? Email **security@wear-run.com** with `SECURITY` in the subject line.
>
> 🚫 **Do not** open a public GitHub issue. Everyone can read those.
>
> 📨 We say "got it" within 3 working days.
>
> 🙏 Please test kindly. No load tests, and do not touch other people's data.

```mermaid
flowchart TB
  A["🔍 You find a security problem"] --> B["✉️ Email security@wear-run.com<br/>subject: SECURITY"]
  B --> C["📨 We reply within 3 working days"]
  C --> D["🛠️ We fix it and thank you"]
```

## Reporting a vulnerability

**Email `security@wear-run.com` with `SECURITY` in the subject line.**

The same address is in `/.well-known/security.txt` (RFC 9116) on every host — owner
decision 2026-09-18, so a researcher sees one address wherever they look. It is security@
since 2026-10-11 (team@ before).
`inquiry@wear-run.com` is the company's public enquiry address, not for security reports.

GitHub's **private vulnerability reporting** works too: on this repository's Security tab,
press **Report a vulnerability**. That form reaches us privately — pick whichever way you
prefer.

Please do **not** open a GitHub issue for a security problem. Issues in this
repository are used by the automated monitors (`uptime.yml`, `heartbeat.yml`,
`diagnostics-digest.yml`) and are visible to everyone with repository access.

Include whatever you have: the URL or endpoint, what you did, what happened, and
anything that would let us reproduce it. A screenshot or a `curl` line is
plenty — a formal write-up is not required.

**What to expect**

| Stage | Target |
|---|---|
| We acknowledge your report | within 3 working days |
| We tell you our assessment and rough timeline | within 10 working days |
| Fix for a critical issue reaches production | within 7 days of assessment |
| Fix for a lower-severity issue | next scheduled release |

This is a single-maintainer project on a $5/month infrastructure budget. Those
targets are honest intentions, not a contractual SLA.

## Scope

**In scope**

- `wear-run.com` — the website, including every garment's 3D page under `/products/`
- `cms.wear-run.help` — the Payload admin and the public read-only API
- `media.wear-run.com` and `media.wear-run.help` — the R2 media domains
- `wear-run.help` and `viewer.wear-run.help` — old addresses that forward to `wear-run.com`
  (printed QR tags still carry them)
- Anything in this repository: the Workers, the shrink container, the asset
  pipeline, and the CI/CD workflows

**Out of scope**

- `https://wear-run.help/catalogue` and `/profile` answering **410**, and
  `https://catalogue.wear-run.com/` or `https://profile.wear-run.com/` answering **404**
  without a valid link (the `.help` pair of these was retired on 2026-12-01). This is [by design](CLAUDE.md): decided 2026-09-11 and live from
  the merge that deploys it, the catalogue and company profile open only from a private
  link whose code is a Worker secret (`infra/apex-404/`). The site itself is
  `wear-run.com`, and the old addresses that printed QR tags carry forward there. None of these is
  an outage or a vulnerability, and neither is guessing a link's words: they keep out
  accidental visitors and search engines by design. Any way to reach a document's pages,
  pictures or PDF **without** its words is in scope.

  ⚠️ This said **522** until 2026-08-31, and "404 for everything but two PDF paths" until
  this change (decided 2026-09-11, live from the merge that deploys it). A 522 is a
  connection failure, not a design; reporting a timeout as intended behaviour would have
  taught a researcher to ignore a real outage.
- Missing security headers on Cloudflare's own challenge pages and error pages,
  which we do not generate.
- Reports produced solely by an automated scanner with no demonstrated impact.
- Denial of service, volumetric testing, or anything that would degrade the
  service for real buyers. **Please do not load-test the public endpoints.**
- Social engineering of RUN APPAREL staff or partners.

## Safe harbour

If you make a good-faith effort to follow this policy — you stay in scope, you
avoid privacy violations and service degradation, and you give us reasonable
time to respond before disclosing — we will not pursue action against you for
your research, and we will credit you if you want to be credited.

## What is already in place

Reported here so you do not spend time re-discovering it:

- **Secret scanning gates every deploy.** `gitleaks` runs in `ci.yml` inside the
  same workflow as the `deploy` job, because `needs:` cannot reference a job in
  another workflow — a separate `security.yml` could only ever fail its own run.
- **Dependency advisories gate every deploy.** `audit-ci` fails CI on any HIGH or
  CRITICAL advisory; the allowlist in `audit-ci.jsonc` carries a written
  justification per entry.
- **A 24-hour dependency cooldown.** `minimumReleaseAge: 1440` in
  `pnpm-workspace.yaml` refuses to resolve any release younger than a day, so a
  compromised package cannot be adopted the moment it is published.
- **Every GitHub Action is locked by GitHub's workflow lockfile.** Each `uses:` names a
full version tag, and `.github/workflows/actions.lock` (generally available 2026-10-28)
pins the exact commit behind it — and behind the actions those actions use, which a bare
SHA pin never covered. Every workflow also declares least-privilege `permissions:`, and
`apps/cms/src/workflowHardening.test.ts` fails the build if a workflow leaves the lock.
(One honest price, accepted 2026-11-07: OpenSSF Scorecard's Pinned-Dependencies check
does not read the lockfile, so it scores the tags as weaker than SHA pins.)
- **Content-Security-Policy** is generated from the built output by
  `apps/viewer/scripts/csp.mjs`, hashed per inline script, and applied to both
  asset-served and Worker-built responses (`worker/securityHeaders.ts`).
  `apps/viewer/scripts/csp.test.ts` pins the two copies together.
- **The marketing site runs only nonced scripts.** `apps/cms/worker.mjs` stamps a fresh
  nonce on every script of every public page, and its `script-src` carries no
  `'unsafe-inline'`. `scripts/public-security-probe.mjs` checks this after every deploy and
  daily.
- **No source maps are deployed.** `ci.yml` asserts `apps/viewer/dist` contains
  zero `.map` files and refuses to deploy otherwise.
- **Admin login locks after 5 failed attempts**, and the public feedback endpoint
  is rate-limited.
- **The shrink container runs as a non-root user** and writes only to a
  per-job temporary directory.

## Handling of personal data

What the website and the garment pages collect, why, and for how long is set out in the
privacy notice, [wear-run.com/privacy](https://wear-run.com/privacy), which is kept current,
so this file does not repeat it. The CMS also holds the staff accounts (email + password hash).

The private catalogue and company profile links are different: opening one records
the day and time, an approximate location, its time zone and the network, the
visitor's device, system, browser and language, the site they came from, how far they
read, the time between their first and last activity that day, and whether they
downloaded the file — in the website's own database, admins only. No IP address and
no cookie are stored. Counting different people uses a code built from the
connection and a secret that is replaced and deleted every day, so it cannot be
traced back to a visitor or linked across days. Records are kept 12 months, then
deleted automatically. See [wear-run.com/privacy](https://wear-run.com/privacy).

A D1 database export contains password hashes and is therefore never committed;
`backups/` is gitignored. See [docs/BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md).
