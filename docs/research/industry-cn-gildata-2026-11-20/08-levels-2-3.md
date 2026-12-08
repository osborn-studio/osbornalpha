# 08 — Shenwan 2021 levels 2 and 3 on Gildata

Written 2026-12-06 with the PR that adds levels 2 and 3 to the Chinese industry pages. It
records what the vendor returns for the sub-industry levels (shape only, no figures), how many
calls a refresh needs, and what the build does about the per-run call ceiling. It supersedes
row Q13 of `06-build-notes-ingest.md` ("sub-industry layer out of scope").

## 1. Probe, 2026-12-06

10 read-only `FinQuery` calls from the owner's machine, key loaded with `node --env-file`,
responses kept outside the repository. Shapes only are recorded here.

| # | Query template | Level | Result |
|---|---|---|---|
| 1 | `申万二级行业<name>的行业成分股` | 2 | `行业成分股`, 5 columns (same as level 1), one block; level label `二级行业`, scheme label `申万行业分类`; six-digit security codes |
| 2 | `申万二级行业<name><from>年至<to>年各季度末的行业财务分析` | 2 | `行业财务分析`, the same 60 columns as level 1, one block, 43 quarter ends 2016-03-31 … 2026-09-30; the row carries the vendor industry code |
| 3 | `申万三级行业<name>的行业成分股` | 3 | as 1, level label `三级行业` |
| 4 | `申万三级行业<name>…行业财务分析` | 3 | as 2 |
| 5 | "sub-industries of a level-1 industry" (one phrasing) | — | not answered: the service fell back to the level-1 constituent list |
| 6, 7 | constituents and financials of a level-3 industry that the index publisher does not publish an index for | 3 | both answered, same shapes |
| 8, 9 | constituents and financials of a level-2 industry with the `Ⅱ` suffix in its name | 2 | both answered; the name comes back with the suffix |
| 10 | constituents of a level-3 industry with the `Ⅲ` suffix | 3 | answered |

What this establishes:

| Need | Level 2 | Level 3 |
|---|---|---|
| (a) Industry list with parent links | **Not provided** as a list (also not on 2026-11-20, two other phrasings) | **Not provided** |
| (b) Current constituents | Provided, one call per industry | Provided, one call per industry |
| (c) Quarterly financial aggregates (the 12 stored metrics) | Provided, one call per industry | Provided, one call per industry |
| Vendor industry code | The Shenwan six-digit industry code (`xxyy00`), on every financial row | The Shenwan six-digit industry code (`xxyyzz`) |
| Constituent history, weights, as-of | Not provided (unchanged from level 1) | Not provided |

The vendor code on the probed rows equals the `industry_code` of the public Shenwan 2021
classification for the same name at both levels, the same relation the level-1 mapping rests
on.

Not established by 10 calls: that every one of the 134 level-2 and 346 level-3 industries is
answered. An industry the service does not answer returns a well-formed empty result
(`06-build-notes-ingest.md` §4). The ingest treats that as "vendor returned nothing" for that
industry at levels 2 and 3 (§3 below); nothing is computed in its place.

## Envelope change found on 2026-12-06

Each live `FinQuery` result block now includes `requested`, `returned` and `description`
alongside `api_name` and `table_markdown`. Until this PR is deployed, every live call,
including the level-1 refresh, fails with `parse_failed: unexpected_result_shape`.

The decoder accepts the archived two-key blocks and the complete five-key blocks. API name,
table and description must be strings, and both counts must be non-negative safe integers.
It rejects partial metadata and unknown keys. For each counted block, the parser checks
that the parsed row count equals `returned` and that `requested` equals `returned`.
Zero blocks still yields `empty_response`. The canonical hash uses only the API name and table.

## 2. Where the tree comes from

