# Market-data & search API (quotes admin-only since #387)

REST quote snapshots `GET /api/quote/<ticker>`, `GET /api/quote/batch?tickers=a,b,c` (≤40) and K-lines `GET /api/kline/<ticker>?range=`, plus the security search `GET /api/search?q=&limit=` used by the watchlist.

Since #387 (data rights, phase 1a) every quote / K-line source (Eastmoney, Sina, Tencent, TWSE, DataGateway/Wind, EODHD, Tushare) is `audience: 'admin'` (`src/lib/sources/catalog.ts`). `viewerLevel()` (`src/lib/sources/audience.ts`) is `anon` without a Supabase session, so the provider cascade is filtered to nothing and the route answers **403 `{"error":"source_restricted"}`** with `Cache-Control: private, no-store` (`src/lib/sources/route.ts`) before any upstream call. The same refusal applies to `/api/flows/<t>`, `/api/holders/<t>`, `/api/consensus/<t>`, `/api/calendar/<t>` and `/api/financials/<t>`. `/api/diag/tushare` was removed (404). An admin session gets the old behaviour (quote JSON with `price`, K-line `bars`); that is not driveable locally (see SKILL.md Limits).

## Sub-features
- Single quote, batch quote, K-line (1d / 1y / 1m), anonymous caller: 403 `{"error":"source_restricted"}`, no `price` / `quotes` / `bars`, `private, no-store`.
- Unknown ticker, anonymous caller: the audience check runs first, so also 403 `source_restricted` (no 404 lookup).
- Before #387 an anonymous caller got 200 with the live quote; a 200 with a price for an anonymous caller is now a gate failure.
- Search: an empty `q` gives `{source:"empty"}`; `limit` outside 1–30 gives 400 `invalid_limit`; `q` over 80 chars gives 400 `invalid_query`. Without Supabase it returns `developer-fallback` in dev, or 503 `security_master_unavailable` in production. With an unreachable Supabase it returns 503.

## How to get to it (user POV)
An external integrator curls the endpoints. The web UI (watchlist, portfolio) consumes the same quote / K-line routes and shows no prices when they are refused.

## Driving it with HTTP
`node $S/drive.mjs quote-api` (guest and gate; both are anonymous). It checks `/api/quote/600519.SH`, `/api/quote/batch?tickers=600519.SH,00700.HK,AAPL,2330.TW`, three K-line URLs, the five other admin-only market routes, `/api/diag/tushare` 404 and `/api/quote/NOTAREAL999.SH`, each for exactly 403 `{"error":"source_restricted"}` + `private, no-store`; then `/api/search?q=腾讯` (guest: 00700.HK in results; gate: 503 `security_master_unavailable`) and `/api/search?q=AAPL&limit=99` (400). Bodies and cache headers are saved as `api-market-data-<mode>.json`. Manual probe: `curl -si http://127.0.0.1:3107/api/quote/600519.SH`.

## Gotchas
- The refusal does not depend on outbound internet or on upstream providers: it happens before any provider call. A 200 here is a gate problem, not an upstream one.
- Batch with an empty `tickers` returns 200 with empty `quotes` before the viewer check (no data), so it is not used as a refusal check.
- Batch silently truncates to 40 tickers instead of returning an error.
