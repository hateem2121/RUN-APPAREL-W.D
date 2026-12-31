# Backup & Restore

**In plain words:** How we copy the database and files to safety, and how to bring them back.

Everything the viewer depends on lives in **three** Cloudflare resources (a fourth, the
contact form's private files bucket, joined on 2026-09-29), plus the
**master files** — raw CLO exports and the owner's production-ready FIXED GLBs — which
live on the owner's Mac only and have no off-site copy of any kind (owner decision,
2026-09-24; see "The master files" below for the history). The third Cloudflare
resource was missing from this table until 2026-08-31, which is why 71.2 MB of
customer-facing PDFs had no written recovery path. A fourth row, an R2 bucket that
mirrored the master files, existed from 2026-09-02 (audit CI-02 / CI-08) until the
owner retired it 2026-09-24 — see below:

| Resource | What it holds | Backed up by |
|---|---|---|
| **D1** `run-apparel-viewer-db` | all products, colourways, media rows, site settings, users, analytics events | `scripts/backup-d1.mjs` → `backups/d1/*.sql` |
| **R2** `run-apparel-viewer-media` | every uploaded GLB model + poster image | `scripts/backup-r2.mjs` → `backups/r2/<stamp>/media/` |
| **R2** `run-apparel-inquiry-files` (since 2026-09-29) | the files buyers attach to the contact form — customers' own documents; PRIVATE, no public address, kept until their inquiry is deleted | `scripts/backup-r2.mjs` → `backups/r2/<stamp>/inquiry-files/` (weekly, encrypted like the rest) |
| **R2** `run-assets` | the two customer-facing PDFs behind the private catalogue and profile links (71.2 MB); the page pictures under `documents/` are regenerated from them and not backed up | `scripts/backup-r2.mjs` → `backups/r2/<stamp>/apex/` |
| **Owner's Mac only** | the **master files**: raw CLO exports and the FIXED GLBs (the owner's production-ready folder) | **nothing — no off-site copy.** An R2 bucket (`run-apparel-archive`) mirrored these from 2026-09-02 until the owner retired it 2026-09-24; see "The master files" below |

⚠️ **`run-assets` is SHARED with the separate `run-apparel` site**, which can write
to and delete from it. It is not this project's private bucket, and that is the
reason its contents need a backup of their own rather than being assumed safe.
`infra/apex-404/` serves those two objects, as each private link's Download button.

Backups are **gitignored** (a D1 export contains password hashes — never commit it).

## How much can we lose, and how fast can we be back?

Two numbers, in plain terms:

- **RPO — Recovery Point Objective.** How much recent work a restore would throw
  away. "RPO 24h" means you could lose up to a day of edits.
- **RTO — Recovery Time Objective.** How long the site stays broken while you fix it.