The vendor does not return the tree, so the list of industries, their names, codes and parent
links come from the public Shenwan 2021 classification, already committed as the Tushare
`index_classify` fixtures (`src/lib/industry/fixtures/tushare/index_classify-SW2021-L{1,2,3}.json`):
31 level-1, 134 level-2 and 346 level-3 industries; every level-2 parent is a level-1 industry
and every level-3 parent a level-2 industry; names are unique within and across levels. The
mapping files carry, per industry, the index code (our key), the six-digit industry code (the
vendor's code), the Chinese name and the parent's index code. A test keeps them equal to the
fixtures.

Each financial response confirms its own row of the mapping (code and name must match or the
response is rejected), and each constituent response confirms name and level. The parent link
is ours (public classification), not the vendor's; it is stored per classification row of a run
so a run can be replayed with the tree it was built with.

## 3. Calls and the per-run ceiling

One planned call per industry per dataset, before retries or alternate wording.

| Level | Industries | Calls, constituents | Calls, financials | Full refresh of both |
|---|---|---|---|---|
| 1 | 31 | 31 | 31 | 62 |
| 2 | 134 | 134 | 134 | 268 |
| 3 | 346 | 346 | 346 | 692 |

The client ceiling stays at 80 dispatched calls per run (`GILDATA_MAX_CALLS_PER_RUN`), retries
included. It is not raised. Levels 2 and 3 are fetched in pages of at most 60 industries per
invocation, which leaves 20 calls for retries and alternate wording:

| Level | Invocations per dataset | Invocations for both |
|---|---|---|
| 1 | 1 | 2 |
| 2 | 3 | 6 |
| 3 | 6 | 12 |

How a paged refresh works (levels 2 and 3, `--apply`):

1. Each invocation looks up the responses already archived for this level and query template
   within the resume window (default 72 hours), fetches the next 60 uncovered industries, and
   archives each new response and records its retrieval.
2. While industries remain, the invocation ends with `pending > 0` and creates no run. Nothing
   becomes visible.
3. The final invocation re-reads and parses the archived successes it reuses. It combines
   those rows with the newly parsed responses and records known empty answers in the grid.
   It stages and activates one run for the whole level when the content has changed.
4. A failed call or an unhandled rejection fails that invocation only; the next one resumes with
   what is archived. `--resume-hours <n>` sets the window from 0 through 72 hours. Zero skips the
   archive for that invocation. After `period_grid_mismatch` or to restart, use a window on
   every invocation that excludes the previous attempt and retains all pages of the new one,
   or wait for the old attempt to age out.

A run assembled over several invocations spans their fetch times; the run row's `fetched_from`
and `fetched_to` show the span.

At levels 2 and 3, every quarter in the grid without a vendor row is stored as missing, whether
it falls before the first row, between rows, or after the last row. A response is rejected as
`period_missing` only if more than 20% of quarters from its first through its last row are
missing (`FINANCIALS_MAX_INTERIOR_ABSENT_SHARE`). Level 1 keeps its existing strict checks.

The level does not activate and reports `period_grid_mismatch` if pages were fetched across a
quarter boundary or if more than 20% of non-absent industries are behind the most common latest
quarter across the level (`VENDOR_MAX_BEHIND_SHARE`). The later quarter wins a tie. Receipts
report `quarters_absent` for responses parsed in that invocation, excluding trailing quarters
still within the 200-day publication allowance. The completing receipt also reports
`industries_behind`.

An industry whose response is well-formed but empty is recorded with its retrieval, left out of
the run's grid and listed in the run's `absent_codes`. On the pages its cells read "not in this
run". If more than a fifth of a level comes back empty the run is refused, since that points at
a changed query behaviour rather than at missing industries. Level 1 keeps the strict rule: any
empty answer fails the run.

At levels 2 and 3, if the membership query returns another interface, the ingest tries the
allowlisted version 2 wording (`申万行业分类<level><name>的行业成分股`) once. Only `行业成分股`
can supply membership rows, and each row points to the retrieval with its actual template
version. If both wordings return another interface, the industry is omitted from the grid's
`codes` and listed separately in `expected_grid.wrong_interface_codes`. The receipt reports
`industries_wrong_interface`, and more than 20% blocks activation with `too_many_wrong_interface`.
The resume window reuses each wrong-interface answer by request identity, regardless of
response bytes. The pages show the same missing constituents state as for an empty answer.

Level 1 is unchanged: one invocation, no resume, same templates, same parser and mapping
versions, so the existing level-1 runs stay comparable.

`--plan` prints, without calling the vendor, the industries, calls, page size and invocations
for the requested level and the same summary for all three levels.

## 4. Dry run against the live service

`scripts/industry/vendor-sync.ts`, default mode (nothing written), 2026-12-06, key loaded with
`node --env-file`. Receipts carry counts and codes only.

| Run | Calls | Result |
|---|---|---|
| `--job gildata-industry-financials --level 2 --plan` | 0 | 134 industries, 134 calls, page of 60, 3 invocations |
| `--job gildata-industry-financials --level 2` (page 1 of 3), before the envelope fix | 60 | 0 accepted, 60 rejected with `parse_failed: unexpected_result_shape` (see "Envelope change" above) |
| `--job gildata-memberships --level 2` (page 1), before the fix | at most 60, not counted | stopped by hand part-way once the cause was known |
| `--job gildata-industry-financials --level 2` (page 1 of 3), after the fix | 60 | 60 accepted, 0 rejected, 0 empty; 43 quarter ends per industry; vendor code and name matched the mapping for all 60 |
| `--job gildata-memberships --level 2 --code …` (10 industries from page 2), after the fix | 10 | 10 accepted, 0 rejected, 0 empty |

The ten probe responses of §1 were also re-parsed offline with the fixed parsers (no calls):
all nine constituent and financial answers were accepted, levels 2 and 3.

Vendor calls made for this PR: 10 (probe) + 60 + at most 60 + 60 + 10 = at most 200, all
read-only. Not run: pages 2 and 3 of level 2, any page of level 3, any `--apply`. The mapping of
the remaining 74 level-2 and all 346 level-3 industries is therefore confirmed by the first
paged apply, call by call, not by this PR.
