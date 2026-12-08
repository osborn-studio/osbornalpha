# Gildata SW2021 industry ingest

The two jobs retain raw response bytes and publish generation-scoped snapshots of current constituents and quarterly vendor-reported financials. Who can read these snapshots is set by two licence rows (see "Opening and closing the pages"); with the rows at `internal` only administrators can. The vendor's personal-account terms do not allow giving data to third parties; the owner decided on 2026-11-26, with that risk stated, to open the pages to signed-in users. Commit synthetic fixtures only to this public repository.

Set `GILDATA_API_KEY` for live requests. `GILDATA_MAX_CALLS_PER_RUN` caps dispatched attempts including retries (default 80). `GILDATA_MIN_INTERVAL_MS` spaces requests (default 1000). A full pass requires 31 calls per job, or 62 for both, before retries.

Apply `supabase/migrations/20261214090000_industry_vendor_gildata.sql` before the first write. Apply requires Supabase service credentials, a code version, the full industry universe and `INDUSTRY_CN_VENDOR_ENABLED=1`. Cron is disabled by default and has no schedule in `vercel.json`.

With credentials supplied by the operator's environment, use the following commands.

```sh
# Plan the calls without contacting Gildata.
node --import tsx scripts/industry/vendor-sync.ts --job gildata-memberships --plan

# Fetch and validate one industry without writing. Omit --fixtures for a live preview.
node --import tsx scripts/industry/vendor-sync.ts --job gildata-industry-financials --l1 801080.SI --from-year 2024 --to-year 2025 --fixtures src/lib/vendor/gildata/fixtures

# Publish a complete generation.
INDUSTRY_CN_VENDOR_ENABLED=1 node --import tsx scripts/industry/vendor-sync.ts --job gildata-memberships --apply
```

A failed fetch or parse leaves the previous active generation in place. Apply retains captured bytes and retrievals, records parser rejections in quarantine, finishes the batch and records the freshness attempt. A staging or activation failure leaves a failed generation for inspection. Unchanged snapshots record a successful batch and freshness without advancing the generation.

## Levels 2 and 3

Apply migration `20261219090000_industry_vendor_levels.sql` and deploy the level-aware reader **before the first level-2 or level-3 apply**. The older reader selects an active run by kind alone. Level 1 commands stay unchanged and use 31 calls per job.

Memberships and financials refresh independently, in either order. Each job needs 134 calls at level 2 (three invocations) or 346 at level 3 (six invocations), before retries. To plan both jobs and preview page `k` at each level, set `k` from 1 to the number of invocations for that level.

```sh
k=1
for job in gildata-memberships gildata-industry-financials; do
  node --env-file="$HOME/.config/osbornalpha/secrets.env" --import tsx scripts/industry/vendor-sync.ts --job "$job" --level 2 --plan
  node --env-file="$HOME/.config/osbornalpha/secrets.env" --import tsx scripts/industry/vendor-sync.ts --job "$job" --level 2 --page "$k"
  node --env-file="$HOME/.config/osbornalpha/secrets.env" --import tsx scripts/industry/vendor-sync.ts --job "$job" --level 3 --plan
  node --env-file="$HOME/.config/osbornalpha/secrets.env" --import tsx scripts/industry/vendor-sync.ts --job "$job" --level 3 --page "$k"
done
```

Choose either job and repeat the command for the desired level until the receipt reports `"complete":1`.

```sh
job=gildata-industry-financials  # or gildata-memberships
INDUSTRY_CN_VENDOR_ENABLED=1 node --env-file="$HOME/.config/osbornalpha/secrets.env" --import tsx scripts/industry/vendor-sync.ts --job "$job" --level 2 --apply
INDUSTRY_CN_VENDOR_ENABLED=1 node --env-file="$HOME/.config/osbornalpha/secrets.env" --import tsx scripts/industry/vendor-sync.ts --job "$job" --level 3 --apply
```

Each apply fetches up to 60 uncovered industries. `pending` counts industries still needing a result. A successful partial page archives evidence and leaves the active run and freshness in place. `complete:1` means the full level was activated or matched the active run. `industries_absent` counts well-formed empty answers, including reused absences. Both an envelope with no result blocks and one containing only blocks with the expected API name, zero requested and returned rows, and blank table markdown count as well-formed empty answers. These codes are recorded in `expected_grid.absent_codes`. More than 20% absent fails the refresh.

