#!/usr/bin/env node
// osbornalpha journey driver. Drives the running instance like a user:
// browser journeys over CDP (headless Chrome started by launch.sh), API journeys over plain HTTP.
// Every journey writes screenshots / response bodies into the evidence dir and appends to results.json.
//
// Usage (from anywhere; resolves @playwright/test from the repo's node_modules):
//   node .cursor/skills/verify-osbornalpha/scripts/drive.mjs <journey...|all>
// Journeys: landing watchlist stock quote-api auth-gate macro intel-hub frozen   ("all" = every journey valid for the current mode)
// Env: OSB_PORT, OSB_CDP_PORT, OSB_RUN_DIR (same defaults as env.sh); OSB_EVIDENCE_DIR overrides the dir launch.sh chose.
// Exit code: 0 if every check passed, 1 otherwise. Never weakens a check to pass.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../..');
const { chromium } = createRequire(path.join(repoRoot, 'package.json'))('@playwright/test');

const PORT = process.env.OSB_PORT ?? '3107';
const CDP = `http://127.0.0.1:${process.env.OSB_CDP_PORT ?? '9333'}`;
const BASE = `http://127.0.0.1:${PORT}`;
const RUN_DIR = process.env.OSB_RUN_DIR ?? `/tmp/osbornalpha-verify-${PORT}`;
const MODE = fs.existsSync(`${RUN_DIR}/mode`) ? fs.readFileSync(`${RUN_DIR}/mode`, 'utf8').trim() : 'guest';
const EVIDENCE = process.env.OSB_EVIDENCE_DIR
  ?? (fs.existsSync(`${RUN_DIR}/evidence_dir`) ? fs.readFileSync(`${RUN_DIR}/evidence_dir`, 'utf8').trim() : null);
if (!EVIDENCE) { console.error('drive: no evidence dir (run scripts/launch.sh first or set OSB_EVIDENCE_DIR)'); process.exit(2); }
fs.mkdirSync(EVIDENCE, { recursive: true });
const verifierSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim();
const productShaFile = path.join(RUN_DIR, 'product_sha');
const productSha = fs.existsSync(productShaFile) ? fs.readFileSync(productShaFile, 'utf8').trim() : null;


const results = [];
let current;
// `upstream: true` marks a failure whose cause the driver proved is an external data provider (e.g. /api/kline → 503
// provider_unavailable). It is still a FAIL and still counts against the exit code; the flag only labels it in the summary.
function check(name, pass, detail = '', { upstream = false } = {}) {
  const up = !pass && upstream;
  current.checks.push({ name, pass: !!pass, detail: String(detail).slice(0, 400), ...(up ? { upstreamUnavailable: true } : {}) });
  console.log(`  ${pass ? 'PASS' : up ? 'FAIL[upstream-unavailable]' : 'FAIL'} ${name}${detail ? ` — ${String(detail).slice(0, 160)}` : ''}`);
}
const save = (name, data) => fs.writeFileSync(path.join(EVIDENCE, name), typeof data === 'string' ? data : JSON.stringify(data, null, 2));
const shot = (page, name) => page.screenshot({ path: path.join(EVIDENCE, `${name}.png`), fullPage: false });
async function getJson(url) {
  const r = await fetch(BASE + url, { redirect: 'manual', signal: AbortSignal.timeout(60_000) });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text.slice(0, 500); }
  return { status: r.status, location: r.headers.get('location'), body };
}

// Data rights (#387, phase 1a): every quote source (Eastmoney / Sina / Tencent / TWSE / DataGateway / Tushare) is audience
// `admin` (src/lib/sources/catalog.ts), and viewerLevel() (src/lib/sources/audience.ts) is `anon` whenever there is no Supabase
// session — guest mode has no Supabase, gate mode points it at a dead port. So the quote / K-line cascades are filtered to
// nothing and the routes refuse with 403 {"error":"source_restricted"} + Cache-Control: private, no-store
// (src/lib/sources/route.ts), before any upstream call. Neither mode can sign in, so an admin viewer is not driveable here.
async function getMarket(url) {
  const r = await fetch(BASE + url, { redirect: 'manual', signal: AbortSignal.timeout(60_000) });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text.slice(0, 500); }
  return { url, status: r.status, cacheControl: r.headers.get('cache-control'), body };
}
const restricted = (r) => r.status === 403 && r.body && typeof r.body === 'object' && JSON.stringify(r.body) === '{"error":"source_restricted"}'
  && /private/.test(r.cacheControl ?? '') && /no-store/.test(r.cacheControl ?? '');
const show = (r) => `${r.status} ${r.cacheControl} ${JSON.stringify(r.body).slice(0, 160)}`;
// Records every quote / K-line response the page itself receives (status + parsed body), to prove the UI got no market data.
function recordMarket(page, sink) {
  page.on('response', async (r) => {
    const u = new URL(r.url());
    if (u.origin !== BASE || !/^\/api\/(quote|kline)(\/|$)/.test(u.pathname)) return;
    // Read the raw text: the page discards error bodies (batch-request.ts), and Chromium may already have released them,
    // so a body that cannot be read is recorded as unavailable instead of being guessed.
    let body = null, bodyRead = false; try { const t = await r.text(); bodyRead = true; try { body = JSON.parse(t); } catch { body = t.slice(0, 300); } } catch {}
    sink.push({ path: u.pathname + u.search, status: r.status(), cacheControl: r.headers()['cache-control'] ?? null, bodyRead, body });
  });
}
// #397: a viewer who may not see quotes no longer sends /api/quote/batch at all (src/lib/hooks/useQuote.ts:175-176,298),
// so record the requests too: "no response" alone could also mean a request that never got an answer.
function recordMarketRequests(page, sink) {
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.origin !== BASE || !/^\/api\/(quote|kline)(\/|$)/.test(u.pathname)) return;
    sink.push({ path: u.pathname + u.search, method: r.method() });
  });
}
// The page-observed response must be 403 + private, no-store; when its body is readable it must be exactly {"error":"source_restricted"}.
// The exact body is also checked over plain HTTP in quote-api and by the direct K-line probes in stock.
const uiRestricted = (x) => x.status === 403 && /private/.test(x.cacheControl ?? '') && /no-store/.test(x.cacheControl ?? '')
  && (!x.bodyRead || JSON.stringify(x.body) === '{"error":"source_restricted"}');
const bodySummary = (xs) => JSON.stringify([...new Set(xs.map((x) => `${x.path.split('?')[0]} ${x.status} ${x.cacheControl} ${x.bodyRead ? JSON.stringify(x.body).slice(0, 60) : '(body unavailable)'}`))]);
const carriesData = (x) => {
  const b = x.body;
  if (!b || typeof b !== 'object') return false;
  if (typeof b.price === 'number' || (Array.isArray(b.bars) && b.bars.length > 0)) return true;
  return !!b.quotes && Object.values(b.quotes).some((q) => q && typeof q.price === 'number');
};
// A rendered price like "¥1,234.50", "$190.20", "HK$402.00": a currency sign followed by a digit.
const PRICE_RE = /(?:HK\$|US\$|[¥$€£])\s?\d/;

let browser;
async function newCtx(locale = 'zh-CN') {
  browser ??= await chromium.connectOverCDP(CDP);
  // Fresh incognito-like context per journey = fresh guest (empty localStorage).
  return browser.newContext({ locale, viewport: { width: 1440, height: 900 } });
}

// Shared research chain (#254; 02 href is `/intel/industries?scheme=sic` since #266, `src/components/research-ui/{chain.ts,ResearchChain.tsx}`), rendered by the (app) layout
// under the top bar on /macro, /intel/* and /stock/*. Since #372 a closed step is omitted, not shown as "not served": guest has no
// service-role Supabase, so the foreign-research public flag (#252/#260) and the topics flag (#278; launch.sh pins TOPICS_ENABLED /
// TOPICS_E2E_FIXTURES empty) are off, and the chain is exactly the three links 01 macro → 02 industry → 03 company.
const CHAIN = {
  zh: { label: '研究链', steps: { macro: '宏观策略', industry: '行业研究', company: '公司研究' } },
  en: { label: 'Research chain', steps: { macro: 'Macro strategy', industry: 'Industry research', company: 'Company research' } },
};
const CHAIN_LINKS = { macro: '/macro', industry: '/intel/industries?scheme=sic', company: '/intel/companies' };
const squash = (t) => t.replace(/\s+/g, '');  // innerText of the badge spans has no separators
async function checkResearchChain(page, tag, lang, currentId) {
  const L = CHAIN[lang];
  const nav = page.getByRole('navigation', { name: L.label, exact: true });
  await nav.waitFor({ timeout: 20_000 }).catch(() => {});
  const navCount = await nav.count();
  const all = navCount === 1 ? await nav.locator('a').evaluateAll((as) => as.map((a) => ({ href: a.getAttribute('href'), text: a.innerText.replace(/\s+/g, ''), current: a.getAttribute('aria-current') }))) : [];
  const want = Object.entries(CHAIN_LINKS);
  const linksOk = all.length === 3 && want.every(([id, href], i) => all[i]?.href === href && all[i].text.startsWith(`0${i + 1}`)
    && all[i].text.includes(squash(L.steps[id])) && all[i].current === (id === currentId ? 'page' : null));
  const leftovers = navCount === 1 ? await nav.locator('[data-chain-state], a[href^="/intel/foreign-research"], a[href^="/intel/topics"]').count() : -1;
  check(`${tag}: research chain "${L.label}" — exactly 01-03 linked (${currentId} current), closed 04/05 omitted (#372)`,
    navCount === 1 && linksOk && leftovers === 0, JSON.stringify({ navCount, links: all, leftovers }));
}

