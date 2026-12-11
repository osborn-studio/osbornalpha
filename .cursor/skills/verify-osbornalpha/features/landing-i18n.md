# Public pages: landing, about, pricing + zh/en i18n (#372)

Public home at `/` (`src/app/page.tsx`), about at `/about` (`src/app/about/page.tsx`), pricing at `/pricing` (`src/app/pricing/page.tsx`), all inside `src/components/landing/PublicShell.tsx`; English variants at `/en`, `/en/about`, `/en/pricing` (middleware rewrite + `x-app-locale`, no `[locale]` segment). The read-only endpoint `GET /api/public/landing` (`src/app/api/public/landing/route.ts` → `src/lib/public-landing/read.ts`) serves the same figure and coverage counts. The `/design` showcase was deleted in #368 (now 404, driven in `frozen`).

## Sub-features
- Title `OsbornAlpha · 会给出处的 AI 研究助理` / `OsbornAlpha · An AI research assistant that shows its sources`; `html[lang]` `zh-CN` / `en`; hero `h1` with the same claim; shell link `OsbornAlpha`, nav `定价 / 关于 / 中文·EN / 登录 / 注册` (signed in: `进入研究`).
- One licensed figure with its source (`FigureWithSource`, US CPI YoY from the macro archive: publisher, series, observation, archive time, content hash, original link). Without a readable archive it fails closed to `暂不可用 — 现在读不到这个数字。…` / `Unavailable — this number cannot be read right now. …` with no number and no source rows.
- Three research-chain cards (宏观 / 行业 / 公司) with a coverage line each (`CoverageLine`: series count, SIC + Shenwan industry count, company count, as-of date); unreadable → `暂不可用` / `Unavailable`.
- Pricing: Free `¥0` / `$0` and Pro; Pro shows a price and an upgrade link only when both `NEXT_PUBLIC_PRO_PRICE_DISPLAY_ZH` and `_EN` are set, otherwise `邀请制` / `By invitation` (plus `NEXT_PUBLIC_CONTACT_EMAIL` if set). The daily-limit table reads `PLAN_LIMITS` (`src/lib/billing/public-limits.ts`): assistant 20/100, macro explanations 5/50, topic summaries only when topics are open.
- `GET /api/public/landing` → 200 `{figure, coverage:{macroSeries, industries, companies}}`, each part `{status:"ok",…}` or `{status:"unavailable"}`, `Cache-Control: public, s-maxage=600`; every other method → 405 `Allow: GET`.
- `/`, `/about`, `/pricing` are public in the middleware (stay public with the gate on).

## How to get to it (user POV)
Open the site root (an English reader opens `/en`), read the hero and the figure, then click `查看定价` / `See pricing` (or `定价` in the header) and `关于`.

## Driving it with CDP browser + HTTP
`node $S/drive.mjs landing` (guest and gate). For zh (`/`) then en (`/en`) in one zh-CN context: 200 at that path, the exact title, `html[lang]`, the hero h1 and the `OsbornAlpha` link; the figure fails closed (unavailable text, no `#landing-figure-source`); exactly three `暂不可用` / `Unavailable` coverage lines. It then clicks the landing's own `查看定价` / `See pricing` link and checks it lands on `/pricing` / `/en/pricing` (no login redirect) with h1 `定价` / `Pricing`, the Free price, Pro `邀请制` / `By invitation` with no link, and the limit table exactly `[助理提问 20 100], [宏观解读 5 50]`. Then `/about` → 200 with title `关于 · OsbornAlpha`, `GET /api/public/landing` (all four parts unavailable + cache header; body in `api-public-landing-<mode>.json`) and `POST` → 405. Screenshots `landing-zh.png`, `landing-en.png`, `pricing-zh.png`, `pricing-en.png`, `about-zh.png`.

## Gotchas
- Neither mode has a readable Supabase (guest: none; gate: dead port), so only the fail-closed figure/coverage state is provable. The figure with its real source and real coverage counts needs a migrated Supabase with the macro archive and the industry/company tables.
- `launch.sh` pins `NEXT_PUBLIC_PRO_PRICE_DISPLAY_ZH/_EN` and `NEXT_PUBLIC_CONTACT_EMAIL` empty so a dotenv cannot switch Pro to a priced plan. The limit numbers come from `src/lib/billing/quota.ts`; if that table changes, update the expected rows rather than loosening the check.
- The brand is `OsbornAlpha` on public pages (the app top bar still renders `osbornalpha`); `launch.sh` / `doctor.sh` match it case-insensitively.
- A checkout before #372 fails the title, figure, coverage and pricing checks (old landing, no `/pricing`); use that checkout's own skill copy.
