# EdgeOne Pages Deployment

This project is a Next.js full-stack app with API routes and Supabase SSR auth. Deploy it to Tencent EdgeOne Pages/Makers as a Next.js project, not as a static export.

## Recommended Path: GitHub Import

1. Push the latest `main` branch to GitHub.
2. Open EdgeOne Pages/Makers.
3. Create a project by importing:

```text
https://github.com/gilosbornhello/stock-monitor
```

4. Select the deployment branch:

```text
main
```

5. Use these build settings:

```text
Framework: Next.js
Install command: npm install
Build command: npm run build
Output directory: leave empty / framework default
Node.js version: 20 or 22
```

6. Add environment variables before the first production deployment.

## Required Environment Variables

```text
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
NEXT_PUBLIC_APP_URL
LLM_PROVIDER=deepseek
LLM_MODEL=deepseek-v4-flash
DEEPSEEK_API_KEY
LLM_DAILY_COST_LIMIT_MICRORMB=8800000
LLM_USD_CNY_MICROS=7200000
LLM_RESERVATION_TTL_SECONDS=300
```

### CN financial facts

Leave `FACTS_CN_FILE_GRADE` unset or set to `0` in every environment.
Only the exact string `1` enables file-grade disclosure for linked CN filings
missing a per-value PDF locator. Base evidence checks and source audience
rules still apply independently. Keep this disabled after merge until the
owner approves display rights.

Optional data-provider variables:

```text
TUSHARE_TOKEN
ALPHAVANTAGE_API_KEY
```

For production, set:

```text
NEXT_PUBLIC_APP_URL=https://YOUR_DOMAIN
```

## Domain

After the preview deployment is verified, add your custom domain in EdgeOne Pages/Makers domain management.

Recommended setup:

```text
stock.YOUR_DOMAIN
```

If your DNS is already hosted in Tencent EdgeOne DNS, add the domain there and follow the CNAME/verification record shown by the EdgeOne console. Enable HTTPS after ownership verification.

## Cron Routes

See `vercel.json` for the active cron definitions. Do not assume the deployment platform reads that schedule format. The frozen `daily-radar`, `daily-brief`, and `research-daily` jobs must not be recreated in another scheduler.

## Local Preflight

Run before deploying:

```bash
npm install
npm run typecheck
npm run build
npm run preflight:release
```

Run the release preflight only with secrets injected by the deployment environment. It verifies the selected provider/model, reviewed pricing, and presence of the service-role key without printing any secret. Placeholder values are acceptable only for an isolated build check; they must never be promoted or used for release preflight.

## Notes

- EdgeOne Pages/Makers supports Next.js full-stack deployments, including App Router, API routes, SSR, ISR, SSG, React Server Components, and route handlers.
- The app still depends on Supabase and third-party APIs at runtime; EdgeOne hosts the app but does not replace those services.
- For reliable access in both mainland China and overseas, prefer an EdgeOne-managed custom domain with HTTPS enabled.