// Signed-in app top bar (#372): five items — research, assistant, watchlist, portfolio, settings — and no link to a frozen
// or deleted surface anywhere on the page (#368: /radar /backtest /research /tools /tools/primary frozen; /briefs /design deleted;
// /skills now redirects to the assistant).
const APP_NAV = {
  zh: { label: '主导航', items: [['/macro', '研究'], ['/copilot', '助理'], ['/watchlist', '自选'], ['/portfolio', '我的投资'], ['/settings', '设置']] },
  en: { label: 'Main navigation', items: [['/macro', 'Research'], ['/copilot', 'Assistant'], ['/watchlist', 'Watchlist'], ['/portfolio', 'Portfolio'], ['/settings', 'Settings']] },
};
const RETIRED_LINKS = 'a[href="/radar"], a[href^="/radar/"], a[href^="/radar?"], a[href^="/backtest"], a[href="/research"], a[href^="/research/"], a[href^="/research?"], '
  + 'a[href="/tools"], a[href^="/tools/primary"], a[href^="/briefs"], a[href^="/design"], a[href^="/skills"]';
async function checkAppNav(page, tag, lang) {
  const N = APP_NAV[lang];
  const nav = page.getByRole('navigation', { name: N.label, exact: true });
  const navCount = await nav.count();
  const got = navCount === 1 ? await nav.locator('a').evaluateAll((as) => as.map((a) => [a.getAttribute('href'), a.innerText.trim()])) : [];
  check(`${tag}: top bar "${N.label}" has exactly the five #372 items ${N.items.map((x) => x[1]).join(' / ')}`,
    navCount === 1 && JSON.stringify(got) === JSON.stringify(N.items), JSON.stringify({ navCount, got }));
  const retired = await page.locator(RETIRED_LINKS).evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  check(`${tag}: no link to a frozen or deleted page (#368/#372)`, retired.length === 0, JSON.stringify(retired));
}

