---
name: verify-osbornalpha
description: Drive the real osbornalpha (stock-monitor) Next.js app locally and prove behavior with evidence — web UI over headless Chrome/CDP (public landing/pricing/about + i18n with the fail-closed sourced figure, guest watchlist search/add, Portfolio focus without quotes/K-line (admin-only since #387), guest Macro Workbench allocation template + research footer + strategy-off tab row, shared research chain (01-03 only) + five-item top bar, /intel research hub cards + Topics switched-off state incl. topic summary admin POSTs, signed-out refusals of admin-only /admin/sources, the Gildata industry vendor API/cron, the admin two-factor reset and the shared-account switch submit (#404), gate-mode refusal of admin-only document sources (#423: /api/documents/<ticker>?source=cninfo|hkexnews → 403 source_restricted)) frozen/deleted legacy surfaces (#368: 404 pages and APIs, /skills → assistant) and its HTTP APIs (/api/quote and /api/kline refused to anonymous callers with 403 source_restricted since #387, /api/search, /api/public/landing, auth gate incl. onboarding dismiss refusals), plus the Feishu group connector offline (`导出报表` / report requests → Excel workbook card, PM 同意 approvals, candidate codes the group already gave) via scripts/feishu.sh. Use when you changed osbornalpha and need to show a user-facing feature works, when reviewing a PR head, or when something "looks off" in the running app.
---

# verify-osbornalpha

osbornalpha (package name `stock-monitor`) is a Next.js 15 app: an AI watchlist/market workstation for A-share / HK / US stocks.
Primary surface: the **web UI**. Secondary: public **HTTP APIs** (`/api/quote/*`, `/api/search`, `/api/kline/*`).
Not covered here: the Hermes / John Cameron CLI skills under `skills/` and `hermes/`, the ops/S4 runner scripts, and every page that needs a real Supabase session (see "Limits").

All helpers live in `.cursor/skills/verify-osbornalpha/scripts/` and are run from the repo root:

```bash
S=.cursor/skills/verify-osbornalpha/scripts
$S/verify.sh all                  # launch → doctor → drive every guest journey → cleanup
OSB_MODE=gate $S/verify.sh all    # same, with the auth gate switched on
```

## Launch

```bash
$S/launch.sh                 # guest mode (default)
OSB_MODE=gate $S/launch.sh   # auth-gate mode
```

What it does (see `scripts/launch.sh`):

1. Picks Node 22 (`package.json` engines `>=22.19 <23`): `$OSB_NODE22_BIN`, else `~/.local/node22/bin`, else PATH. Runs `npm ci` only if `node_modules/next` is missing.
2. Refuses to start if `$OSB_PORT` (default **3107**) or `$OSB_CDP_PORT` (default **9333**) is busy, or if its own run dir already has a live instance.
3. Starts `npx next dev -p $OSB_PORT` with explicit Supabase environment values that take precedence over checkout dotenv files:
   - **guest** mode: empty URL and keys disable Supabase. This turns off the middleware auth gate and `(app)/layout.tsx` guard (by design for local dev). `/api/search` serves `developer-fallback` results from `MOCK_UNIVERSE`, and the watchlist lives in browser `localStorage`. Market data (`/api/quote`, `/api/kline`) is admin-only since #387 (data rights phase 1a): with no Supabase session the viewer is `anon`, so these routes answer 403 `{"error":"source_restricted"}` before any upstream call, and the watchlist / portfolio show no prices and no chart.
   - **gate** mode: `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399` (nothing listens there) plus a dummy anon key. The service-role key is empty in both modes. Every request is therefore "signed out", which turns the real middleware gate on without a real Supabase project.
   - both modes also pin `MACRO_JUDGMENTS_ENABLED=` (empty), so `/macro` always shows the static allocation template card rather than the DB-backed judgment slot, `MACRO_STRATEGY_ENABLED=` (empty), so the `/macro` tab row has only its four view tabs and `/macro/{transmission,history,review}` render the 404 page (#300), and `TOPICS_ENABLED=` / `TOPICS_E2E_FIXTURES=` (empty), so topics stay switched off (no synthetic fixture mode, which guest mode would otherwise satisfy): `/intel/topics` renders the 404 page and chain step 05 / hub card 05 are "not served". `FEISHU_SIMULATION_INGEST_ENABLED=` (empty) keeps the Feishu simulation import (#317) off, so `POST /api/integrations/feishu/simulation` answers 404 `{"error":"not_found"}` and the middleware never skips the gate for it. The same empty flag keeps the Excel/Bitable report machine routes (#345/#348: export, report upload, shared-login revoke, score refresh) off (404 `not_found`). `NEXT_PUBLIC_PRO_PRICE_DISPLAY_ZH=` / `_EN=` / `NEXT_PUBLIC_CONTACT_EMAIL=` (empty) keep `/pricing` (#372) showing Pro as invitation-only with no price or upgrade link. `FEISHU_SHARED_LOGIN_TOKEN=` (empty) keeps `/auth/go/[token]` (#345) at 404 before it touches auth. `INDUSTRY_CN_VENDOR_ENABLED=` / `GILDATA_API_KEY=` (empty) keep the admin-only Gildata industry ingestion (#324) off and away from the vendor, and `CRON_SECRET=` (empty) makes every cron route unreachable from this instance, so `GET /api/cron/industry-vendor-sync` answers 503 `cron_unavailable`. `FACTS_CN_FILE_GRADE=` (#396) and `SEC_US_UNIVERSE_ENABLED=` (#398) (empty) keep the CN file-grade facts release and the SEC US universes off; both only affect Supabase-backed reads. `COPILOT_CITATIONS_ENABLED=` (#416, empty) keeps the copilot citation contract off, so the `/copilot` note (also reached via `/skills`) stays `回答中的数字暂不带出处…` rather than the citation guide `数字标明出处、推算、实时或无出处…`.
4. Starts headless Chrome with a throwaway profile in `$OSB_RUN_DIR/chrome-profile`, CDP on `127.0.0.1:$OSB_CDP_PORT`. Do not use Chrome's one-shot `--screenshot` mode, which hangs on this kind of box. Take every screenshot over CDP.
5. Creates the evidence dir `$OSB_EVIDENCE_ROOT/verify-<YYYYmmdd-HHMMSS>/` (default root `~/osbornalpha-verify-evidence`) and records it in `$OSB_RUN_DIR/evidence_dir`.

**Ready** = `GET /` returns HTML that contains `osbornalpha` (case-insensitive; the public pages say `OsbornAlpha` since #372) (the first compile takes 5–60 s) **and** CDP answers `/json/version`. Launch prints `launch: READY mode=… app=… cdp=…`. A bare 200 from the port is not enough.

No database, migrations, or seed data are needed in either mode. The guest watchlist starts from the built-in 39-ticker default list.

Teardown: `$S/cleanup.sh` (see Cleanup).

Isolation: two instances need different `OSB_PORT`/`OSB_CDP_PORT` **and a different checkout/worktree**, because `next dev` writes `<repo>/.next` and two dev servers in one checkout corrupt each other. Port 3000 is deliberately avoided (a human's `npm run dev` / Playwright `webServer` uses it). Never drive someone else's server on 3000.

## Doctor

```bash
$S/doctor.sh    # read-only; exit 0 = HEALTHY
```

Checks: Node major is 22; `node_modules` present; the `next` and `chrome` pids from our run dir are alive; **the port is owned by our next process tree** (not a stranger's server); `/` renders the brand; mode-specific sanity (guest: `/api/search` source is `developer-fallback`; gate: `/macro` redirects to login with `next=/macro`); CDP answers; market data gated for anonymous viewers (`/api/quote/600519.SH` → 403 `source_restricted` since #387 — only a warning otherwise; a 200 means the gate let an anonymous viewer through). Run it first whenever anything looks off.

## Drive

```bash
node $S/drive.mjs all                      # every journey valid for the current mode
node $S/drive.mjs watchlist stock          # a subset
```

Journeys (guest: all eight; gate: landing, quote-api, auth-gate, frozen). Each is a feature file in `features/`:

| journey | feature file | harness |
|---|---|---|
| `landing` | `features/landing-i18n.md` | CDP browser |
| `watchlist` | `features/watchlist.md` | CDP browser (guest only) |
| `stock` | `features/stock-detail.md` | CDP browser |
| `quote-api` | `features/market-data-api.md` | HTTP |
| `auth-gate` | `features/auth-gate.md` | HTTP + CDP browser |
| `macro` | `features/macro-workbench.md` | CDP browser (guest only) |
| `intel-hub` | `features/research-hub-topics.md` | CDP browser + HTTP (guest only) |
| `frozen` | `features/frozen-routes.md` | CDP browser + HTTP |

### Feishu connector (separate from the app)

`integrations/feishu` is a Node connector, not a page. It has its own harness and does not need `launch.sh`, Chrome or a running app:

```bash
$S/feishu.sh                                    # the checkout this skill lives in (Node 22, node_modules, python3 venv)
OSB_FEISHU_ROOT=/path/to/pr-head $S/feishu.sh   # verify a PR head (symlink node_modules into the worktree)
```

It runs the real workflow and the real Excel generator against a loopback formal site, captures the custom-bot card instead of posting it, and never sends anything to a real Feishu group. Feature file: `features/feishu-report.md`. About 3 minutes; exit 1 on any failed check. The checks assume the connector on `main` since #361; an older head fails the #351 checks (use that checkout's own skill copy).

Harness facts:
- `drive.mjs` loads `@playwright/test` from the repo's `node_modules` and calls `chromium.connectOverCDP('http://127.0.0.1:$OSB_CDP_PORT')`. Each journey opens a **fresh browser context**, which is a brand-new guest with empty `localStorage`.
- Selectors are the app's own user-facing handles: button names (`📋 看板`, `📊 表格`, `＋ 加入股票`), the search placeholder `/代码 \/ 名称/`, result buttons named `<name> … <ticker>`, `a[href="/stock/<ticker>"]` cards, the post-add panel `aria-label="已开始监控 <ticker>"`, `data-testid="kline-chart"`, and K-line range buttons `1D … 1Y`. Strings come from `messages/zh/*.json` / `messages/en/*.json`. When copy changes, update the selector from there.
- For a one-off probe, write a throwaway `.mjs` **inside the repo root** (so `@playwright/test` resolves), connect over CDP the same way, and delete it afterwards.
- Plain HTTP: `curl -s http://127.0.0.1:3107/api/quote/600519.SH`.

## Evidence

Everything goes into the evidence dir printed by launch:
- `results-<mode>.json`: every journey and check `{name, pass, detail}`, with the verifier checkout HEAD and the product checkout HEAD recorded at launch. The product SHA is null if the driver runs without launch metadata. These SHAs identify commits, so run from a clean checkout for commit-specific verification. This file is the verdict.
- `*.png`: CDP screenshots before and after each user action (e.g. `watchlist-1-initial` → `-2-search` → `-3-added` → `-3b-table` → `-4-duplicate`).
- Response bodies and side effects: `api-*.json` (incl. `api-public-landing-<mode>.json`, `api-frozen-<mode>.json`, `api-topics-guest.json`, `api-admin-topics-guest.json`, `api-admin-topics-summary-guest.json`), `intel-hub-cards-<lang>.json` (the five hub cards as rendered), `stock-kline-requests.json` (K-line requests the UI made + direct K-line probes), `stock-market-responses.json` and `watchlist-quote-responses.json` (quote/K-line responses the pages received), `watchlist-table-rows.json`, `api-market-data-<mode>.json`, `watchlist-localStorage-after-add.json` (the persisted watchlist), `watchlist-post-add-insight.txt`.
- `logs/next.log`, `logs/chrome.log`, copied in by cleanup.

Proof standards:
- Drive the real user path: click the buttons, type in the search box. Do not set `localStorage` or call internal setters to fake state. The one exception is opening a fresh context to be a fresh guest.
- Capture the action **and** the resulting state, and verify the side effect too: the watchlist journey checks the DOM card, `localStorage` `stock-monitor:watchlist:v2`, persistence after reload, and the quote network traffic (since #387 quotes are admin-only; since #397 a blocked viewer sends no quote request at all, and no price is rendered).
- No mocks. Unlike `e2e/security-search.spec.ts` / `e2e/kline-chart.spec.ts` (which stub `/api/search`, `/api/quote`, `/api/kline`), these journeys hit the live routes. In guest mode `/api/search` uses the app's own built-in developer fallback; it is not a test stub, but it is **not** the production security master. Say so when you report.
- Gate mode is a stand-in for "real Supabase, signed out". It proves the redirect logic, not login itself.
- Never weaken a check to make it pass. A failing check is reported as failing with its reason (and a `Gotchas` entry if it is environmental).
- Never write passwords, tokens, or keys into evidence, logs, or reports, and do not run helpers under `set -x`.

## Cleanup

```bash
$S/cleanup.sh
```

Kills only what launch started: it reads `next.pid` / `chrome.pid`, and since launch used `setsid` those are process-group ids, so the whole `npx → next → next-server` / Chrome tree goes. It never kills by process name. It first copies `*.log` into `<evidence>/logs/`, then deletes `$OSB_RUN_DIR` (pids, Chrome profile). It **never touches `$OSB_EVIDENCE_ROOT`**, and it ends by printing `cleanup: evidence kept at …`. Run it after every failed iteration too. `verify.sh` runs it via `trap` automatically.

## Helpers

| script | invocation | purpose |
|---|---|---|
| `scripts/env.sh` | sourced by the others | ports, run dir, evidence root, Node 22 / Chrome discovery |
| `scripts/launch.sh` | `[OSB_MODE=gate] $S/launch.sh` | start next dev + headless Chrome, wait for READY, create evidence dir |
| `scripts/doctor.sh` | `$S/doctor.sh` | read-only health check |
| `scripts/drive.mjs` | `node $S/drive.mjs <journey…\|all>` | run journeys, write evidence + `results-<mode>.json`; exit 1 on any failed check |
| `scripts/cleanup.sh` | `$S/cleanup.sh` | stop our processes, keep evidence |
| `scripts/verify.sh` | `[OSB_MODE=gate] $S/verify.sh [journey…\|all]` | all of the above in one go |
| `scripts/feishu.sh` + `feishu-drive.mjs` | `[OSB_FEISHU_ROOT=<checkout>] $S/feishu.sh` | Feishu connector: venv check, run the offline workflow + Excel scenarios, write `feishu-results.json`; exit 1 on any failed check |

Env overrides: `OSB_PORT`, `OSB_CDP_PORT`, `OSB_RUN_DIR`, `OSB_EVIDENCE_ROOT`, `OSB_EVIDENCE_DIR` (drive only), `OSB_NODE22_BIN`, `OSB_CHROME`, `OSB_MODE`; Feishu only: `OSB_FEISHU_ROOT`, `OSB_FEISHU_VENV`.

## Limits (what this skill cannot prove locally)

- Positioning consolidation (#368/#372): the landing figure with its real source and the real coverage counts, the first-run guide on `/macro` and a successful dismiss, the assistant answering (LLM), the `/analyst` overview, the reworked company tabs / DCF entry with an issuer, and a Pro display price all need a migrated Supabase, a signed-in user or LLM/billing config; only the fail-closed public pages, the frozen 404s, the `/skills` redirect, the navigation and the signed-out dismiss refusals are driven.
- Real sign-in/registration, Company Research data at `/stock/[ticker]` (guest only proves its fail-closed issuer-unavailable state), signed-in product data (`/macro` data: investment clock, judgment slot, indicators, Fed liquidity / CN policy-rate series; portfolio positions, `/admin` incl. `/admin/dq`; Industry/Company research data under `/intel/*`; foreign broker research `/intel/foreign-research` + `/admin/broker-research`, closed by default — #252/#260; Topic research with data — directory, dossier, admin editor/publish, summary generate/approve/discard (#287), Copilot `topic_dossier` tool (#290), chain step 05 / hub card 05 as links — needs `TOPICS_ENABLED=1` + topic tables + session/admin (+ LLM for summaries/Copilot), #270–#290; judgment card labels and Company Research replay controls (#286, leftovers #298) need judgment/issuer data; macro strategy screens with `MACRO_STRATEGY_ENABLED=1` (#299/#302); topic version licence masking (#297); Company Research merged-issuer lineage (#303/#304); broker-research R15 fixes (#305–#307); US industry aggregation `dual_currency` exclusion, `industry-agg-us/1.1` (#310)), Supabase-backed watchlist sync, the production security-master search, Stripe, and LLM/copilot features all need real Supabase/LLM/Stripe credentials. The `e2e/authed.spec.ts` and `e2e/research-setup.spec.ts` suites cover some of this when `E2E_EMAIL`/`E2E_PASSWORD` are provided. Never put those values in files.
- Disclosure facts / issuer public reads (`/api/facts/[ticker]`, `/api/facts/[ticker]/metrics`, `/api/filings/[ticker]`, `/api/entities/resolve`) need a migrated Supabase with issuers + financial facts seeded (see `docs/runbooks/data-foundation.md`). Guest/gate launch strips or fakes Supabase, so `getAnonSupabase()` fails closed — do not invent a local drive. #104 enabled the CN sync path (Tushare fixtures, cron) but did not make these reads driveable locally. Deprecated `/api/financials/[ticker]` needs `TUSHARE_TOKEN` and points successors at `/api/facts/{ticker}`. Ops cron `POST /api/cron/facts-sync` (US+CN) needs the cron secret and is not a user journey.
- Analyst workspace and the Feishu simulation import (#316–#320): `/analyst` pages, recommendation/receipt times in Beijing time, paginated score refresh with skip reasons, the switched-on `POST /api/integrations/feishu/simulation` and its migration all need a signed-in user over a migrated Supabase (plus the ingest token / owner / analyst env for the import); only the switched-off 404 is driven (`auth-gate`). The local `demos/analyst-replay` Feishu connector / demo is not a product surface.
- Admin-only data-source and Chinese-industry vendor surfaces (#322–#332): the `/admin/sources` page content (source catalogue, routing checks, freshness, licences — #325/#331), the Gildata vendor read `GET /api/admin/industries/vendor` with data and its admin-only page read layer (#332), the SW2021 Chinese industry pages with vendor data and the public vendor replay (#333/#335; guest only shows the #397 "暂不提供" unavailable card, driven in `auth-gate`), and a switched-on vendor sync (`INDUSTRY_CN_VENDOR_ENABLED=1` + `GILDATA_API_KEY` + `CRON_SECRET`, migration locked in #328; the `job_disabled` 403 branch needs a cron secret, which launch pins empty) all need an admin session over a migrated Supabase. Only the signed-out refusals are driven (`auth-gate`): `/admin/sources` → `/login?next=/admin/sources`, vendor API 403 `unlicensed`, vendor cron 503 `cron_unavailable`.
- Analyst report board with data and the switched-on Feishu overview (#338/#339/#341): need a signed-in owner of the bound Feishu group, the `FEISHU_SIMULATION_*` env and a migrated Supabase; only the signed-out / switched-off states are driven (`auth-gate`). Excel/Bitable simulation report with shared login (#345, migration locked in #346; score refresh before the report #348): switched-on formal export, report upload/download, `/auth/go/[token]` shared login, shared-login revoke and `POST /api/integrations/feishu/scores/refresh` need the ingest flag / `FEISHU_SHARED_LOGIN_TOKEN` / connector token, a signed-in simulation account and a migrated Supabase (plus storage); only the switched-off 404s, unconfigured `/auth/go` 404, guest file 404 and gate login redirect are driven (`auth-gate`). The connector side of that report is driven offline by `scripts/feishu.sh` (`features/feishu-report.md`): export command, report requests, score refresh before the report, upload and card. Since #426 the connector separates public links from the connector API: the driver sets `FEISHU_PUBLIC_SITE_URL=https://daoplatform.ai` and checks that both card buttons point at that public site, and `FEISHU_MARKET_ORIGIN` at the loopback fixture, checking that fallback daily bars and security names carry no connector token (23 checks). Not driven: the real public sites, the Osborn Alpha public sites, an invalid or unset `FEISHU_PUBLIC_SITE_URL`, DaoPlatform navigation / receipt links (`/analyst/positions`), the default market origin `https://osbornalpha.com` and the redirect rule that drops the token. Not provable here: a real Feishu group and custom bot, the real LLM, external provider inputs, the Bitable sync and the scheduled 16:30 run. CSI 300 / STAR 50 facts-scope universes (#336/#337/#340) are cron/admin-only.
- Data rights (#387, phase 1a): quotes, K-lines and the flows / holders / consensus / calendar / financials routes are served only to admins (`audience: 'admin'` in `src/lib/sources/catalog.ts`; decision in `src/lib/sources/audience.ts`). Guest and gate modes have no session, so they only prove the refusal (403 `source_restricted`, `Cache-Control: private, no-store`, no prices / bars) and the UI states without data. **Admin and signed-in non-admin viewers are not driveable here**: `viewerLevel()` needs a real Supabase session plus `profiles.role`, and the repo has no local test login; an admin still getting quotes / K-lines is therefore not proven by this skill. Because the refusal happens before any upstream call, these checks no longer depend on Eastmoney / Sina / Tencent being reachable.
- DataGateway/Wind quotes need `DATAGATEWAY_*`; they are admin-only too.
- Security hardening 3/6 (#404): admin two-factor (TOTP enrol / verify / remove in the `/settings` security card, `src/components/SecurityCard.tsx`; every `/admin`, `/research`, `/api/admin`, `/api/research` and `/api/brief/send` request from an admin without an `aal2` session is sent to `/settings?next=…#security` or answered 403 `mfa_enrollment_required` / `mfa_verification_required`), a working `POST /api/admin/mfa` reset, and the shared-account switch confirmation page on `/auth/go/[token]` (shown to a browser already signed into another account) all need a real Supabase with MFA and a signed-in (admin) user. Only the signed-out refusals are driven (`auth-gate`): `POST /api/admin/mfa` cross-site 403 / signed out 401 `reset_denied`, and `POST /auth/go/<token>` 404 while shared login is off.
- Copilot citation contract (#416, opt-in `COPILOT_CITATIONS_ENABLED=1`, `src/lib/copilot/citation/`): with it on, `/api/copilot` appends the `copilot-citation/1` prompt asking for `{{ev:F1}}` / `{{ev:L1}}` / `{{calc:…}}` markers after figures, validates each figure deterministically against the run's evidence rows (sourced / derived / live / unsourced / mismatch), streams `answer` and `provenance` events, and the `/copilot` page annotates the answer with the provenance summary, cited-sources and calculation panels (`AnswerWithProvenance`, `CitedSources`, `CalcPanel`) and stores citations in the trace / archived output. The answer itself needs LLM credentials and a session, so none of this is driveable here. With the flag off (the default, and pinned empty by `launch.sh`), the page note is the old `回答中的数字暂不带出处…`, which `frozen` checks after `/skills` → `/copilot#methods`.
- Research read source audience (#423): document lists, single documents, pages, files and citations (`/api/documents/*`, `/api/citations/*`, `listedDocs()` in `src/lib/documents/read-route.ts`), filing bindings (`src/lib/documents/by-filing.ts`), evidence resolution (`/api/evidence/resolve`, `src/lib/evidence/{audience,resolve,index}.ts`), topic dossiers (`src/lib/topics/{public-read,masking}.ts`: restricted evidence masked as `withheld` / `source_restricted`), company events / overview / tracking (`src/lib/company/`) and issuer industries (`/api/entities/[issuerId]/industries`) now apply the caller's source audience; audience-dependent responses are `private, no-store`. The Company Research F3 source drawer (`src/components/company/f3-source-drawer.tsx`) treats a 403 document read as restricted and no longer shows the `打开原文 ↗` link on a restricted drawer. Driveable locally: only gate mode `GET /api/documents/600519.SH?source=cninfo` and `/api/documents/00700.HK?source=hkexnews` → 403 `{"error":"source_restricted"}`, `private, no-store` (driven in `auth-gate`); in guest mode the missing Supabase env makes `getAnonSupabase()` throw first, so the same requests answer 500 `documents read failed`. Everything else needs document, issuer or topic rows from a migrated Supabase (locally 500, file 401, resolve 401) and is not driven.
- Entity-master read switch (#420, `ENTITY_MASTER_READ`, `src/lib/ontology/read-mode.ts`): only the exact value `ontology` moves issuer resolution (`/api/entities/resolve`, `src/lib/entities/resolve.ts`), security-master search (`searchSecurities` → `search_securities_v2`) and the company directory (`/api/companies`, `/intel/companies`) from `issuer_securities` to the `entity_master_securities` view (migration `20261229110000_search_securities_v2.sql`); unset, `legacy` and any other value keep the legacy path. All three reads need a migrated Supabase, so neither mode is driveable here: guest search stays on `developer-fallback`, gate search answers 503 `security_master_unavailable`, `/api/entities/resolve?ticker=…` 500 `resolve failed` and `/api/companies` 500 `directory unavailable` in both modes, the same with `ENTITY_MASTER_READ=ontology` (seen 2026-12-21). No driven check depends on the flag, so `launch.sh` does not pin it.
- Feishu backup-model chain (#421, `integrations/feishu/feishu-llm.mjs`): `FEISHU_LLM_FALLBACK_MODEL` now takes up to 8 comma-separated Model Studio models sharing one origin and key; a 403 `AllocationQuota.FreeTierOnly` (free quota spent) moves the same request to the next listed model and skips the spent one for six hours, other 403s still end the request, and when every listed model is spent the connector behaves as for arrears (one local retry, then local only). This is the real-model cloud fallback, which the offline driver replaces with canned model functions, so it is not driven (`features/feishu-report.md`).
- Feishu preferred hosted model (#428/#429, `integrations/feishu/feishu-llm.mjs`, `feishu-formal.mjs`, `feishu-workflow.mjs`): off unless `FEISHU_LLM_PRIORITY_ENABLED=true` plus `FEISHU_LLM_PRIORITY_BASE_URL` (must end in `/v1`; plain `http://` only for loopback or with `FEISHU_LLM_PRIORITY_ALLOW_INSECURE=true`), `_MODEL` and `_API_KEY`; an invalid configuration is logged at startup and the local model keeps serving. When on, the preferred OpenAI-compatible model is tried before the local one (`reasoning_effort` `low`…`max`, default `medium`); if it has not answered after `FEISHU_LLM_PRIORITY_LOCAL_AFTER_MS` (default 6 s, at most half of `FEISHU_LLM_TIMEOUT_MS`) the local model starts too and the first answer wins; a disconnect or error status hands the request to the local model (then the #421 backup) and pauses the preferred model for one minute, three slow answers in a row do the same, and an answer that fails validation or is refused is not retried elsewhere. The preferred model receives the current message, the asker's last three rounds of conversation (#429), recent public group exchanges and the summary of the proposal asked about, with Feishu IDs, phone numbers, emails and links removed and history turns that look like credentials dropped; a current message that looks like a credential stays local. The backup model still gets only the current message. A hosted reply that states counts, ratios or record status it was not shown is replaced by the fixed question 「你要核对本群待办，还是某位分析师的建议、评分、模拟成交或持仓？」, while concept and process explanations pass; #429 narrowed this check, and it applies to the 百炼 backup too. Each group is told once that its messages now go to the preferred model first (the preferred-model notice also covers the older backup notice). This is real-model routing behind canned model functions in the offline driver, so it is not driven (`features/feishu-report.md`).
- Ontology snapshot sync and market-column plan (#415: `classification_scheme` and `mic` vocab `version` 1 → 2, source commit recorded in `src/lib/ontology/{SOURCE.md,core.lock.json,core/VERSION.json}`, plan `docs/superpowers/plans/2026-12-18-market-column-normalization.md`): data layer / docs only, no user surface.
- Region-gated platform LLMs and the Copilot fallback opt-in (#394: `x-vercel-ip-country` → mainland / other provider lists in `src/lib/llm/region.ts`, `allowPlatformFallback` in `/api/llm/settings`), CN facts file-grade release (#396, `FACTS_CN_FILE_GRADE`), SEC US universes and the RLS-gated security-master reads (#398, `SEC_US_UNIVERSE_ENABLED`; guest `/api/search` stays on `developer-fallback`), the entity-master projection / backfills (#399/#409/#410, `src/lib/ontology/`) and US macro series from official sources (#402, cron `macro-sync`) need LLM keys, a migrated Supabase or cron secrets; none is driveable here.

Keep the feature map honest as the app changes: run `/maintain-verification-skill`.