| What broke | Tool | RPO (work lost) | RTO (time down) | Confidence |
|---|---|---|---|---|
| Bad migration / bad edit, D1 | Time Travel | **~1 minute** | **~10 min** | Drilled 2026-07-29 — this is the failure that actually happened |
| D1 gone, or damage older than 30 days | nightly SQL dump | **up to 24h** | **~1h** | Drilled 2026-08-05; the drill is what found the restore instructions were wrong |
| Cloudflare account lost | nightly SQL dump (the ENCRYPTED GitHub artifact — needs the owner's backup key) | **up to 24h** | **~1 day** | Estimate — never drilled, and it needs a new account, new domain binding, new secrets and the backup key |
| Media (GLB/posters) deleted from R2 | weekly R2 mirror | **up to 7 days** | **~1h** | Estimate — mirror verified, restore never drilled end to end |
| Bad deploy (code, not data) | rollback | **0** | **~5 min** | See RUNBOOK → "Undoing a bad deploy" |
| Raw CLO export or FIXED GLB lost from the Mac | **nothing** | **all of it** — there is no other copy anywhere | **n/a** — not recoverable through anything this repository controls | An R2 bucket (`run-apparel-archive`) covered this from 2026-09-02 until the owner retired it 2026-09-24 (owner decision: the masters live on the Mac only now, with no off-site copy); restore was never drilled while it existed. Time Machine is not set up as of 2026-09-24. Same outcome as the 2026-08-08 decision to decline an automated backup (RUNBOOK → "Keeping the copy safe"), which the bucket had superseded from 2026-09-02 to 2026-09-24 |

**The weakest row is now the master-files one** — there is no copy at all. The media row
is weaker than the table alone shows: the R2 mirror runs weekly rather than nightly because a full media mirror costs egress
against a $5/month cap, and models change rarely. If a garment is re-shrunk on a
Tuesday and R2 is lost on a Friday, that model is regenerable only if the raw export
is still on the owner's Mac — which is the row below it, and (again, since 2026-09-24)
the one with no backup of its own. Those two rows are linked; do not read either alone.

**RTO here excludes noticing.** Detection is a separate number and it is the
larger one: see RUNBOOK → "Uptime alerts", where the *delivered* median gap
between scheduled checks was measured at ~45 minutes, not the 15 the cron
requests. External UptimeRobot checks run every 5 minutes and are the faster
signal.

### Restore drill log

A backup nobody has restored is a hypothesis. Add a row each time one is run.

| Date | What was drilled | Result |
|---|---|---|
| 2026-07-29 | D1 Time Travel, after the migration that emptied two tables | Worked; became the documented first resort |
| 2026-08-05 | D1 restore from a nightly SQL dump | Worked, **and found the written instructions were wrong** — they were corrected as a result |
| 2026-11-07 | R2 media restore from the ENCRYPTED weekly mirror (2 Nov, `r2-backup-41421287021`, 513.4 MB): owner decrypted with the backup key, all 653 media files restored into a temporary bucket `run-apparel-restore-drill` (then deleted), nothing live written | **Worked.** Backup, live bucket and restored bucket gave the same fingerprint of every key, size and MD5 (653 files, 428,609,896 bytes); a restored model parsed as glTF 2.0 with its colour variants. **Measured RTO for media: ~7 min of machine time** (download 2 m 44 s, restore 3 m 28 s with 8 uploads at once, checks ~1 min) plus the owner finding the key; 16 min 11 s door to door. Found two traps, both now below: the unlock line could print "OK" after age failed, and `r2 bucket info` can report 0 objects for a full bucket |
| 2026-11-07 | D1 restore of that night's dump (`run-private`, 14.9 MB; the same dump as the encrypted artifact, whose unlock the R2 drill had just proven) into a temporary database, then deleted | **Failed as written, then worked.** The runbook's import failed twice on D1 (`no such table: main.users`, then `FOREIGN KEY constraint failed`): the export orders a child before its parent. `scripts/order-d1-dump.mjs` (new) fixed it: 50 tables, 30,360 rows loaded in **46 s**. 48 of 50 tables matched live exactly (products 69, colourways 210, media 653, users 2); the other two were explained to the row: 60 events the run pruned after the dump (90-day rule), and 1 page visit since. Live D1 was read only, 0 rows written |

**Next drill due: 2027-02-07** (quarterly). Worth doing next: the D1 restore from the ENCRYPTED
nightly artifact (`d1-backup-<run>`) end to end; on 2026-11-07 the D1 drill used the R2 copy of the
same dump, because the owner's key had been proven on the R2 mirror that day.

🟡 **This drill cannot be handed to a scheduled workflow, and that is by design.**
Considered and rejected 2026-09-27: the weekly mirror is `r2-mirror.tar.age`, encrypted to
the owner's backup key (below), and only the owner holds the private half. A workflow
that could restore from it would need that private key as a repository secret, in a
public repository, which undoes the reason the artifacts are encrypted at all. A drill
that restores something else (a throwaway key, an unencrypted copy) would not exercise
the path a real restore takes. So it stays a person's job: the owner, on their own
machine, with the key, following "Restoring R2" below.

## ⚠️ What this document does NOT cover

**`run-apparel-db` — the OTHER site's database — is out of scope here.** It lives in
the same Cloudflare account, it is backed up by nothing in this repository, and
**D1 Time Travel is its only recovery path** (30 days, and it cannot recover a
database that has been deleted). It belongs to the commercial site, not to the
viewer.

That is a deliberate boundary, not an oversight (L7-03). Adding it to
`scripts/backup-d1.mjs` would make this repository responsible for restoring a
system it does not own, cannot test a restore of, and whose schema it does not
track — and a backup nobody has ever restored is the thing this document exists to
argue against.

What this repository DOES back up: `run-apparel-viewer-db` (nightly D1 dump,
restore-verified, kept in R2 under `run-private/run-apparel-viewer-db/` **and** as an
age-encrypted GitHub artifact; the pre-deploy snapshot goes to R2 only, under
`run-private/run-apparel-viewer-db/pre-deploy/`), the `run-apparel-viewer-media` bucket, and the
two apex PDFs from `run-assets`.

🟡 **The R2 copies EXPIRE (owner decision, 2026-11-07): nightly dumps after 30 days, pre-deploy
snapshots after 14.** Two R2 lifecycle rules on `run-private` do it: `viewer-db-nightly-30d`
(prefix `run-apparel-viewer-db/`) and `viewer-db-predeploy-14d` (prefix
`run-apparel-viewer-db/pre-deploy/`). Until then nothing expired: the bucket's only rule,
`backup`, covers the other site's `backups/` prefix, so 319 dumps (3.08 GB, back to 2026-09-03)
had piled up, 83% of them pre-deploy snapshots, at ~0.4–0.7 GB a week as each dump reached
14.8 MB. The long recovery window is NOT shortened by this: the 90-day nightly copy is the
encrypted GitHub artifact (DECISION-BACKUP-RETENTION.md), and D1 Time Travel covers any minute of
the last 30 days. What is gone after 14 days is the R2-only pre-deploy snapshot, which that same
window covers. Read the rules: `npx wrangler r2 bucket lifecycle list run-private`; remove one with
`npx wrangler r2 bucket lifecycle remove run-private --id <name>`. **It does NOT back up the master files** — the raw CLO
exports and the FIXED GLBs live on the owner's Mac only, with no off-site copy (owner
decision, 2026-09-24; an R2 bucket held a copy of them from 2026-09-02 until that date,
size-checked nightly rather than mirrored into an artifact — see "The master files" below).

