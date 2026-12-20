# Frozen and retired surfaces (#368/#372)

#368 froze the legacy product line in one route table, `src/lib/frozen/routes.ts`, enforced by `src/middleware.ts` **before** the auth gate (so the same in guest and gate mode, also under `/en`): frozen pages are rewritten to the app 404 page (`src/app/not-found.tsx`, HTTP 404, URL unchanged), frozen APIs answer 404 `{"error":"not_found"}`. It also deleted the hard-coded `/briefs` pages, the public `/design` showcase and the mock `GET /api/stocks/[ticker]`, and removed the `daily-radar` / `daily-brief` / `research-daily` crons from `vercel.json`. #372 removed every link into them (guarded by `src/lib/frozen/no-dangling-links.test.ts`), cut the navigation to five items and made `/skills` redirect to the assistant.

## Sub-features
- Frozen pages: `/radar`, `/backtest`, `/research` (prefixes) and exactly `/tools`, plus `/tools/primary` → 404 `页面不存在` / `Page not found`. `/tools/dcf` is **not** frozen (DCF entry kept).
- Frozen APIs: `/api/radar`, `/api/backtest`, `/api/signals`, `/api/perspectives`, `/api/brief`, `/api/research`, `/api/cron/{daily-brief,daily-radar,research-daily}` (prefixes) → 404 `{"error":"not_found"}`.
- Deleted: `/briefs`, `/briefs/[date]`, `/design` → 404; `/api/stocks/[ticker]` → 404 (no `source:"mock"` stock).
- `/skills` → `/copilot#methods` (the assistant page: source notice `回答中的数字暂不带出处…`, `方法` list). Since #416 this notice is the citations-off text (`citation.disabled`, `COPILOT_CITATIONS_ENABLED` unset or not `1`); with `COPILOT_CITATIONS_ENABLED=1` the same `role="note"` shows the citation guide `数字标明出处、推算、实时或无出处。点按带下划线的数字可查看详情。` instead.
- App top bar (`src/components/nav/nav-items.ts`, `nav` named `主导航` / `Main navigation`): `研究 /macro · 助理 /copilot · 自选 /watchlist · 我的投资 /portfolio · 设置 /settings`; no link to a frozen or deleted page (checked on `/macro` in the `macro` journey).

## How to get to it (user POV)
An old bookmark or link to 雷达 / 回测 / 研报日报 / 工具 / 简报 / 设计 opens the 404 page; the 技能 page sends the user to 助理 → 方法.

## Driving it with CDP browser + HTTP
`node $S/drive.mjs frozen` (guest and gate). It opens `/radar`, `/backtest`, `/research`, `/research/daily`, `/tools`, `/tools/primary` and `/en/radar` (English 404) and checks HTTP 404 at the same URL with the 404 heading; guest also `/design`, `/briefs` and `/briefs/2026-12-01` (404), gate checks those three now redirect to `/login?next=<path>` (no longer public). It requests the nine frozen API paths (404 `not_found`) and `GET /api/stocks/AAPL` (404, no mock), bodies in `api-frozen-<mode>.json`. Guest only: opens `/skills` and checks it lands on `/copilot#methods` with the `方法` heading, a non-empty method list and the source notice. Screenshots `frozen-radar-<mode>.png`, `skills-to-copilot-guest.png`. The nav check lives in `macro` (`checkAppNav`).

## Gotchas
- `/design` and `/briefs` are deleted, not frozen, and `/design` left `PUBLIC_PATHS`: in gate mode the middleware sends them to `/login?next=<path>` before Next can 404, so their 404 is checked in guest mode only. Frozen paths 404 in both modes because the frozen check runs before the gate.
- The assistant-notice check assumes citations are off. `launch.sh` pins `COPILOT_CITATIONS_ENABLED=` empty, so a checkout dotenv or inherited value cannot switch the citation contract (#416) on; before that pin, an inherited `COPILOT_CITATIONS_ENABLED=1` made this one check fail (seen 2026-12-21). The annotated answers themselves need an LLM and are not driven (see SKILL.md Limits).
- The frozen surfaces' own code paths (radar, backtest, signals, perspectives, research daily) are not exercised; they are frozen on purpose. S4/S6 evaluator scripts and data are untouched by #368 and not covered here.