const journeys = {
  // Public home, about and pricing (#372) in zh and en. With no Supabase in either mode (gate points at a dead port) the
  // licensed figure and the three coverage counts cannot be read, so they fail closed to "unavailable" — never a made-up number.
  async landing() {
    const ctx = await newCtx('zh-CN'); const page = await ctx.newPage();
    const LP = {
      zh: { path: '/', title: '会给出处的 AI 研究助理', figureDown: '暂不可用 — 现在读不到这个数字', unavailable: '暂不可用', pricingLink: '查看定价',
        pricingPath: '/pricing', pricingHeading: '定价', freePrice: '¥0', invite: '邀请制', limits: [['助理提问', '20', '100'], ['宏观解读', '5', '50']] },
      en: { path: '/en', title: 'An AI research assistant that shows its sources', figureDown: 'Unavailable — this number cannot be read right now', unavailable: 'Unavailable',
        pricingLink: 'See pricing', pricingPath: '/en/pricing', pricingHeading: 'Pricing', freePrice: '$0', invite: 'By invitation', limits: [['Assistant requests', '20', '100'], ['Macro explanations', '5', '50']] },
    };
    for (const lang of ['zh', 'en']) {
      const L = LP[lang];
      const r = await page.goto(BASE + L.path, { waitUntil: 'networkidle' });
      check(`GET ${L.path} → 200`, r?.status() === 200 && new URL(page.url()).pathname === L.path, `${r?.status()} ${page.url()}`);
      check(`${lang} title is "OsbornAlpha · ${L.title}"`, (await page.title()) === `OsbornAlpha · ${L.title}`, await page.title());
      check(`<html lang="${lang === 'zh' ? 'zh-CN' : 'en'}">`, (await page.locator('html').getAttribute('lang')) === (lang === 'zh' ? 'zh-CN' : 'en'));
      check(`${lang} hero h1 "${L.title}" and brand "OsbornAlpha" visible`, await page.getByRole('heading', { level: 1, name: L.title, exact: true }).isVisible()
        && await page.getByRole('link', { name: 'OsbornAlpha', exact: true }).first().isVisible());
      const figure = page.locator('main figure');
      check(`${lang} sourced figure fails closed ("${L.figureDown}…", no number, no source rows)`, await figure.count() === 1
        && (await figure.innerText()).includes(L.figureDown) && await page.locator('#landing-figure-source, a[href="#landing-figure-source"]').count() === 0,
        (await figure.first().innerText().catch(() => '')).slice(0, 120));
      const cov = await page.locator('main').getByText(L.unavailable, { exact: true }).count();
      check(`${lang} three chain coverage lines say "${L.unavailable}"`, cov === 3, `count=${cov}`);
      await shot(page, `landing-${lang}`);
      // Follow the landing's own pricing link like a visitor.
      await page.getByRole('link', { name: L.pricingLink, exact: true }).click();
      await page.waitForURL((u) => u.pathname === L.pricingPath, { timeout: 30_000 }).catch(() => {});
      await page.getByRole('heading', { level: 1, name: L.pricingHeading, exact: true }).waitFor({ timeout: 30_000 }).catch(() => {});
      check(`${lang} "${L.pricingLink}" → ${L.pricingPath} (public, no login redirect) with h1 "${L.pricingHeading}"`, new URL(page.url()).pathname === L.pricingPath
        && await page.getByRole('heading', { level: 1, name: L.pricingHeading, exact: true }).isVisible(), page.url());
      const free = page.locator('article').filter({ has: page.getByRole('heading', { level: 2, name: 'Free', exact: true }) });
      const pro = page.locator('article').filter({ has: page.getByRole('heading', { level: 2, name: 'Pro', exact: true }) });
      check(`${lang} pricing: Free ${L.freePrice}; Pro "${L.invite}" with no price or upgrade link (display prices pinned empty)`,
        await free.count() === 1 && (await free.innerText()).includes(L.freePrice) && await pro.count() === 1 && (await pro.innerText()).includes(L.invite)
        && await pro.locator('a').count() === 0, (await pro.first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160));
      const rows = await page.locator('table tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('th,td')].map((c) => c.textContent.trim())));
      check(`${lang} pricing limits table = quota table (assistant 20/100, macro explanations 5/50; no topic row with topics off)`,
        JSON.stringify(rows) === JSON.stringify(L.limits), JSON.stringify(rows));
      await shot(page, `pricing-${lang}`);
    }
    const about = await page.goto(BASE + '/about', { waitUntil: 'networkidle' });
    check('GET /about → 200 public, title "关于 · OsbornAlpha"', about?.status() === 200 && new URL(page.url()).pathname === '/about'
      && (await page.title()) === '关于 · OsbornAlpha', `${about?.status()} ${page.url()} ${await page.title()}`);
    await shot(page, 'about-zh');
    // Read-only public endpoint behind the landing (#372).
    const api = await fetch(BASE + '/api/public/landing', { signal: AbortSignal.timeout(60_000) });
    let apiBody = null; try { apiBody = await api.json(); } catch {}
    save(`api-public-landing-${MODE}.json`, { status: api.status, cacheControl: api.headers.get('cache-control'), body: apiBody });
    const parts = [apiBody?.figure, apiBody?.coverage?.macroSeries, apiBody?.coverage?.industries, apiBody?.coverage?.companies];
    check('GET /api/public/landing → 200, figure + 3 coverage parts all {status:"unavailable"}, cache public s-maxage=600',
      api.status === 200 && parts.every((x) => x?.status === 'unavailable') && /public/.test(api.headers.get('cache-control') ?? '') && /s-maxage=600/.test(api.headers.get('cache-control') ?? ''),
      `${api.status} ${api.headers.get('cache-control')} ${JSON.stringify(apiBody)}`);
    const post = await fetch(BASE + '/api/public/landing', { method: 'POST', signal: AbortSignal.timeout(60_000) });
    check('POST /api/public/landing → 405 Allow: GET (read-only)', post.status === 405 && post.headers.get('allow') === 'GET', `${post.status} ${post.headers.get('allow')}`);
    await ctx.close();
  },

  async watchlist() {
    if (MODE !== 'guest') { check('watchlist journey needs guest mode', false, `mode=${MODE}`); return; }
    const ctx = await newCtx('zh-CN'); const page = await ctx.newPage();
    const TICKER = '300750.SZ', NAME = '宁德时代';
    await page.goto(BASE + '/watchlist', { waitUntil: 'networkidle' });
    // The 访客模式 banner only renders when Supabase IS configured and nobody is signed in; in guest
    // mode (Supabase unset) there is no banner, so assert the page itself instead.
    check('watchlist page heading "📋 股票池" visible', await page.getByText('📋 股票池').first().isVisible());
    const before = await page.evaluate(() => localStorage.getItem('stock-monitor:watchlist:v2'));
    check(`${TICKER} not in the default guest watchlist`, !(before ?? '').includes(TICKER) && await page.locator(`a[href="/stock/${TICKER}"]`).count() === 0);
    await shot(page, 'watchlist-1-initial');
    await page.getByRole('button', { name: '📋 看板' }).click();
    await page.getByRole('button', { name: '＋ 加入股票' }).first().click();
    const input = page.getByPlaceholder(/代码 \/ 名称/);
    await input.fill('300750');
    const result = page.getByRole('button', { name: new RegExp(`${NAME}.*${TICKER.replace('.', '\\.')}`) }).first();
    await result.waitFor({ timeout: 20_000 }).catch(() => {});
    check(`search "300750" offers ${NAME} ${TICKER}`, await result.isVisible());
    await shot(page, 'watchlist-2-search');
    await result.click();
    const card = page.locator(`a[href="/stock/${TICKER}"]`);
    await card.first().waitFor({ timeout: 10_000 }).catch(() => {});
    check(`card for ${TICKER} rendered exactly once`, await card.count() === 1, await card.count());
    check('post-add insight panel shown', await page.getByLabel(`已开始监控 ${TICKER}`).isVisible().catch(() => false));
    const stored = await page.evaluate(() => localStorage.getItem('stock-monitor:watchlist:v2'));
    save('watchlist-localStorage-after-add.json', stored ?? 'null');
    check(`localStorage stock-monitor:watchlist:v2 contains ${TICKER}`, (stored ?? '').includes(TICKER));
    // #387: with quotes admin-only the guest panel never receives a quote, so it must keep the "行情暂不可用" state and never
    // show a live move. Watch it for 40 s (the window the old live-quote check allowed) in case a quote leaks late.
    const insight = page.getByLabel(`已开始监控 ${TICKER}`);
    let insightText = ''; let liveMoveSeen = false;
    for (let i = 0; i < 40; i++) {
      insightText = await insight.innerText().catch(() => insightText);
      if (/当前(涨幅|跌幅|波动)/.test(insightText)) { liveMoveSeen = true; break; }
      await page.waitForTimeout(1000);
    }
    save('watchlist-post-add-insight.txt', insightText);
    check('post-add panel stays "已加入股票池，行情暂不可用。" for 40s and never shows a live move (#387: quotes admin-only)',
      !liveMoveSeen && insightText.includes('已加入股票池，行情暂不可用。'), insightText.replace(/\s+/g, ' '));
    await shot(page, 'watchlist-3-added');
    await page.getByRole('button', { name: '📊 表格' }).click();
    // #387: quotes are admin-only, so a guest never gets a batch quote. The post-add panel belongs to the add action and is gone
    // after a reload, so reload first (the ticker must persist), wait past the batch refetch window, then read the table and kanban.
    const quotes = [];
    const quoteReqs = [];
    recordMarket(page, quotes);
    recordMarketRequests(page, quoteReqs);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator(`a[href="/stock/${TICKER}"]`).first().waitFor({ timeout: 30_000 }).catch(() => {});
    check(`${TICKER} persists after reload`, await page.locator(`a[href="/stock/${TICKER}"]`).count() === 1);
    await page.waitForTimeout(20_000);
    await page.getByRole('button', { name: '📊 表格' }).click();
    await page.locator('table tbody tr', { hasText: TICKER }).first().waitFor({ timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(3_000);
    const rows = await page.locator('table tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('th,td')].map((c) => c.textContent.trim())));
    const head = await page.locator('table thead th').evaluateAll((ths) => ths.map((th) => th.textContent.trim()));
    // #397: the price header carries the "?" quote hint ("行情暂不提供"), so match it by prefix; a blocked cell shows "—".
    const priceCol = head.findIndex((h) => h.startsWith('当前价格'));
    const row = rows.find((r) => r[0] === TICKER) ?? [];
    // Every market cell (price, change, open, high/low, volume, amount, quote status) must be the "—" placeholder.
    const MARKET_COLS = [2, 3, 4, 5, 6, 7, 8];
    const priced = rows.filter((r) => priceCol < 0 || MARKET_COLS.some((c) => r[c] !== '—'));
    const tableText = rows.map((r) => r.join(' ')).join(' | ');
    save('watchlist-table-rows.json', { head, priceCol, rows });
    check(`table view row for ${TICKER}: price column is "—" (#387 quotes admin-only; #397 shows "—" and sends no quote request)`, priceCol >= 0 && row[priceCol] === '—', JSON.stringify({ head, row }));
    const marketCells = rows.map((r) => MARKET_COLS.map((c) => r[c] ?? '').join(' ')).join(' ');
    check('table view: every market cell of every row is "—", and no currency-prefixed number or digit run anywhere in the market cells',
      rows.length > 0 && priced.length === 0 && !PRICE_RE.test(tableText) && !/\d/.test(marketCells),
      `rows=${rows.length} notDash=${JSON.stringify(priced.slice(0, 3))} currencyNumber=${PRICE_RE.test(tableText)} digitsInMarketCells=${/\d/.test(marketCells)}`);
    const hint = page.locator('table thead th').nth(Math.max(priceCol, 0)).getByRole('button', { name: '行情暂不提供' });
    check('table view: price header shows the "行情暂不提供" quote hint (#397)', priceCol >= 0 && await hint.count() === 1, `priceCol=${priceCol} hints=${await hint.count()}`);
    await shot(page, 'watchlist-3b-table');
    await page.getByRole('button', { name: '📋 看板' }).click();
    await page.waitForTimeout(1_000);
    const kanbanText = (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ');
    check('kanban view shows no currency-prefixed price', kanbanText.length > 0 && !PRICE_RE.test(kanbanText), (kanbanText.match(PRICE_RE) ?? [''])[0]);
    await shot(page, 'watchlist-3c-kanban');
    save('watchlist-quote-responses.json', quotes);
    const batch = quotes.filter((q) => q.path.startsWith('/api/quote/batch'));
    save('watchlist-quote-requests.json', quoteReqs);
    // #397: the blocked viewer sends no quote request at all; if one is sent anyway, its response must still be the 403 refusal.
    check('watchlist quote requests: the page sent no /api/quote or /api/kline request (#397), and any quote/K-line response was 403, private no-store (body source_restricted when readable)',
      quoteReqs.length === 0 && quotes.every(uiRestricted), `requests=${quoteReqs.length} ${JSON.stringify(quoteReqs.slice(0, 3))} batch=${batch.length} responses=${bodySummary(quotes)}`);
    check('watchlist quote responses carried no price or bars', quotes.every((q) => !carriesData(q)), JSON.stringify(quotes.filter(carriesData).slice(0, 2)));
    // Duplicate add is refused (toast), not added twice.
    await page.getByRole('button', { name: '＋ 加入股票' }).nth(1).click();
    await page.getByPlaceholder(/代码 \/ 名称/).fill('300750');
    const again = page.getByRole('button', { name: new RegExp(`${NAME}.*${TICKER.replace('.', '\\.')}`) }).first();
    await again.waitFor({ timeout: 20_000 }).catch(() => {});
    await again.click().catch(() => {});
    const dupToast = await page.getByText(`${TICKER} 已经在股票池中`).first().waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
    check('duplicate add shows "已经在股票池中" toast', dupToast);
    check(`still exactly one ${TICKER} card after duplicate attempt`, await page.locator(`a[href="/stock/${TICKER}"]`).count() === 1);
    await shot(page, 'watchlist-4-duplicate');
    await ctx.close();
  },

  // Portfolio focus (#387): quotes and K-lines are admin-only. FocusPanel renders the KlineChart only when it has a quote
  // (`{quote && <KlineChart ticker={ticker} />}`, src/components/portfolio/FocusPanel.tsx), so a guest sees the focus panel with
  // "--" prices, the bare ticker instead of the company name, and no chart at all; the page's quote requests get 403.
  async stock() {
    const ctx = await newCtx('en-US'); const page = await ctx.newPage();
    const T = '00700.HK';
    const market = [];
    const marketReqs = [];
    recordMarket(page, market);
    recordMarketRequests(page, marketReqs);
    const target = `${BASE}/portfolio?s=${T}`;
    try {
      const r = await page.goto(target, { waitUntil: 'domcontentloaded' });
      check(`GET /portfolio?s=${T} → 200 at the focused portfolio URL`, r?.status() === 200 && page.url() === target, page.url());
      // #397: the label is followed by the "?" quote hint button inside the same element, so match by prefix; the value is the
      // label element's next sibling (PositionMetricCard, src/components/portfolio/FocusPanel.tsx).
      const priceLabel = page.locator('main div').filter({ hasText: /^Current Price/ }).last();
      await priceLabel.waitFor({ timeout: 30_000 }).catch(() => {});
      check('portfolio focus panel rendered ("Current Price" label visible)', await priceLabel.isVisible().catch(() => false), page.url());
      // Give the batch quote refetch and any chart load time to land, so a leaked quote / chart would be visible.
      for (let i = 0; i < 20 && !market.some((m) => m.path.startsWith('/api/quote/batch')); i++) await page.waitForTimeout(1000);
      await page.waitForTimeout(15_000);
      const mainText = (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ');
      const charts = await page.getByTestId('kline-chart').count();
      const canvases = await page.locator('main canvas').count();
      check('no K-line chart or canvas on the guest portfolio (#387: chart renders only with a quote)', charts === 0 && canvases === 0, `kline-chart=${charts} canvas=${canvases}`);
      check('no live Tencent quote reached the page (no quote name "Tencent" / "腾讯")', mainText.length > 0 && !/Tencent|腾讯/.test(mainText), (mainText.match(/.{0,30}(Tencent|腾讯).{0,30}/) ?? [''])[0]);
      check('focus panel shows the bare ticker 00700.HK and no currency-prefixed price', mainText.includes(T) && !PRICE_RE.test(mainText), `ticker=${mainText.includes(T)} price=${(mainText.match(PRICE_RE) ?? [''])[0]}`);
      // PositionMetricCard: the value is the element right after the "Current Price" label (FocusPanel.tsx).
      const priceText = (await priceLabel.locator('xpath=following-sibling::*[1]').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
      check('"Current Price" value is exactly "—" (#397)', priceText === '—', priceText);
      const priceHint = priceLabel.getByRole('button', { name: 'Quotes not available' });
      check('"Current Price" label carries the "Quotes not available" quote hint (#397)', await priceHint.count() === 1, `hints=${await priceHint.count()}`);
      await shot(page, 'stock-1-default');
      const batch = market.filter((m) => m.path.startsWith('/api/quote/batch'));
      save('stock-market-responses.json', market);
      save('stock-market-requests.json', marketReqs);
      check('portfolio quote requests: the page sent no /api/quote or /api/kline request (#397), and any quote/K-line response was 403, private no-store (body source_restricted when readable)',
        marketReqs.length === 0 && market.every(uiRestricted),
        `requests=${marketReqs.length} ${JSON.stringify(marketReqs.slice(0, 3))} batch=${batch.length} responses=${bodySummary(market)}`);
      check('portfolio market responses carried no price or bars', market.every((m) => !carriesData(m)), JSON.stringify(market.filter(carriesData).slice(0, 2)));
      // The chart is not mounted for a guest, so the browser never asks for K-lines; check the K-line route directly.
      const kl = {};
      for (const q of [`/api/kline/${T}?range=1d`, `/api/kline/${T}?range=1y`, '/api/kline/600519.SH?range=1y']) {
        const k = await getMarket(q); kl[q] = k;
        check(`guest GET ${q} → 403 {"error":"source_restricted"}, private no-store, no bars (#387)`, restricted(k) && !(Array.isArray(k.body?.bars) && k.body.bars.length), show(k));
      }
      save('stock-kline-requests.json', { uiRequests: market.filter((m) => m.path.startsWith('/api/kline')), direct: kl });
      // Company Research entry without public-read Supabase config (#205): fail closed with the
      // issuer-unavailable state; never a 500, and never an invented issuer, quote or K-line.
      const cr = await page.goto(`${BASE}/stock/600519.SH`, { waitUntil: 'domcontentloaded' });
      const unavailable = page.getByText(/Issuer lookup failed \(internal\)|发行人信息读取失败（internal）/).first();
      await unavailable.waitFor({ timeout: 30_000 }).catch(() => {});
      check('guest /stock/600519.SH → 200 issuer-unavailable state (internal)', cr?.status() === 200 && await unavailable.isVisible(), `${cr?.status()} ${page.url()}`);
      check('unavailable Company Research shows no K-line fallback', (await page.getByTestId('kline-chart').count()) === 0);
      await checkResearchChain(page, 'en /stock/600519.SH', 'en', 'company');
      await shot(page, 'stock-3-company-unavailable');
    } finally {
      await ctx.close();
    }
  },

  // Market-data API (#387): quote, batch quote and K-line are admin-only; an anonymous caller (guest mode: no Supabase;
  // gate mode: signed out) is refused before any upstream call. Search is unchanged.
  async 'quote-api'() {
    const ev = {};
    const one = await getMarket('/api/quote/600519.SH'); ev['/api/quote/600519.SH'] = one;
    check('GET /api/quote/600519.SH (anonymous) → 403 {"error":"source_restricted"}, private no-store, no quote fields (#387)',
      restricted(one) && !['price', 'name', 'source', 'updated_at'].some((k) => k in (one.body ?? {})), show(one));
    const tickers = ['600519.SH', '00700.HK', 'AAPL', '2330.TW'];
    const b = await getMarket(`/api/quote/batch?tickers=${tickers.join(',')}`); ev.batch = b;
    check('GET /api/quote/batch (A/HK/US/TW) (anonymous) → 403 {"error":"source_restricted"}, no quotes (#387)', restricted(b) && !('quotes' in (b.body ?? {})), show(b));
    for (const q of ['/api/kline/600519.SH?range=1d', '/api/kline/00700.HK?range=1y', '/api/kline/AAPL?range=1m']) {
      const k = await getMarket(q); ev[q] = k;
      check(`GET ${q} (anonymous) → 403 {"error":"source_restricted"}, no bars (#387)`, restricted(k) && !('bars' in (k.body ?? {})), show(k));
    }
    // Other admin-only market routes named in the #387 acceptance list.
    for (const q of ['/api/flows/600519.SH', '/api/holders/600519.SH', '/api/consensus/600519.SH', '/api/calendar/600519.SH', '/api/financials/AAPL']) {
      const k = await getMarket(q); ev[q] = k;
      check(`GET ${q} (anonymous) → 403 {"error":"source_restricted"} (#387)`, restricted(k), show(k));
    }
    const diag = await getMarket('/api/diag/tushare'); ev['/api/diag/tushare'] = diag;
    check('GET /api/diag/tushare → 404 (route removed in #387)', diag.status === 404, show(diag));
    const bad = await getMarket('/api/quote/NOTAREAL999.SH'); ev.invalid = bad;
    // The audience check runs before the ticker is resolved, so an unknown ticker is refused the same way (no 404 lookup).
    check('unknown ticker (anonymous) → 403 source_restricted, not 200 and not 5xx', restricted(bad), show(bad));
    save(`api-market-data-${MODE}.json`, ev);
    const s = await getJson('/api/search?q=%E8%85%BE%E8%AE%AF');
    save('api-search-tencent.json', s);
    if (MODE === 'gate') {
      // Gate mode points Supabase at a dead port, so the security master is unreachable: search must fail closed.
      check('gate mode: search fails closed → 503 security_master_unavailable', s.status === 503 && s.body?.error === 'security_master_unavailable', `${s.status} ${JSON.stringify(s.body)}`);
    } else {
      check('GET /api/search?q=腾讯 → 00700.HK', s.status === 200 && s.body?.results?.some((x) => x.t === '00700.HK'), `${s.status} source=${s.body?.source}`);
    }
    const lim = await getJson('/api/search?q=AAPL&limit=99');
    check('search limit=99 → 400 invalid_limit', lim.status === 400 && lim.body?.error === 'invalid_limit', lim.status);
  },

  async 'auth-gate'() {
    const ctx = await newCtx('zh-CN'); const page = await ctx.newPage();
    const p = await getJson('/api/portfolio');
    save(`auth-api-portfolio-${MODE}.json`, p);
    check('GET /api/portfolio signed out → 401 JSON {error}', p.status === 401 && typeof p.body?.error === 'string', `${p.status} ${JSON.stringify(p.body)}`);
    // Feishu simulation import (#317): a server-to-server POST that is only served with FEISHU_SIMULATION_INGEST_ENABLED=true
    // (launch.sh pins it empty). Switched off, the route answers 404 not_found before reading the token or body, in both modes
    // (in gate mode /api/* is public, so the middleware lets it through to the route).
    const feishu = await fetch(BASE + '/api/integrations/feishu/simulation', { method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/json', authorization: 'Bearer verify-dummy-token-verify-dummy-token-00' },
      body: JSON.stringify({ sourceId: 'verify:1' }), signal: AbortSignal.timeout(60_000) });
    let feishuBody = null; try { feishuBody = await feishu.json(); } catch {}
    save(`auth-api-feishu-simulation-${MODE}.json`, { status: feishu.status, body: feishuBody });
    check('POST /api/integrations/feishu/simulation (ingest off) → 404 not_found', feishu.status === 404 && feishuBody?.error === 'not_found', `${feishu.status} ${JSON.stringify(feishuBody)}`);
    // Admin-only Gildata industry data (#324/#332): the vendor read API refuses a signed-out caller with 403 unlicensed
    // (never the vendor rows), and the vendor sync cron is unreachable because launch.sh pins CRON_SECRET (and
    // INDUSTRY_CN_VENDOR_ENABLED / GILDATA_API_KEY) empty.
    const vendor = await getJson('/api/admin/industries/vendor');
    save(`auth-api-admin-industries-vendor-${MODE}.json`, vendor);
    check('GET /api/admin/industries/vendor signed out → 403 unlicensed', vendor.status === 403 && vendor.body?.error?.code === 'unlicensed', `${vendor.status} ${JSON.stringify(vendor.body)}`);
    const vsync = await getJson('/api/cron/industry-vendor-sync?job=gildata-memberships');
    save(`auth-api-cron-industry-vendor-sync-${MODE}.json`, vsync);
    check('GET /api/cron/industry-vendor-sync (no CRON_SECRET) → 503 cron_unavailable', vsync.status === 503 && vsync.body?.error?.code === 'cron_unavailable', `${vsync.status} ${JSON.stringify(vsync.body)}`);
    // Owner-scoped Feishu overview (#339): a machine GET that, like the simulation import, is only served with
    // FEISHU_SIMULATION_INGEST_ENABLED=true; switched off it answers 404 not_found before any token check, in both modes.
    const overview = await getJson('/api/integrations/feishu/overview');
    save(`auth-api-feishu-overview-${MODE}.json`, overview);
    check('GET /api/integrations/feishu/overview (ingest off) → 404 not_found', overview.status === 404 && overview.body?.error === 'not_found', `${overview.status} ${JSON.stringify(overview.body)}`);
    // Public SW2021 vendor replay (#335) is licence-gated: with no licence row readable the access check fails closed → 403 unlicensed.
    const replay = await getJson('/api/industries/vendor/replay');
    save(`auth-api-industries-vendor-replay-${MODE}.json`, replay);
    check('GET /api/industries/vendor/replay signed out → 403 unlicensed', replay.status === 403 && replay.body?.error?.code === 'unlicensed', `${replay.status} ${JSON.stringify(replay.body)}`);
    // Analyst report board API (#341) needs a signed-in owner of the bound Feishu group.
    const report = await getJson('/api/analyst/report');
    save(`auth-api-analyst-report-${MODE}.json`, report);
    check('GET /api/analyst/report signed out → 401 unauthenticated', report.status === 401 && report.body?.error === 'unauthenticated', `${report.status} ${JSON.stringify(report.body)}`);
    // #345/#348: Excel/Bitable report and shared login. Ingest-gated machine routes
    // answer 404 not_found when the flag is off (launch.sh pins it empty), before token or body are read, in both modes.
    const exportOff = await getJson('/api/integrations/feishu/export');
    save(`auth-api-feishu-export-${MODE}.json`, exportOff);
    check('GET /api/integrations/feishu/export (ingest off) → 404 not_found', exportOff.status === 404 && exportOff.body?.error === 'not_found', `${exportOff.status} ${JSON.stringify(exportOff.body)}`);
    const refresh = await fetch(BASE + '/api/integrations/feishu/scores/refresh', { method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/json', authorization: 'Bearer verify-dummy-token-verify-dummy-token-00' },
      body: JSON.stringify({}), signal: AbortSignal.timeout(60_000) });
    let refreshBody = null; try { refreshBody = await refresh.json(); } catch {}
    save(`auth-api-feishu-scores-refresh-${MODE}.json`, { status: refresh.status, body: refreshBody });
    check('POST /api/integrations/feishu/scores/refresh (ingest off) → 404 not_found', refresh.status === 404 && refreshBody?.error === 'not_found', `${refresh.status} ${JSON.stringify(refreshBody)}`);
    const reports = await fetch(BASE + '/api/integrations/feishu/reports/2026-11-27.xlsx', { method: 'PUT', redirect: 'manual',
      headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', authorization: 'Bearer verify-dummy-token-verify-dummy-token-00' },
      body: new Uint8Array([0x50, 0x4b, 0x03, 0x04]), signal: AbortSignal.timeout(60_000) });
    let reportsBody = null; try { reportsBody = await reports.json(); } catch {}
    save(`auth-api-feishu-reports-${MODE}.json`, { status: reports.status, body: reportsBody });
    check('PUT /api/integrations/feishu/reports/2026-11-27.xlsx (ingest off) → 404 not_found', reports.status === 404 && reportsBody?.error === 'not_found', `${reports.status} ${JSON.stringify(reportsBody)}`);
    const revoke = await fetch(BASE + '/api/integrations/feishu/shared-login/revoke', { method: 'POST', redirect: 'manual',
      headers: { authorization: 'Bearer verify-dummy-token-verify-dummy-token-00' },
      signal: AbortSignal.timeout(60_000) });
    let revokeBody = null; try { revokeBody = await revoke.json(); } catch {}
    save(`auth-api-feishu-shared-login-revoke-${MODE}.json`, { status: revoke.status, body: revokeBody });
    check('POST /api/integrations/feishu/shared-login/revoke (ingest off) → 404 not_found', revoke.status === 404 && revokeBody?.error === 'not_found', `${revoke.status} ${JSON.stringify(revokeBody)}`);
    // Shared login link (#345): launch.sh pins FEISHU_SHARED_LOGIN_TOKEN empty, so /auth/go/* is 404
    // before touching auth. /auth/* is public in both modes.
    const go = await fetch(BASE + '/auth/go/verify-dummy-token-verify-dummy-token-00', { redirect: 'manual',
      signal: AbortSignal.timeout(60_000) });
    const goText = await go.text().catch(() => '');
    save(`auth-api-shared-login-go-${MODE}.json`, { status: go.status, body: goText.slice(0, 200) });
    check('GET /auth/go/<token> (shared login off) → 404', go.status === 404, `${go.status} ${goText.slice(0, 80)}`);
    // Shared-account switch confirmation (#404): the page's form POSTs back to /auth/go/<token> with choice=switch.
    // A cross-site Origin (or no choice) is 404 before anything else; a same-origin switch falls through to GET, which
    // 404s while FEISHU_SHARED_LOGIN_TOKEN is unconfigured. `next dev` builds request.url on localhost:<port>, so the
    // origin the app treats as its own is http://localhost:<port>, not BASE.
    const SAME_ORIGIN = `http://localhost:${PORT}`;
    const goPost = async (origin) => (await fetch(BASE + '/auth/go/verify-dummy-token-verify-dummy-token-00', { method: 'POST', redirect: 'manual',
      headers: { origin, 'content-type': 'application/x-www-form-urlencoded' }, body: 'choice=switch', signal: AbortSignal.timeout(60_000) })).status;
    const goPostCross = await goPost('https://evil.example'), goPostSame = await goPost(SAME_ORIGIN);
    save(`auth-api-shared-login-go-post-${MODE}.json`, { crossOrigin: goPostCross, sameOrigin: goPostSame });
    check('POST /auth/go/<token> choice=switch (#404 confirmation submit): cross-site → 404, same-origin with shared login off → 404', goPostCross === 404 && goPostSame === 404, `cross=${goPostCross} same=${goPostSame}`);
    // Admin two-factor reset (#404, POST /api/admin/mfa): a cross-site Origin → 403 reset_denied before auth; a same-origin
    // signed-out call → 401 reset_denied (no session in either mode); other methods → 405. Only a verified (aal2) admin
    // can remove another admin's TOTP factors.
    const mfaPost = async (origin) => { const r = await fetch(BASE + '/api/admin/mfa', { method: 'POST', redirect: 'manual',
      headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ userId: '11111111-2222-4333-8444-555555555555' }),
      signal: AbortSignal.timeout(60_000) }); let body = null; try { body = await r.json(); } catch {} return { status: r.status, body }; };
    const mfaCross = await mfaPost('https://evil.example'), mfaSame = await mfaPost(SAME_ORIGIN);
    const mfaGet = (await fetch(BASE + '/api/admin/mfa', { redirect: 'manual', signal: AbortSignal.timeout(60_000) })).status;
    save(`auth-api-admin-mfa-${MODE}.json`, { crossOrigin: mfaCross, sameOrigin: mfaSame, get: mfaGet });
    check('POST /api/admin/mfa (#404): cross-site → 403 reset_denied, same-origin signed out → 401 reset_denied, GET → 405',
      mfaCross.status === 403 && mfaCross.body?.error === 'reset_denied' && mfaSame.status === 401 && mfaSame.body?.error === 'reset_denied' && mfaGet === 405,
      `cross=${mfaCross.status} ${JSON.stringify(mfaCross.body)} same=${mfaSame.status} ${JSON.stringify(mfaSame.body)} get=${mfaGet}`);
    // Research read audience (#423): GET /api/documents/[ticker] now picks the listed sources the viewer may see
    // (listedDocs() → viewerLevel(); cninfo / hkexnews documents are admin-only, edgar is public). An anonymous caller
    // asking for ?source=cninfo|hkexnews is refused 403 {"error":"source_restricted"} + private, no-store before any DB read.
    // Only gate mode can show it: there the dummy Supabase URL/key let listedDocs() build its anon client, while guest mode
    // has no Supabase env, so getAnonSupabase() throws first and every document list answers 500 "documents read failed".
    // ?source=edgar (public) and the unfiltered list go on to the DB and fail 500 in both modes; an unknown source is 400.
    {
      const docGet = async (u) => { const r = await fetch(BASE + u, { redirect: 'manual', signal: AbortSignal.timeout(60_000) });
        const text = await r.text(); let body; try { body = JSON.parse(text); } catch { body = text.slice(0, 300); }
        return { status: r.status, cache: r.headers.get('cache-control'), body }; };
      const docs = {
        cninfo: await docGet('/api/documents/600519.SH?source=cninfo'),
        hkexnews: await docGet('/api/documents/00700.HK?source=hkexnews'),
        edgar: await docGet('/api/documents/AAPL?source=edgar'),
        all: await docGet('/api/documents/600519.SH'),
        bogus: await docGet('/api/documents/600519.SH?source=bogus'),
      };
      save('auth-api-documents-audience-' + MODE + '.json', docs);
      const restricted = (d) => d.status === 403 && d.body?.error === 'source_restricted' && /private/.test(d.cache ?? '') && /no-store/.test(d.cache ?? '');
      const failed = (d) => d.status === 500 && d.body?.error?.message === 'documents read failed';
      const fmt = (k) => k + '=' + docs[k].status + ' ' + docs[k].cache + ' ' + JSON.stringify(docs[k].body);
      if (MODE === 'gate') {
        check('GET /api/documents/<ticker>?source=cninfo|hkexnews anonymous (gate) → 403 source_restricted, private no-store (#423)',
          restricted(docs.cninfo) && restricted(docs.hkexnews), fmt('cninfo') + '; ' + fmt('hkexnews'));
      } else {
        check('GET /api/documents/<ticker>?source=cninfo|hkexnews (guest, no Supabase env) → 500 documents read failed before the #423 audience check',
          failed(docs.cninfo) && failed(docs.hkexnews), fmt('cninfo') + '; ' + fmt('hkexnews'));
      }
      check('GET /api/documents/<ticker>?source=edgar and unfiltered list → 500 documents read failed (no DB); ?source=bogus → 400 invalid_parameter:source',
        failed(docs.edgar) && failed(docs.all) && docs.bogus.status === 400 && docs.bogus.body?.error?.code === 'invalid_parameter:source',
        fmt('edgar') + '; ' + fmt('all') + '; ' + fmt('bogus'));
    }
    // First-run guide dismiss (#372/#371): same-origin POST only. Guest (no Supabase) → 503 unavailable; gate (dead Supabase)
    // → 401 unauthorized. A cross-site Origin is refused 403 forbidden_origin before anything else; other methods → 405.
    const dismiss = await fetch(BASE + '/api/onboarding/dismiss', { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(60_000) });
    let dismissBody = null; try { dismissBody = await dismiss.json(); } catch {}
    const cross = await fetch(BASE + '/api/onboarding/dismiss', { method: 'POST', redirect: 'manual', headers: { origin: 'https://evil.example' }, signal: AbortSignal.timeout(60_000) });
    let crossBody = null; try { crossBody = await cross.json(); } catch {}
    const dismissGet = await fetch(BASE + '/api/onboarding/dismiss', { redirect: 'manual', signal: AbortSignal.timeout(60_000) });
    save(`auth-api-onboarding-dismiss-${MODE}.json`, { sameOrigin: { status: dismiss.status, body: dismissBody }, crossOrigin: { status: cross.status, body: crossBody }, get: dismissGet.status });
    const wantDismiss = MODE === 'gate' ? [401, 'unauthorized'] : [503, 'unavailable'];
    check(`POST /api/onboarding/dismiss signed out → ${wantDismiss[0]} ${wantDismiss[1]}`, dismiss.status === wantDismiss[0] && dismissBody?.error === wantDismiss[1], `${dismiss.status} ${JSON.stringify(dismissBody)}`);
    check('POST /api/onboarding/dismiss with a cross-site Origin → 403 forbidden_origin; GET → 405',
      cross.status === 403 && JSON.stringify(crossBody).includes('forbidden_origin') && dismissGet.status === 405, `${cross.status} ${JSON.stringify(crossBody)} GET=${dismissGet.status}`);
    // #371: /en on a signed-in page keeps English in a NEXT_LOCALE=en cookie and drops the prefix (gate: straight to login).
    const enRes = await fetch(BASE + '/en/watchlist', { redirect: 'manual', signal: AbortSignal.timeout(60_000) });
    const enLoc = enRes.headers.get('location') ?? '';
    const enCookie = enRes.headers.get('set-cookie') ?? '';
    const enWant = MODE === 'gate' ? '/login?next=%2Fwatchlist' : '/watchlist';
    check(`GET /en/watchlist → 307 ${enWant} with Set-Cookie NEXT_LOCALE=en (#371)`, enRes.status === 307 && new URL(enLoc, BASE).pathname + new URL(enLoc, BASE).search === enWant
      && /NEXT_LOCALE=en/.test(enCookie), `${enRes.status} ${enLoc} cookie=${/NEXT_LOCALE=en/.test(enCookie)}`);
    // Read-only /admin/sources (#331) is admin-only: signed out it lands on /login?next=/admin/sources in both modes
    // (gate mode: the middleware; guest mode: the page's own admin check redirects).
    await page.goto(BASE + '/admin/sources', { waitUntil: 'networkidle' });
    const src = new URL(page.url());
    check('/admin/sources signed out → /login?next=/admin/sources', src.pathname === '/login' && src.searchParams.get('next') === '/admin/sources', page.url());
    await page.goto(BASE + '/login', { waitUntil: 'networkidle' });
    check('/login shows email + password inputs', await page.locator('input[type="email"]').isVisible() && await page.locator('input[type="password"]').isVisible());
    await shot(page, `auth-login-${MODE}`);
    for (const from of ['/today', '/dashboard']) {
      const response = await getJson(from);
      check(`${from} → 308 /macro`, response.status === 308 && response.location === '/macro', `${response.status} ${response.location}`);
    }
    if (MODE === 'gate') {
      for (const [from, next] of [['/portfolio', '/portfolio'], ['/macro', '/macro'], ['/today', '/macro'], ['/dashboard', '/macro'], ['/en/portfolio', '/portfolio'], ['/watchlist', '/watchlist'],
        // #208 return-destination sanitizing: arbitrary queries are dropped; only allowlisted
        // /intel/industries selectors survive (in fixed key order), also through the /en prefix.
        // #342: a single valid portfolio ticker `s` survives (normalized), other queries are dropped.
        ['/portfolio?s=00700.HK&token=x', '/portfolio?s=00700.HK'],
        ['/en/portfolio?s=000333.sz', '/portfolio?s=000333.SZ'],
        ['/portfolio?s=00700.HK&s=NVDA', '/portfolio'],
        ['/intel/industries?metric=roe&scheme=sw2021&token=x', '/intel/industries?scheme=sw2021&metric=roe'],
        ['/en/intel/industries?view=table&level=9', '/intel/industries?view=table'],
        // #353 Shenwan levels 2/3: `level=3` survives; the new list selectors `sector` / `page` / `basis` are not allowlisted and are dropped.
        ['/intel/industries?scheme=sw2021&level=3&sector=801080.SI&page=2&basis=quarter', '/intel/industries?scheme=sw2021&level=3'],
        ['/intel/industries/sw2021/801081.SI?metric=roe_avg', '/intel/industries/sw2021/801081.SI'],
        // Research hub and topics pages (#278/#273/#275) are protected (app) pages like the rest.
        ['/intel', '/intel'], ['/intel/topics', '/intel/topics'], ['/intel/topics/ai-capex?asOf=x', '/intel/topics/ai-capex'],
        // Analyst report board (#341) is a protected (app) page.
        ['/analyst/report', '/analyst/report'],
        ['/analyst/report/files/2026-11-27.xlsx', '/analyst/report/files/2026-11-27.xlsx']]) {
        await page.goto(BASE + from, { waitUntil: 'networkidle' });
        const u = new URL(page.url());
        check(`${from} → /login?next=${next}`, u.pathname === '/login' && u.searchParams.get('next') === next, page.url());
      }
      const home = await page.goto(BASE + '/', { waitUntil: 'networkidle' });
      check('public / stays 200 with gate on', home?.status() === 200 && new URL(page.url()).pathname === '/');
      await shot(page, 'auth-gate-redirect');
    } else {
      const r = await page.goto(BASE + '/today', { waitUntil: 'networkidle' });
      check('guest /today reaches the Macro Workbench at /macro', r?.status() === 200
        && new URL(page.url()).pathname === '/macro'
        && await page.getByRole('heading', { name: '宏观工作台', exact: true }).isVisible(), page.url());
      await shot(page, 'auth-today-guest');
      // Guest (gate off): since #397 the SW2021 Chinese industry pages degrade before any data is read
      // (src/app/(app)/intel/industries/page.tsx:31, [scheme]/[code]/page.tsx:33, constituents/page.tsx:33) to the
      // "暂不提供" card (src/components/DataRights.tsx Unavailable kind="scheme"): the detail line and a link to US SIC, no vendor data.
      const swState = async () => {
        const main = page.locator('main');
        const text = (await main.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
        const title = await main.getByText('暂不提供', { exact: true }).first().isVisible().catch(() => false);
        const detail = await main.getByText('这个行业方案目前不对外显示。', { exact: true }).first().isVisible().catch(() => false);
        const sic = main.getByRole('link', { name: /查看美国 SIC 行业/ });
        const sicHref = (await sic.count()) === 1 ? await sic.getAttribute('href') : null;
        const tables = await main.locator('table').count();
        // Nothing but the unavailable card (plus the app chrome outside <main>): no digits, no vendor names.
        const digits = /\d/.test(text);
        const vendor = /半导体|分立器件|申万|成分股|Gildata|授权待确认/.test(text);
        return { ok: title && detail && sicHref === '/intel/industries?scheme=sic' && tables === 0 && !digits && !vendor, text, title, detail, sicHref, tables, digits, vendor };
      };
      const swResp = await page.goto(BASE + '/intel/industries?scheme=sw2021', { waitUntil: 'networkidle' });
      let sw = await swState();
      check('guest /intel/industries?scheme=sw2021 shows only the #397 "暂不提供" card with the US SIC link, no industry data', swResp?.status() === 200 && sw.ok, `${swResp?.status()} ${JSON.stringify(sw)}`);
      await shot(page, 'auth-industries-sw2021-guest');
      // Shenwan levels 2 and 3 (#353): the level list (`level=2|3`), a level-2 / level-3 detail and a level-2 constituents
      // page share the same unavailable card — identical for every code, so the industry name does not appear either.
      for (const [path, name, tag] of [['/intel/industries?scheme=sw2021&level=2', null, 'l2-list'], ['/intel/industries?scheme=sw2021&level=3', null, 'l3-list'],
        ['/intel/industries/sw2021/801081.SI', '半导体', 'l2-detail'], ['/intel/industries/sw2021/850812.SI', '分立器件', 'l3-detail'],
        ['/intel/industries/sw2021/801081.SI/constituents', '半导体', 'l2-constituents']]) {
        const resp = await page.goto(BASE + path, { waitUntil: 'networkidle' });
        sw = await swState();
        const leaked = name ? await page.getByText(name, { exact: true }).count() : 0;
        check(`guest ${path} (#353) shows only the #397 "暂不提供" card${name ? `, not the name ${name}` : ''}`, resp?.status() === 200 && sw.ok && leaked === 0, `${resp?.status()} nameHits=${leaked} ${JSON.stringify(sw)} ${page.url()}`);
        await shot(page, `auth-industries-sw2021-${tag}-guest`);
      }
      // Guest (gate off): /analyst/report (#341) renders, its API answers 401, and the page asks to sign in with a link back.
      // Not networkidle: the dev server keeps a connection open on this client page; wait for the alert instead.
      await page.goto(BASE + '/analyst/report', { waitUntil: 'domcontentloaded', timeout: 120_000 });
      // Next's route announcer is also role=alert, so wait on the board's own text, not on the role.
      const loginText = page.getByText('请登录绑定的正式模拟账户查看报表。');
      await loginText.waitFor({ timeout: 60_000 }).catch(() => {});
      check('guest /analyst/report shows the sign-in alert linking /login?next=/analyst/report',
        await loginText.isVisible().catch(() => false)
        && await page.locator('[role="alert"] a[href="/login?next=/analyst/report"]').isVisible().catch(() => false), page.url());
      await shot(page, 'auth-analyst-report-guest');
      // Guest (gate off): /analyst/report/files/[name] (#345) reaches the route; with no Feishu account config it is 404.
      const fileRes = await fetch(BASE + '/analyst/report/files/2026-11-27.xlsx', { redirect: 'manual', signal: AbortSignal.timeout(60_000) });
      const fileText = await fileRes.text().catch(() => '');
      save('auth-api-analyst-report-file-guest.json', { status: fileRes.status, body: fileText.slice(0, 200) });
      check('guest GET /analyst/report/files/2026-11-27.xlsx → 404', fileRes.status === 404, `${fileRes.status} ${fileText.slice(0, 80)}`);
    }
    await ctx.close();
  },
};


// Guest /macro without judgments (#231): the static allocation template card replaces the judgment slot.
// Since #262 the card is a research-ui MarkCard (`section[data-mark="hypothesis"]`, tagged 假设 / Hypothesis) with no
// aria-label, so it is no longer a named region; it is found by its h2 title. The page also ends in the shared
// research footer (disclaimer + a methods link scoped to the current region).
journeys.macro = async function macro() {
  const REGIMES = { zh: ['复苏', '过热', '滞胀', '衰退'], en: ['Recovery', 'Overheat', 'Stagflation', 'Recession'] };
  const ZH = { locale: 'zh-CN', lang: 'zh', heading: '宏观工作台', title: '资产配置假设模板', staticRef: '静态参考', mark: '假设',
    disclaimer: '本页内容不构成投资建议。', methods: '方法与来源', tabsLabel: '工作台分区', tabs: ['概览', '指标', '关联', '方法与来源'] };
  const EN = { locale: 'en-US', lang: 'en', heading: 'Macro workbench', title: 'Asset allocation hypothesis template', staticRef: 'Static reference', mark: 'Hypothesis',
    disclaimer: 'Nothing on this page is investment advice.', methods: 'Methods and sources', tabsLabel: 'Workbench sections', tabs: ['Overview', 'Indicators', 'Correlation', 'Method & sources'] };
  const cases = [
    { ...ZH, path: '/macro', region: 'US', shotName: 'macro-zh' },
    { ...ZH, path: '/macro?region=CN', region: 'CN', shotName: 'macro-cn' },
    { ...EN, path: '/macro', region: 'US', shotName: 'macro-en' },
  ];
  for (const c of cases) {
    const ctx = await newCtx(c.locale); const page = await ctx.newPage();
    const tag = `${c.lang} ${c.path}`;
    const r = await page.goto(BASE + c.path, { waitUntil: 'networkidle' });
    check(`${tag} → 200 with heading "${c.heading}"`, r?.status() === 200 && new URL(page.url()).pathname === '/macro'
      && await page.getByRole('heading', { name: c.heading, exact: true }).isVisible(), `${r?.status()} ${page.url()}`);
    const title = page.getByRole('heading', { level: 2, name: c.title, exact: true });
    const card = page.locator('section').filter({ has: title });
    await card.first().waitFor({ timeout: 20_000 }).catch(() => {});
    check(`${tag}: exactly one allocation template card titled "${c.title}", marked "${c.staticRef}"`, await card.count() === 1
      && await card.isVisible() && await card.getByText(c.staticRef, { exact: true }).isVisible(), `count=${await card.count()}`);
    check(`${tag}: card is a hypothesis MarkCard (data-mark="hypothesis", tag "${c.mark}")`,
      await card.count() === 1 && await card.getAttribute('data-mark') === 'hypothesis'
      && await card.getByText(c.mark, { exact: true }).isVisible(), String(await card.count() === 1 ? await card.getAttribute('data-mark') : 'no card'));
    const rows = card.locator('ul > li');
    const names = await rows.locator('h3').allInnerTexts();
    check(`${tag}: four regimes in clock order`, JSON.stringify(names) === JSON.stringify(REGIMES[c.lang]), JSON.stringify(names));
    const sums = [];
    for (let i = 0; i < await rows.count(); i++) {
      const pct = (await rows.nth(i).locator('dd').allInnerTexts()).map((t) => Number.parseFloat(t));
      sums.push(pct.length === 4 && pct.every(Number.isFinite) ? pct.reduce((a, b) => a + b, 0) : NaN);
    }
    check(`${tag}: each regime lists 4 asset weights summing to 100%`, sums.length === 4 && sums.every((x) => x === 100), JSON.stringify(sums));
    check(`${tag}: no regime marked current (no published judgment in guest)`, await card.count() === 1 && await card.locator('[aria-current]').count() === 0);
    check(`${tag}: template version macro_allocation_template@v1 + Merrill Lynch source note`,
      await card.count() === 1
      && await card.getByText('macro_allocation_template@v1', { exact: true }).isVisible()
      && await card.getByText(/Merrill Lynch/).isVisible());
    const footer = page.locator('footer[data-research-footer]');
    const methodsHref = `/macro?region=${c.region}&tab=methodology`;
    const methodsLink = page.locator('#macro-sources').locator(`a[href="${methodsHref}"]`);
    check(`${tag}: research footer with disclaimer + "${c.methods}" link to ${methodsHref}`, await footer.count() === 1
      && await footer.getByText(c.disclaimer).isVisible()
      && await methodsLink.count() === 1 && (await methodsLink.innerText()).trim() === c.methods,
      `footer=${await footer.count()} link=${await methodsLink.count()}`);
    // #300: with MACRO_STRATEGY_ENABLED off (launch.sh pins it empty) the tab row lists only the four view tabs and
    // no /macro/{transmission,history,review} link (those routes are notFound()).
    const tabNav = page.getByRole('navigation', { name: c.tabsLabel, exact: true });
    const tabLinks = tabNav.locator('a');
    const tabTexts = (await tabLinks.allInnerTexts()).map((t) => t.trim());
    const tabHrefs = await tabLinks.evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    const wantHrefs = ['overview', 'indicators', 'correlation', 'methodology'].map((t) => `/macro?region=${c.region}&tab=${t}`);
    check(`${tag}: strategy flag off → tab row "${c.tabsLabel}" has only the four view tabs, no transmission/history/review link`,
      await tabNav.count() === 1 && JSON.stringify(tabTexts) === JSON.stringify(c.tabs) && JSON.stringify(tabHrefs) === JSON.stringify(wantHrefs)
      && await page.locator('a[href^="/macro/transmission"], a[href^="/macro/history"], a[href^="/macro/review"]').count() === 0,
      `${JSON.stringify(tabTexts)} ${JSON.stringify(tabHrefs)}`);
    await checkResearchChain(page, tag, c.lang, 'macro');
    await checkAppNav(page, tag, c.lang);
    if (c.shotName === 'macro-zh') {
      // #372 first-run guide needs a signed-in profile row; a guest never sees it.
      check('zh /macro: no first-run guide for a guest (#372)', await page.locator('#first-run-heading').count() === 0);
      check('zh /macro overview fails closed with a read-failure notice (no DB)', await page.getByText(/读取失败/).first().isVisible());
    }
    await shot(page, c.shotName);
    await ctx.close();
  }
  // The three strategy routes themselves are switched off too (notFound() → the app 404 page).
  {
    const ctx = await newCtx('zh-CN'); const page = await ctx.newPage();
    for (const p of ['/macro/transmission', '/macro/history', '/macro/review']) {
      const r = await page.goto(BASE + p, { waitUntil: 'domcontentloaded', timeout: 120_000 });
      const nf = page.getByRole('heading', { name: '页面不存在', exact: true });
      await nf.waitFor({ timeout: 30_000 }).catch(() => {});
      // Like the topics-off pages, assert the rendered 404 page, not the status: (app) has a loading boundary, so
      // notFound() lands after streaming started and next dev answers 200.
      check(`strategy flag off: ${p} renders the app 404 page ("页面不存在"), no strategy screen`, await nf.isVisible()
        && await page.getByRole('navigation', { name: '工作台分区', exact: true }).count() === 0, `status=${r?.status()} ${page.url()}`);
    }
    await ctx.close();
  }
};

// Research hub /intel (#278): five entry cards in research-chain order (`src/components/intel/hub/*`, HUB_ORDER from
// chain.ts), each `section[data-entry][data-hub-state]` with a `[data-hub-step]` number. Guest: 01 macro / 02 industries /
// 03 companies are open with an enter link (the macro card itself fails closed: "宏观数据暂不可用"); 04 foreign and
// 05 topics fetch their public API, get no 200 (`/api/broker-research/reports` 500, `/api/topics` 401) and render
// notServed with no link. Topics switched off (TOPICS_ENABLED unset, no fixtures): /intel/topics, the dossier
// (+ /v/<n>) and /admin/topics render the app 404 page; `/api/topics` → 401 unauthenticated (session is checked
// first); `/api/admin/topics` and the summary POSTs (#287) → 404 topics_disabled.
journeys['intel-hub'] = async function intelHub() {
  const HUB = {
    zh: { locale: 'zh-CN', heading: '研究', notServed: '未服务', macroDown: '宏观数据暂不可用', topicsTitle: '专题研究' },
    en: { locale: 'en-US', heading: 'Research', notServed: 'Not served', macroDown: 'Macro data unavailable', topicsTitle: 'Topics' },
  };
  const EXPECT = [
    { entry: 'macro', step: '01', state: 'open', href: '/macro' },
    { entry: 'industries', step: '02', state: 'open', href: '/intel/industries?scheme=sic' },
    { entry: 'companies', step: '03', state: 'open', href: '/intel/companies' },
    { entry: 'foreign', step: '04', state: 'notServed', href: null },
    { entry: 'topics', step: '05', state: 'notServed', href: null },
  ];
  for (const lang of ['zh', 'en']) {
    const L = HUB[lang];
    const ctx = await newCtx(L.locale); const page = await ctx.newPage();
    // /intel keeps polling (screener), so networkidle never settles: wait for the cards instead.
    const r = await page.goto(BASE + '/intel', { waitUntil: 'domcontentloaded', timeout: 120_000 });
    check(`${lang} /intel → 200 with hub heading "${L.heading}"`, r?.status() === 200 && new URL(page.url()).pathname === '/intel'
      && await page.getByRole('heading', { level: 1 }).first().innerText().then((t) => t.startsWith(L.heading)).catch(() => false), `${r?.status()} ${page.url()}`);
    const cards = page.locator('section[data-entry]');
    await page.waitForFunction(() => { const c = document.querySelectorAll('section[data-entry]');
      return c.length >= 5 && [...c].every((e) => e.dataset.hubState !== 'loading'); }, null, { timeout: 60_000 }).catch(() => {});
    // The macro card (MacroSummaryCard) is always "open" but loads its own summary: wait for it to settle too.
    await page.locator('section[data-entry="macro"]').getByText(L.macroDown).first().waitFor({ timeout: 45_000 }).catch(() => {});
    const got = await cards.evaluateAll((els) => els.map((e) => ({ entry: e.dataset.entry, state: e.dataset.hubState,
      step: e.querySelector('[data-hub-step]')?.textContent ?? null, disabled: e.getAttribute('aria-disabled'),
      text: e.innerText.replace(/\s+/g, ' ').trim(), links: [...e.querySelectorAll('a')].map((a) => a.getAttribute('href')) })));
    save(`intel-hub-cards-${lang}.json`, got);
    check(`${lang} /intel: five entry cards in chain order 01-05 (macro, industries, companies, foreign, topics)`,
      got.length === 5 && EXPECT.every((x, i) => got[i]?.entry === x.entry && got[i]?.step === x.step), JSON.stringify(got.map((g) => `${g.step}:${g.entry}`)));
    for (const [i, x] of EXPECT.entries()) {
      const g = got[i] ?? {};
      if (x.state === 'open') {
        check(`${lang} /intel: ${x.step} ${x.entry} card open with enter link ${x.href}`, g.state === 'open' && g.links?.includes(x.href), JSON.stringify(g));
      } else {
        check(`${lang} /intel: ${x.step} ${x.entry} card "${L.notServed}" (aria-disabled, no link)`,
          g.state === 'notServed' && g.disabled === 'true' && g.links?.length === 0 && g.text?.includes(L.notServed), JSON.stringify(g));
      }
    }
    check(`${lang} /intel: macro card fails closed ("${L.macroDown}", no invented numbers)`, (got[0]?.text ?? '').includes(L.macroDown), got[0]?.text);
    await checkResearchChain(page, `${lang} /intel`, lang, 'none');
    await shot(page, `intel-hub-${lang}`);
    await ctx.close();
  }
  // Topics surfaces with the server switch off.
  const ctx = await newCtx('zh-CN'); const page = await ctx.newPage();
  for (const p of ['/intel/topics', '/intel/topics/ai-capex', '/intel/topics/ai-capex/v/1', '/admin/topics']) {
    await page.goto(BASE + p, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    const nf = page.getByRole('heading', { name: '页面不存在', exact: true });
    await nf.waitFor({ timeout: 30_000 }).catch(() => {});
    check(`topics off: ${p} renders the app 404 page ("页面不存在"), no topic content`, await nf.isVisible()
      && await page.locator('section[data-entry], [data-testid^="topic"]').count() === 0, page.url());
    if (p === '/intel/topics') await shot(page, 'topics-off-404');
  }
  await ctx.close();
  const list = await getJson('/api/topics?limit=200');
  save('api-topics-guest.json', list);
  check('GET /api/topics?limit=200 (no session) → 401 unauthenticated', list.status === 401 && list.body?.error?.code === 'unauthenticated', `${list.status} ${JSON.stringify(list.body)}`);
  const adm = await getJson('/api/admin/topics');
  save('api-admin-topics-guest.json', adm);
  check('GET /api/admin/topics (topics off) → 404 topics_disabled', adm.status === 404 && adm.body?.error?.code === 'topics_disabled', `${adm.status} ${JSON.stringify(adm.body)}`);
  // Topic summary admin actions (#287): adminPost checks the switch before the session and body, so with topics off
  // generate / approve / discard all answer 404 topics_disabled (no LLM call, no write).
  const tid = '00000000-0000-4000-8000-000000000001', sid = '00000000-0000-4000-8000-000000000002';
  const summary = {};
  for (const p of [`/api/admin/topics/${tid}/summary`, `/api/admin/topics/${tid}/summary/${sid}/approve`, `/api/admin/topics/${tid}/summary/${sid}/discard`]) {
    const r = await fetch(BASE + p, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ locale: 'zh', request_id: '00000000-0000-4000-8000-000000000003' }), signal: AbortSignal.timeout(60_000) });
    let body = null; try { body = await r.json(); } catch {}
    summary[p] = { status: r.status, body };
    check(`POST ${p.replace(tid, '<id>').replace(sid, '<summaryId>')} (topics off) → 404 topics_disabled`, r.status === 404 && body?.error?.code === 'topics_disabled', `${r.status} ${JSON.stringify(body)}`);
  }
  save('api-admin-topics-summary-guest.json', summary);
};

// #368 froze the legacy product line (`src/lib/frozen/routes.ts`): the middleware answers frozen APIs with 404 {"error":"not_found"}
// and rewrites frozen pages to the app 404 page, before the auth gate (so the same in both modes, also under /en). It also deleted
// the hard-coded /briefs pages, the /design showcase and the mock /api/stocks/[ticker]. #372 made /skills redirect to the assistant.
journeys.frozen = async function frozen() {
  const ctx = await newCtx('zh-CN'); const page = await ctx.newPage();
  const pages = [['/radar', '页面不存在'], ['/backtest', '页面不存在'], ['/research', '页面不存在'], ['/research/daily', '页面不存在'], ['/tools', '页面不存在'],
    ['/tools/primary', '页面不存在'], ['/en/radar', 'Page not found']];
  // Deleted (not frozen) /design and /briefs are no longer public paths: the gate sends them to login first, so their 404 is
  // only visible in guest mode; in gate mode the check is that they are no longer public (login redirect, not a showcase).
  const deleted = ['/design', '/briefs', '/briefs/2026-12-01'];
  if (MODE === 'guest') pages.push(...deleted.map((p) => [p, '页面不存在']));
  for (const [p, title] of pages) {
    const r = await page.goto(BASE + p, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    const nf = page.getByRole('heading', { name: title, exact: true });
    await nf.waitFor({ timeout: 30_000 }).catch(() => {});
    check(`${p} → 404 app page "${title}" at the same URL`, r?.status() === 404 && new URL(page.url()).pathname === p && await nf.isVisible(), `${r?.status()} ${page.url()}`);
    if (p === '/radar') await shot(page, `frozen-radar-${MODE}`);
  }
  if (MODE === 'gate') {
    for (const p of deleted) {
      await page.goto(BASE + p, { waitUntil: 'networkidle' });
      const u = new URL(page.url());
      check(`deleted ${p} is no longer public: signed out → /login?next=${p}`, u.pathname === '/login' && u.searchParams.get('next') === p, page.url());
    }
  }
  const apis = {};
  for (const p of ['/api/radar', '/api/backtest', '/api/signals?ticker=AAPL', '/api/perspectives', '/api/brief', '/api/research/daily',
    '/api/cron/daily-brief', '/api/cron/daily-radar', '/api/cron/research-daily']) {
    const r = await getJson(p); apis[p] = r;
    check(`frozen API ${p} → 404 {"error":"not_found"}`, r.status === 404 && r.body?.error === 'not_found', `${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);
  }
  const stocks = await getJson('/api/stocks/AAPL'); apis['/api/stocks/AAPL'] = stocks;
  check('deleted mock GET /api/stocks/AAPL → 404, no mock stock', stocks.status === 404 && JSON.stringify(stocks.body ?? '').indexOf('"source":"mock"') === -1, `${stocks.status} ${JSON.stringify(stocks.body).slice(0, 120)}`);
  save(`api-frozen-${MODE}.json`, apis);
  if (MODE === 'guest') {
    await page.goto(BASE + '/skills', { waitUntil: 'domcontentloaded', timeout: 120_000 });
    const methods = page.getByRole('heading', { level: 2, name: '方法', exact: true });
    await methods.waitFor({ timeout: 60_000 }).catch(() => {});
    const u = new URL(page.url());
    check('guest /skills → /copilot#methods with the assistant methods list (#372)', u.pathname === '/copilot' && u.hash === '#methods'
      && await methods.isVisible() && await page.locator('#methods li').count() > 0, `${page.url()} items=${await page.locator('#methods li').count()}`);
    check('assistant page shows the source notice (numbers in answers are not yet sourced)', await page.getByRole('note').filter({ hasText: '回答中的数字暂不带出处' }).isVisible());
    await shot(page, 'skills-to-copilot-guest');
  }
  await ctx.close();
};

const ORDER = ['landing', 'watchlist', 'stock', 'quote-api', 'auth-gate', 'macro', 'intel-hub', 'frozen'];
let wanted = process.argv.slice(2);
if (!wanted.length || wanted.includes('all')) wanted = MODE === 'gate' ? ['landing', 'quote-api', 'auth-gate', 'frozen'] : ORDER;
const unknown = wanted.filter((w) => !journeys[w]);
if (unknown.length) { console.error(`drive: unknown journey(s) ${unknown.join(',')}; known: ${ORDER.join(' ')}`); process.exit(2); }

console.log(`drive: mode=${MODE} base=${BASE} evidence=${EVIDENCE}`);
for (const name of wanted) {
  current = { journey: name, mode: MODE, verifierSha, productSha, startedAt: new Date().toISOString(), checks: [] };
  console.log(`journey ${name}`);
  try { await journeys[name](); } catch (e) { check('journey completed without exception', false, e?.stack ?? e); }
  current.passed = current.checks.every((c) => c.pass);
  results.push(current);
}
await browser?.close().catch(() => {}); // disconnects CDP; the Chrome process stays for cleanup.sh
const file = path.join(EVIDENCE, `results-${MODE}.json`);
const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
fs.writeFileSync(file, JSON.stringify([...prev, ...results], null, 2));
const all = results.flatMap((r) => r.checks);
const failed = all.filter((c) => !c.pass).length;
const upstreamFailed = all.filter((c) => c.upstreamUnavailable).length;
console.log(`drive: ${all.length - failed}/${all.length} checks passed; ${results.filter((r) => r.passed).length}/${results.length} journeys passed`
  + `${upstreamFailed ? `; ${upstreamFailed} of the ${failed} failed check(s) are upstream-unavailable (counted as not passed)` : ''} → ${file}`);
process.exit(failed ? 1 : 0);