**Never backed up anywhere, by the same kind of owner decision that now covers every
master file:** CLO project files (`.zprj`, 19 GB in Documents/clo plus four in
Documents/3D New Project) stay on local storage only, and so do the 110 older
per-colourway exports in Documents/GLTF FILES (15.8 GB) — recorded 2026-09-02, unchanged
since. The FIXED GLBs folder remains the canonical home of production-ready files.

## Taking a backup

```bash
# production (needs Cloudflare auth: wrangler login, or CLOUDFLARE_API_TOKEN)
node scripts/backup-d1.mjs            # → backups/d1/run-apparel-viewer-db-<timestamp>.sql
node scripts/backup-r2.mjs            # → backups/r2/<timestamp>/{media,inquiry-files,apex}/
node scripts/backup-r2.mjs --apex-only # → just the two customer PDFs (71 MB)

# against the local dev database/bucket instead
node scripts/backup-d1.mjs --local
node scripts/backup-r2.mjs --local
```

A production D1 export that worked also deletes the dumps in `backups/d1/` that are older than 30 days
(owner decision, 2026-12-31: 202 of them held 1.7 GB). Only names the script stamps itself count, so a
dump you name by hand stays until you remove it. The 90-day copy is the GitHub artifact below.

🟡 **A production D1 export briefly takes the live site's database away.** Cloudflare: "A
running export will block other database requests" (D1 import/export docs, read 2026-10-24).
Measured 2026-10-23: the local export started 11:50:14 UTC and was written 11 seconds later, and
at 11:50:21 a buyer's `GET /api/public/viewer/r-aj/indigo` failed with *"Currently processing a
long-running export"* (Sentry CMS-A). Every export can do this — the nightly job, the deploy's
pre-migration backup and this command — so run a manual one only when you need it, and expect a
Sentry error if a visitor arrives during those seconds.