For level-2 and level-3 memberships, `unexpected_api_name` on version 1 triggers one attempt with version 2 (`申万行业分类<level><name>的行业成分股`), subject to the existing call budget. Membership provenance records the version that supplied the rows. If both wordings return the wrong interface, the industry has no constituent rows and is counted in `industries_wrong_interface`, not `industries_failed`. Its code goes in `expected_grid.wrong_interface_codes`, separately from `absent_codes`. More than 20% wrong-interface industries blocks activation with `too_many_wrong_interface`. Wrong-interface answers are reused per request and version within the resume window. Index constituents are never used as industry members. Level 1 is unchanged.

At levels 2 and 3, every quarter in the grid without a vendor row is stored as missing, whether it falls before the first row, between rows, or after the last row. A response is rejected as `period_missing` only if more than 20% of quarters from its first through its last row are missing (`FINANCIALS_MAX_INTERIOR_ABSENT_SHARE`). Level 1 keeps its existing strict checks.

The level does not activate and reports `period_grid_mismatch` if pages were fetched across a quarter boundary or if more than 20% of non-absent industries are behind the most common latest quarter across the level (`VENDOR_MAX_BEHIND_SHARE`). The later quarter wins a tie. Receipts report `quarters_absent` for responses parsed in that invocation, excluding trailing quarters still within the 200-day publication allowance. The completing receipt also reports `industries_behind`.

Paged apply at levels 2 and 3 reuses matching requests from the last 72 hours by default. Set `--resume-hours <n>` to an integer from 0 through 72. Zero skips the archive for that invocation. After `period_grid_mismatch` or to restart a refresh, choose a window that excludes the last retrieval of the previous attempt and includes the first page of the new attempt. For example, once the old attempt is over an hour old, use `--resume-hours 1` on every invocation and finish all pages within an hour of the first. Alternatively, wait for the previous attempt to age out of the default window.

## Opening and closing the pages

The SW2021 pages (`/intel/industries?scheme=sw2021`, the industry page and its constituents) and the drawer's replay (`/api/industries/vendor/replay`) read two rows of `industry_dataset_licenses` on every request:

| `scheme:sw2021:2021` | `vendor:gildata:industry-financials` | Who sees the pages |
|---|---|---|
| `public` | `public` | every signed-in user |
| either one `internal` | | administrators only, with the admin-only bar |
| a row missing or unreadable | | nobody |

There is no flag and no deploy involved. The only write path is the SQL function `public.set_industry_dataset_license(p_key, p_status, p_by, p_note)`. It updates the row and writes the `industry.license_set` row of `research_audit_log` (from, to, note) in the same transaction. `p_by` is the id of the administrator making the decision; `p_note` should name the decision. Do not update the table directly.

**Open.** The scheme row goes through the admin route, which calls the function and then drops the cached classification trees. Signed in as an administrator, from the site's own origin:

```sh
curl -X POST "$SITE/api/admin/industries/licenses" -H 'content-type: application/json' -b "$ADMIN_COOKIE_JAR" \
  -d '{"dataset_key":"scheme:sw2021:2021","status":"public","note":"owner decision 2026-11-26: SW2021 pages open to signed-in users"}'
```

The admin route accepts only the keys in `src/lib/industry/licenses.ts`, so the vendor row is set by calling the function in SQL with the service or owner role:

```sql
select public.set_industry_dataset_license('vendor:gildata:industry-financials', 'public', '<administrator user id>', 'owner decision 2026-11-26: SW2021 pages open to signed-in users');
```

Check: `select dataset_key, status, decided_by, decided_at from public.industry_dataset_licenses where dataset_key in ('scheme:sw2021:2021','vendor:gildata:industry-financials');` then load the list page as a non-admin user and open one number's source and replay it.

**Close (revert).** Either row at `internal` is enough, and the pages and the replay route are withheld from non-admins on their next request; nothing is cached. The quickest revert that touches nothing else is the vendor row:

```sql
select public.set_industry_dataset_license('vendor:gildata:industry-financials', 'internal', '<administrator user id>', '<reason>');
```

Each call leaves one audit row: `select created_at, actor, detail from public.research_audit_log where action = 'industry.license_set' order by created_at desc limit 5;`

## Tushare Shenwan API rollout

Keep `tushare:sw2021:2021` at `internal` for the sign-in-free Shenwan API. Signed-in Gildata pages continue to use `scheme:sw2021:2021` and `vendor:gildata:industry-financials`.

After merge, apply `20261218090000_industry_tushare_sw_licence.sql` to production before the new code goes live or immediately afterward. If code ships first, fresh Tushare SW2021 requests return `403 unlicensed` while the row is missing. Direct database reads still use the old policies until migration, and earlier CDN responses can persist until expiry.