Automated: `.github/workflows/nightly-backup.yml` runs the D1 export nightly (copied to R2, and uploaded as a 90-day GitHub artifact ENCRYPTED to the owner's backup key) and the R2 mirror weekly (also encrypted). See [DEPLOY-BY-CLICKING.md](DEPLOY-BY-CLICKING.md) for the one-time secret setup, and "The backup key" below.

## The backup key (since 2026-09-10)

This repository is **public**, and anyone signed in to GitHub can download a workflow
artifact. So the nightly D1 dump and the R2 mirror are encrypted with
[age](https://github.com/FiloSottile/age) before they are uploaded, to the PUBLIC key in
`.github/backup-recipients.txt`. Only the owner holds the private half, outside GitHub and
outside Cloudflare. Until that file holds a key, the nightly job fails at its lock step and
uploads nothing to GitHub — the dump still reaches R2.

Making the key, once, on the owner's Mac (install age first with `brew install age`):

```bash
age-keygen -pq -o ~/Desktop/run-apparel-backup-key.txt
age-keygen -y ~/Desktop/run-apparel-backup-key.txt > ~/Desktop/run-apparel-backup-PUBLIC.txt
```

Store the whole of `run-apparel-backup-key.txt` in a password manager **and** on paper,
then delete that file. Add the one line from the PUBLIC file to
`.github/backup-recipients.txt` through a pull request. **Lose the private key and every
encrypted artifact is unreadable** — the R2 copies and D1 Time Travel are unaffected.

Unlocking a downloaded artifact needs age 1.3 or newer, which reads `-pq` keys:

```bash
# D1 dump (from a d1-backup-<run> artifact)
age -d -i run-apparel-backup-key.txt -o run-apparel-viewer-db-<stamp>.sql run-apparel-viewer-db-<stamp>.sql.age

# R2 mirror (from an r2-backup-<run> artifact) — recreates backups/r2/<stamp>/{media,apex}/
mkdir -p backups && age -d -i run-apparel-backup-key.txt r2-mirror.tar.age | tar -xf - -C backups
```

🟡 **Without a key file on disk (how the 2026-11-07 drill did it):** run this in the Terminal
APP — not with `!` in a Claude chat, which has no keyboard and skips the question. It asks for
the key, hides it, refuses anything not starting `AGE-SECRET-KEY-`, and forgets it after:

```bash
set -o pipefail && printf 'Paste the backup key, then press Enter: ' && read -rs AGEKEY && echo && case "$AGEKEY" in AGE-SECRET-KEY-*) age -d -i <(printf '%s\n' "$AGEKEY") r2-mirror.tar.age | tar -xf - && echo "DECRYPTED OK" ;; *) echo "not a backup key — nothing unlocked" ;; esac; unset AGEKEY
```

🟡 **`set -o pipefail` is load-bearing.** Without it the line is judged by `tar` alone, and `tar`
"unpacks" an empty stream successfully: on 2026-11-07 a version without it printed "DECRYPTED OK"
after age had refused the key (`unknown identity type`), and nothing was on disk. Check that the
folders exist, not that the line said OK.

## Restoring D1 — try Time Travel FIRST

D1 keeps **point-in-time recovery to any minute of the last 30 days**, automatically and
with no configuration ([Cloudflare D1 docs](https://developers.cloudflare.com/d1/)). For
the failure this project has actually had — a migration silently emptying two tables on
2026-07-29 — that is the right tool, and it is far better than the nightly dump: you
rewind to the minute *before* the migration ran instead of losing up to a day.

```bash
cd apps/cms
# What can I rewind to, and how far back does the window go?
npx wrangler@4.176.2 d1 time-travel info run-apparel-viewer-db

# Look at a moment before the damage WITHOUT changing anything yet.
npx wrangler@4.176.2 d1 time-travel info run-apparel-viewer-db --timestamp 2026-07-29T09:00:00Z

# Restore to it. This changes production — take a dump first (above) so you can
# get back to the current state if the rewind turns out to be the wrong call.
npx wrangler@4.176.2 d1 time-travel restore run-apparel-viewer-db --timestamp 2026-07-29T09:00:00Z
```

Then verify with the row-count query in step 3 below, and re-capture
`GET /api/public/viewer/rxps/wine` — that before/after diff is what caught the last
data-loss incident when the migration logs said success.

> Use a **live** colour slug. This said `navy`, which was retired on 2026-08-05;
> a retired slug still answers 200 by falling back to the default colourway, so
> the capture would have compared two fallback responses and stayed identical
> even if the real colourway rows had been lost — the exact failure this diff
> exists to catch. Corrected 2026-08-07.

**The nightly SQL dump is still worth keeping**, for the one thing Time Travel cannot do:
it is an *off-platform* copy. Time Travel lives inside the same Cloudflare account, so it
does not protect against losing the account itself.

## Restoring D1 from a SQL dump

Use this when Time Travel cannot help — the damage is older than 30 days, or the account
is gone.

**Always dry-run into a throwaway database first.**

> Step 3 below used to select from `colourways`, a table dropped by
> `20260729_070548_inline_colourways.ts` when colours moved inline onto the
> product. The only documented rehearsal therefore ended in
> `no such table: colourways`. Colours now live in `products_colourways`.
> If you add a table, add it here — a restore nobody has run is not a backup.

🔴 **A dump straight from `wrangler d1 export` does NOT load into D1 — reorder it first.** The
2026-11-07 drill: `no such table: main.users`, because the export writes a `users_sessions` row
before it creates `users`; after reordering only the tables, `FOREIGN KEY constraint failed`,
because D1 loads a file in batches, so a child ROW ahead of its parent row fails too. D1 cannot
switch foreign keys off. `scripts/order-d1-dump.mjs` puts tables and rows parents first, changes no
statement, and refuses to write unless the result loads with every row checked and every table
holds the same count. The nightly backup runs it on every dump.

```bash
# 0. from the repository root: make the dump loadable into D1 (it proves itself, exit 1 if not)
node scripts/order-d1-dump.mjs backups/d1/run-apparel-viewer-db-<timestamp>.sql backups/d1/ordered.sql
cd apps/cms
# 1. create a scratch DB
npx wrangler@4.176.2 d1 create run-apparel-viewer-db-restore-test
# 2. load the REORDERED backup into it (46 s for 30,360 rows on 2026-11-07)
npx wrangler@4.176.2 d1 execute run-apparel-viewer-db-restore-test --remote \
  --file ../../backups/d1/ordered.sql
# 3. sanity-check row counts
npx wrangler@4.176.2 d1 execute run-apparel-viewer-db-restore-test --remote \
  --command "SELECT (SELECT count(*) FROM products) AS products, (SELECT count(*) FROM products_colourways) AS colourways, (SELECT count(*) FROM media) AS media, (SELECT count(*) FROM raw_uploads) AS raw_uploads;"
# 4. tear the scratch DB down
npx wrangler@4.176.2 d1 delete run-apparel-viewer-db-restore-test
```

**Real recovery** (production data lost/corrupted): restore into the live DB. Because the export includes `CREATE TABLE`, the target must be empty first — drop tables (or recreate the D1 database and update `database_id` in `wrangler.jsonc`), then:

```bash
cd apps/cms
npx wrangler@4.176.2 d1 execute run-apparel-viewer-db --remote \
  --file ../../backups/d1/ordered.sql   # made by step 0 above, never the raw export
curl -f https://cms.wear-run.help/api/health     # confirm the CMS is back
```

## Restoring R2

⚠️ **A BACKUP HAS THREE FOLDERS AND THEY GO TO THREE DIFFERENT BUCKETS.** Since
2026-09-29 there is a third, `inquiry-files/` → `run-apparel-inquiry-files` (step 3 below);
it may be empty, because most inquiries attach nothing.
`scripts/backup-r2.mjs` writes `backups/r2/<stamp>/media/…` **and**
`backups/r2/<stamp>/apex/…`. The version of this section that ran until
2026-08-31 looped over `<stamp>/*`, which after that layout change yields two
**directories** — and `r2 object put --file <a directory>` restores **nothing**.
It also sent everything to `run-apparel-viewer-media`, which is the wrong bucket
for the PDFs, and never mentioned that the PDFs were in the backup at all.

Set the stamp once, then run both loops:

```bash
cd apps/cms
BASE=../../backups/r2/<timestamp>

# Sanity-check the layout BEFORE restoring anything. Two folders, both non-empty.
find "$BASE" -maxdepth 1 -mindepth 1 -type d
find "$BASE/media" -type f | wc -l     # expect the media-object count
find "$BASE/apex"  -type f | wc -l     # expect 2
find "$BASE/inquiry-files" -type f | wc -l  # expect the inquiry_files row count; 0 is normal
```

```bash
# 1. Media objects -> run-apparel-viewer-media.
#    The key is the path RELATIVE to media/, never `basename`: an object key may
#    contain slashes, and basename would flatten it to a different key.
find "$BASE/media" -type f | while read -r f; do
  key="${f#"$BASE/media/"}"
  npx wrangler@4.176.2 r2 object put "run-apparel-viewer-media/$key" --file "$f" --remote
done
```

```bash
# 2. The two customer-facing PDFs -> run-assets. A DIFFERENT BUCKET, shared with
#    the separate run-apparel site, and the one infra/apex-404/index.js reads.
#    Their keys contain spaces, so keep every expansion quoted.
find "$BASE/apex" -type f | while read -r f; do
  key="${f#"$BASE/apex/"}"
  npx wrangler@4.176.2 r2 object put "run-assets/$key" --file "$f" --remote
done
```

```bash
# 3. Files buyers attached to inquiries -> run-apparel-inquiry-files. Customers' own
#    documents: restore them only into this PRIVATE bucket, never into media, whose
#    objects are public on media.wear-run.com.
find "$BASE/inquiry-files" -type f | while read -r f; do
  key="${f#"$BASE/inquiry-files/"}"
  npx wrangler@4.176.2 r2 object put "run-apparel-inquiry-files/$key" --file "$f" --remote
done
```

🟡 **Count objects by LISTING them, never with `wrangler r2 bucket info`.** Its `object_count`
and `bucket_size` come from usage statistics: on 2026-11-07 it answered 653 objects for the media
bucket in the morning and **0 objects, 0 B** for the same full bucket minutes after an unrelated
bucket was emptied, while a listing returned all 653 and the files downloaded. A count of 0 there
is not evidence of loss; list the bucket (Cloudflare API `…/r2/buckets/<name>/objects`).

**Then verify, and verify the way a browser asks — a plain GET, never `HEAD`.**
`HEAD` lands on a different edge cache entry and has twice returned a different
answer from `GET` on this domain:

```bash
curl -sS -o /dev/null -D - https://wear-run.help/catalogue | head -1
curl -sS -o /dev/null -D - https://wear-run.com/products/rxps/wine | head -1
```

On the old apex host, `/catalogue` must answer **410** (checked 2026-10-23: `wear-run.help/catalogue` does; `wear-run.com/catalogue` forwards to it, so test the old host on purpose) and the garment page must answer **200**. `/catalogue` is retired and never serves a PDF. Then open both
private links from the owner's Passwords and press Download — the only check that reads
the restored objects, because no command here may hold a code.

### Drilling this without touching real data

A restore procedure nobody has run is a guess. Practise on a throwaway key —
it exercises the exact command path without overwriting anything real:

```bash
echo "restore drill $(date -u +%FT%TZ)" > /tmp/_restore-drill.txt
npx wrangler@4.176.2 r2 object put "run-apparel-viewer-media/_restore-drill.txt" \
  --file /tmp/_restore-drill.txt --remote
npx wrangler@4.176.2 r2 object get "run-apparel-viewer-media/_restore-drill.txt" \
  --file /tmp/_restore-drill.out --remote && cat /tmp/_restore-drill.out
npx wrangler@4.176.2 r2 object delete "run-apparel-viewer-media/_restore-drill.txt" --remote
```

## The master files — the archive bucket is retired

**Current state, 2026-09-24 on.** Raw CLO exports and the owner's FIXED GLBs (the
production-ready folder) live on the owner's Mac only. There is **no off-site copy of
any kind** — no R2 mirror, no Time Machine (not set up as of 2026-09-24) — and nothing
in this repository can restore one. If the Mac's own copy of a master file is lost, the
only way back is re-exporting it from CLO, if the original project file still exists;
that is outside anything this repository's tooling covers.

**History, 2026-09-02 to 2026-09-24.** An R2 bucket, Standard storage with no expiry
rule, held the files that until 2026-09-02 existed once, on one disk: the FIXED GLBs
(the owner's canonical production-ready folder) and the raw CLO exports from the repo's
gitignored 3D Products folder, later joined by masters added over the following days —
by 2026-09-03 a committed manifest verified 21 objects, 6.42 GB (audit CI-02 / CI-08). A
nightly workflow step compared the live bucket against that manifest by key and byte
count (the manifest's SHA-256 was kept for a restore to check against; the nightly step
never read the bytes), and failed on any missing or wrong-size object — and, deliberately, on an
empty listing or an empty manifest, because a check that checked nothing must not exit
green (proven both ways on 2026-09-02: a manifest with one byte count off by one failed
naming the file, and an empty bucket failed with "ZERO objects"). Since 2026-09-03 the
shrink robot also wrote its own copy of every successful run's raw export into the same
bucket, best-effort and idempotent, with no manifest row of its own — the nightly check
counted those separately rather than calling them unverified.

**Retired 2026-09-24, owner decision.** The owner chose to keep the master files on the
Mac only rather than maintain a second copy. Measured before that choice: 26 objects in
the bucket (2.03 GB) had no exact-size match on the Mac (some may be held zipped or under
another name, which a size match cannot see); the owner was shown this and decided
anyway. The code that wrote to, verified, and
restored from this bucket — the robot's copy step, the nightly verify step, its
manifest, and the script that started a shrink from a copy already in the bucket — was
removed from the repository in the same change that retired it here. The owner deletes
the bucket itself, separately, once this change is live: nothing in this repository
touches it again.

## After any restore

1. `curl -f https://cms.wear-run.help/api/health` → `{"ok":true}`.
2. Open `https://wear-run.com/products/rxps/wine` — model loads, colourways switch, contact links work.
3. Log into `/admin` and spot-check a product + its media.
