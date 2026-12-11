# 定位收口（第一期）Implementation Plan

> **For agentic workers:** 本计划按 owner 的固定分工执行：指挥会话（Fable 5.2）只下达任务、审阅结果；代码和验证由 Codex CLI 完成。因此本计划每个任务给出的是**文件、接口、要先写的失败测试、验收命令**，不预写实现代码。步骤用 `- [ ]` 勾选跟踪。

**Goal:** 让对外页面与登录后的产品说同一件事——"会给出处的 AI 研究助理"，第一期只承诺今天成立的部分；删除假数据，冻结旧产品线。

**Architecture:** 冻结靠一张路径表加中间件统一返回 404，不逐页改。三个公开页重写，首页的数字来自一个只读、无参数、白名单的公开接口。导航从 7 项收为 5 项，新用户在宏观页多一条引导条。

**Tech Stack:** Next.js 15（App Router）、React 18、next-intl、Tailwind、Supabase（Postgres）、Vitest、Playwright。

**规格:** `docs/superpowers/specs/2026-12-08-positioning-consolidation-design.md`（下称"规格"）。**画布:** 统一画布第 9 节（`Pos-*`、`M-Pos-*`）。

---

## 执行约定

- **Codex 调用**（每个任务一次，提示词写入暂存目录的文件）：
  `codex exec -s workspace-write -c 'model="gpt-6.2-sol"' -c 'model_reasoning_effort="medium"' --skip-git-repo-check -o <out> - < <prompt>`
- **每份提示词固定包含**：本任务的"文件""失败测试""实现要点""验收命令"四段原文；规格的相关小节号；以及这几条约束——先写失败测试并贴出失败输出；不改实体主数据和事实库的表结构；不删除任何数据表；不新增依赖；文案中英都写；视觉只用 `DESIGN.md` 和 `src/app/globals.css` 的变量（不用紫色、渐变、发光，圆角不超过 6px）；仓库是公开的，不写入任何其他产品或内部主机的信息。
- **Codex 沙箱不能提交**：由指挥会话在审阅 diff 后提交。`git commit` 单独一条命令运行。
- **重活一次只跑一个**，并用 `~/.local/bin/ssd-run`：`npm run build`、`npm run test`（全量）、`npm run e2e`、`npm run test:migrations`。
- **每个任务的验收**（除任务自己列的命令外）：`npm run typecheck`、`npm run lint`、受影响的测试文件。每个 PR 结束时再跑全量 `npm run test` 和 `npm run build`。
- **分四个 PR**，按顺序合并，每个 PR 自身可上线：
  - PR-A（任务 1–3）：冻结与删除
  - PR-B（任务 4–8）：登录后界面
  - PR-C（任务 9–12）：公开页
  - PR-D（任务 13–15）：引导、语言前缀、收尾
- 不做部署。合并后的生产部署由 owner 另行安排。

## 执行中的修订（2026-12-10）

- 测试文件一律用仓库约定的 `*.test.ts`（本计划中写 `.test.tsx` 的地方以此为准）。
- 任务 4：还需改 `CompanyPage.tsx`、`ViewTabs.tsx`；"判断"页签行为不变。
- 任务 7 提到任务 6 之前执行（否则任务 6 的扫描会命中导航里的 `/tools`）。`usePerspectives` 移入 `stock/[ticker]/legacy/`。
- 任务 8：去掉"DCF 搜索改用证券主表接口"一条；增加 `hiphon-pm-deepdive` 去人格。
- 详见规格 §12。

## 文件结构（新增与主要改动）

| 文件 | 职责 |
|---|---|
| `src/lib/frozen/routes.ts`（新） | 冻结的页面前缀、接口前缀两张表；`isFrozenPath(pathname)` |
| `src/lib/frozen/routes.test.ts`（新） | 表与函数的单元测试 |
| `src/lib/frozen/no-dangling-links.test.ts`（新） | 扫描 `src` 中指向冻结或已删除路径的 `href`、`fetch` 字面量 |
| `src/middleware.ts` | 鉴权前调用 `isFrozenPath`；公开路径去掉 `/design`、加上 `/pricing`；`/en` 受保护路径重定向时写语言 cookie |
| `vercel.json` | 去掉三条定时任务 |
| `src/components/nav/nav-items.ts` 及其测试、`MoreSheet.tsx`、`TopBar.tsx`、`TabBar.tsx` | 5 项导航 |
| `src/components/research-ui/chain.ts` 及其测试 | 不显示关闭的环节，编号连续 |
| `src/lib/company/client.ts`、`src/app/(app)/stock/[ticker]/*`、`src/components/company/*` | 公司页页签 |
| `src/lib/agent/tools.ts`、`src/lib/agent/methods/*`、`src/app/(app)/copilot/*` | 助理工具、方法、页面 |
| `src/app/api/public/landing/route.ts`（新）、`src/lib/public-landing/read.ts`（新） | 首页只读数据 |
| `src/app/page.tsx`、`src/app/about/page.tsx`、`src/app/pricing/page.tsx`（新）、`messages/{zh,en}/landing.json` | 三个公开页 |
| `supabase/migrations/<时间戳>_profiles_onboarding.sql`（新） | `profiles.onboarding_dismissed_at` |
| `src/components/onboarding/FirstRunGuide.tsx`（新）、`src/app/api/onboarding/dismiss/route.ts`（新） | 引导条 |

---

## PR-A：冻结与删除

### Task 1: 冻结表与中间件

规格 §7。

**Files:**
- Create: `src/lib/frozen/routes.ts`、`src/lib/frozen/routes.test.ts`
- Modify: `src/middleware.ts`
- Test: `src/lib/frozen/routes.test.ts`；`src/middleware` 现有测试文件（若无则新建 `src/middleware.frozen.test.ts`）

**接口:**
```ts
export const FROZEN_PAGE_PREFIXES: readonly string[]  // '/radar', '/backtest', '/research', '/tools/primary'
export const FROZEN_PAGE_EXACT: readonly string[]     // '/tools'
export const FROZEN_API_PREFIXES: readonly string[]   // '/api/radar', '/api/backtest', '/api/signals', '/api/perspectives',
                                                      // '/api/brief', '/api/research',
                                                      // '/api/cron/daily-brief', '/api/cron/daily-radar', '/api/cron/research-daily'
export function isFrozenPath(pathname: string): 'page' | 'api' | null
```
前缀匹配规则：`pathname === prefix` 或以 `prefix + '/'` 开头。

- [ ] **Step 1: 写失败测试**（`routes.test.ts`）
  - 每个 `FROZEN_PAGE_PREFIXES` 元素 `p`：`isFrozenPath(p)`、`isFrozenPath(p + '/x')` 为 `'page'`。
  - `isFrozenPath('/tools')` 为 `'page'`；`isFrozenPath('/tools/dcf')` 为 `null`。
  - 每个 `FROZEN_API_PREFIXES` 元素 `p`：`isFrozenPath(p)`、`isFrozenPath(p + '/x')` 为 `'api'`。
  - 以下全部为 `null`：`/macro`、`/intel/industries`、`/stock/AAPL`、`/copilot`、`/watchlist`、`/portfolio/review`、`/analyst`、`/researcher`、`/radars`、`/api/evaluator/v1/observations/1`、`/api/dcf/AAPL`、`/api/briefing`、`/api/cron/facts-sync`。
- [ ] **Step 2: 运行确认失败** `npx vitest run src/lib/frozen/routes.test.ts`，预期：模块不存在。
- [ ] **Step 3: 实现 `routes.ts`**，测试通过。
- [ ] **Step 4: 写中间件失败测试**
  - 未登录与已登录两种情况下，请求每个冻结页面路径：响应状态 404（不是跳转到 `/login`）。
  - 请求每个冻结接口路径：状态 404，JSON 体 `{"error":"not_found"}`。
  - `/en/radar` 同样 404。
  - `/tools/dcf`、`/api/evaluator/v1/x` 走原有逻辑，不被拦。
- [ ] **Step 5: 实现**：在 `src/middleware.ts` 里，去掉 `/en` 前缀之后、公开路径与鉴权判断之前调用 `isFrozenPath`。页面命中时改写到站点 not-found（保持 404 状态码）；接口命中时直接返回 404 JSON。
- [ ] **Step 6: 验收** `npx vitest run src/lib/frozen src/middleware`、`npm run typecheck`、`npm run lint`。
- [ ] **Step 7: 提交** `feat(frozen): one route table, middleware returns 404 for frozen pages and APIs`

### Task 2: 停三条定时任务

**Files:**
- Modify: `vercel.json`
- Create: `src/lib/frozen/crons.test.ts`

- [ ] **Step 1: 写失败测试**：读取仓库根的 `vercel.json`，断言 `crons` 里没有任何 `path` 以 `FROZEN_API_PREFIXES` 中的元素开头；并断言 `/api/cron/facts-sync?market=US`、`/api/cron/macro-sync` 仍在。
- [ ] **Step 2: 运行确认失败**（现有三条命中）。
- [ ] **Step 3: 从 `vercel.json` 删除 `/api/cron/daily-radar`、`/api/cron/daily-brief`、`/api/cron/research-daily` 三个条目**，其余不动。路由文件保留。
- [ ] **Step 4: 验收** `npx vitest run src/lib/frozen/crons.test.ts`；检查仓库里是否有断言定时任务总数的测试或文档（`grep -rn "daily-brief\|research-daily" src scripts docs --include=*.ts --include=*.json`），同步更新测试。
- [ ] **Step 5: 提交** `chore(cron): stop daily-brief, daily-radar and research-daily`

### Task 3: 删除假数据页与 mock 接口

规格 §4"删除"行。

**Files:**
- Delete: `src/app/(app)/briefs/`（整个目录）、`src/app/design/`（整个目录）、`src/app/api/stocks/[ticker]/`（整个目录，先确认 `src/app/api/stocks/` 下没有其他在用路由，有则只删 `[ticker]`）
- Modify: `src/middleware.ts`（`PUBLIC_PATHS` 去掉 `/design`）；`src/components/TabBar.test.ts`、`TopBar.test.ts`、`nav/nav-items.test.ts` 中提到 `/briefs` 的用例；`messages/{zh,en}/*.json` 中只被这些页面使用的键
- Create: `src/lib/frozen/deleted-paths.test.ts`

- [ ] **Step 1: 写失败测试**：断言 `src/app/(app)/briefs`、`src/app/design`、`src/app/api/stocks/[ticker]` 三个路径在文件系统中不存在；断言 `src/middleware.ts` 源码不含 `'/design'`。
- [ ] **Step 2: 运行确认失败。**
- [ ] **Step 3: 删除**；用 `grep -rn "getStockOrStub\|generateMockBriefList" src` 找出因此变成无人引用的导出，一并删除（只删确实无引用的）。`src/lib/data/mock.ts` 的 `MOCK_UNIVERSE`、`MOCK_DATA` 不动。
- [ ] **Step 4: 验收** `npm run typecheck`、`npm run lint`、`npx vitest run src/lib/frozen src/components`、`~/.local/bin/ssd-run npm run build`。
- [ ] **Step 5: 提交** `feat: remove hard-coded briefs pages, the public design showcase and the mock stocks API`

**PR-A 收尾**：`~/.local/bin/ssd-run npm run test`、`~/.local/bin/ssd-run npm run build`；开 PR；CI 绿。

---

## PR-B：登录后界面

### Task 4: 公司页页签

规格 §6.5。画板 `Pos-States`。

**Files:**
- Modify: `src/lib/company/client.ts`（`VIEW_IDS` 去掉 `ai`、`signals`、`holdings`）；`src/app/(app)/stock/[ticker]/page.tsx`；`src/components/company/OverviewView.tsx`（移除信号卡）；`src/components/company/CompanyHeader.tsx`（加 DCF 入口，链接 `/tools/dcf?ticker=<ticker>`）；`messages/{zh,en}/company.json`、`market.json`
- Delete: `src/app/(app)/stock/[ticker]/legacy/SignalsView.tsx`、`HoldingsView.tsx`
- Keep（冻结，不再被引用）: `legacy/AiView.tsx`、`usePerspectives`
- Test: `src/lib/company/client.test.ts`（现有或新建）

- [ ] **Step 1: 写失败测试**
  - `VIEW_IDS` 精确等于 `['overview','statements','metrics','filings','tracking','judgments']`（`judgments` 是否显示仍由原开关决定）。
  - 解析视图参数的函数对 `'ai'`、`'signals'`、`'holdings'`、任意未知值返回 `'overview'`。
  - 概览视图渲染结果不含信号卡的文案键。
  - 页头含一个指向 `/tools/dcf` 且带当前 ticker 的链接。
- [ ] **Step 2: 运行确认失败。**
- [ ] **Step 3: 实现。** 确认 `/tools/dcf` 页面读取 `ticker` 查询参数并预填；不读则补上。
- [ ] **Step 4: 验收** 受影响测试、`npm run typecheck`、`npm run lint`；`e2e/company.spec.ts`、`company-fixture.spec.ts` 中若断言了被移除的页签，同步更新。
- [ ] **Step 5: 提交** `feat(company): drop placeholder and persona tabs, add DCF entry to the header`

### Task 5: 助理工具与五步决策框架

规格 §4（委员会、雷达、信号冻结；五段式去人格）。

**Files:**
- Modify: `src/lib/agent/tools.ts`（从工具注册表移除 `perspectives`、`radar`、`signals` 三个工具；实现函数保留在各自模块里）；`src/lib/agent/methods/john-cameron-5step.ts`、`src/lib/agent/methods/registry.ts`；`messages/{zh,en}/*` 中该方法的显示名与描述；`src/components/company/CompanyHeader.tsx` 里该方法的入口文案
- Test: `src/lib/agent/tools.test.ts`、`src/lib/agent/methods/*.test.ts`

- [ ] **Step 1: 写失败测试**
  - 工具注册表的名称集合不含 `perspectives`、`radar`、`signals`。
  - 方法 id 仍是 `john-cameron-5step`（历史 `ai_runs` 引用它）。
  - 该方法的中文显示名是"五步决策框架"，英文是"Five-step decision framework"。
  - 该方法的提示词文本和中英描述不含（不区分大小写）：`John`、`Cameron`、`Hiphon`、`Druckenmiller`、`德鲁肯米勒`、`PM agent`，也不含 `src/lib/data/personas.ts` 里任何人物的中英文姓名。
- [ ] **Step 2: 运行确认失败。**
- [ ] **Step 3: 实现。** 提示词只改人设与人物指称，五个步骤的结构和输出格式不变。
- [ ] **Step 4: 验收** `npx vitest run src/lib/agent src/app/api/copilot`、`npm run typecheck`、`npm run lint`。
- [ ] **Step 5: 提交** `feat(copilot): unregister frozen tools; make the five-step method persona-free`

### Task 6: 清掉指向冻结功能的调用

**Files:**
- Modify: `src/app/(app)/portfolio/review/page.tsx`（去掉对 `/api/signals/*` 的调用及其展示）；`src/app/(app)/settings/page.tsx`（去掉 `ManualDeliveryControls`）；`src/components/UsageToday.tsx` 与 `usage-today-format.ts`（只列 `copilot`，以及专题开放时的 `topic_summary`）；`src/app/(app)/copilot/CopilotClient.tsx`（去掉"存入 Brain"按钮及其对 `/api/research/sources/from-diligence` 的调用）；`src/app/(app)/intel/page.tsx`（去掉 `/skills` 链接，任务 8 再接到助理页）；`src/app/(app)/analyst/*`（"群报告"按钮：只在服务端判定当前用户有权限时渲染）；`src/app/(app)/portfolio/decisions/page.tsx`、`src/app/(app)/intel/methods/page.tsx` 中指向冻结路径的链接
- Keep: `src/components/ManualDeliveryControls.tsx` 及其测试（冻结）
- Create: `src/lib/frozen/no-dangling-links.test.ts`

- [ ] **Step 1: 写失败测试**（`no-dangling-links.test.ts`）：遍历 `src/**/*.{ts,tsx}`，排除 `*.test.*`、`src/lib/frozen/`、以及被冻结功能自己的目录（`src/app/(app)/radar`、`backtest`、`research`、`tools/primary`、`tools/page.tsx`、`src/app/api/{radar,backtest,signals,perspectives,brief,research}`、`src/app/api/cron/{daily-brief,daily-radar,research-daily}`、`src/lib/research`、`src/lib/brief`、`src/components/research`、`src/components/ManualDeliveryControls.tsx`、`src/app/(app)/stock/[ticker]/legacy`）。在剩余文件里用正则抓取引号内以 `/` 开头的字符串字面量，对每个调用 `isFrozenPath`，并额外检查 `/briefs`、`/design`、`/legacy-demo`、`/api/stocks/`。断言命中列表为空，失败时打印文件与行号。
- [ ] **Step 2: 运行确认失败**，把输出的命中列表作为本任务的工作清单。
- [ ] **Step 3: 逐处移除。** `/about` 里的 `/legacy-demo` 留给任务 11（本任务先把 `src/app/about/page.tsx` 加入排除表，任务 11 结束时移出）。`/tools/page.tsx` 对 `/backtest`、`/skills` 的链接在冻结目录内，不处理。
- [ ] **Step 4: "群报告"按钮测试**：无权限用户的页面渲染结果不含该按钮；有权限用户含。
- [ ] **Step 5: 验收** `npx vitest run src/lib/frozen src/components src/app`、`npm run typecheck`、`npm run lint`。
- [ ] **Step 6: 提交** `refactor: remove calls and links into frozen features`

### Task 7: 导航 5 项与研究链条

规格 §6.1。画板 `Pos-FirstRun`、`M-Pos-FirstRun`。

**Files:**
- Modify: `src/components/nav/nav-items.ts`、`nav-items.test.ts`、`more-sheet.test.ts`、`MoreSheet.tsx`、`src/components/TopBar.tsx`、`TopBar.test.ts`、`TabBar.tsx`、`TabBar.test.ts`、`tab-active.ts`、`tab-active.test.ts`；`messages/{zh,en}/common.json`（`nav` 键）；`src/components/research-ui/chain.ts`、`chain.test.ts`、`ResearchChain.tsx`；`src/app/(app)/portfolio/` 的子导航（加"分析师 / Analyst"，链接 `/analyst`）；`src/app/(app)/intel/foreign-research/page.tsx`（公开开关关闭时 `notFound()`）

**目标值:**
```ts
NAV_ITEMS = [
  { id: 'research',  navKey: 'research',  href: '/macro',     match: ['/macro', '/intel', '/stock'] },
  { id: 'assistant', navKey: 'assistant', href: '/copilot',   match: ['/copilot'] },
  { id: 'watchlist', navKey: 'watchlist', href: '/watchlist', match: ['/watchlist'] },
  { id: 'portfolio', navKey: 'portfolio', href: '/portfolio', match: ['/portfolio', '/analyst'] },
  { id: 'settings',  navKey: 'settings',  href: '/settings',  match: ['/settings'] },
]
PHONE_TAB_IDS = ['research', 'assistant', 'watchlist', 'portfolio']
MORE_IDS = ['settings']
```
文案：`research` 研究 / Research；`assistant` 助理 / Assistant；`watchlist` 自选 / Watchlist；`portfolio` 我的投资 / Portfolio；`settings` 设置 / Settings。

- [ ] **Step 1: 改测试为目标值（失败）**
  - `NAV_ITEMS` 的 id 顺序、href、match 如上。
  - `activeNavId('/macro/history')`、`('/intel/industries/sic/7372')`、`('/stock/AAPL')` 为 `'research'`；`('/copilot')` 为 `'assistant'`；`('/analyst/x')`、`('/portfolio/review')` 为 `'portfolio'`；`('/tools/dcf')` 为 `null`。
  - "更多"面板的条目：设置、语言、主题、关于；不含分析、工具。
  - 研究链：外资与专题都关闭时，返回的环节恰为宏观、行业、公司，编号 `01`、`02`、`03`；外资开放、专题关闭时为四个环节，编号 `01`–`04`。
  - 外资研报列表页：公开开关关闭时调用 `notFound()`。
- [ ] **Step 2: 运行确认失败。**
- [ ] **Step 3: 实现。** TopBar 的标志仍链接 `/macro`。
- [ ] **Step 4: 验收** `npx vitest run src/components`、`npm run typecheck`、`npm run lint`；`e2e/smoke.spec.ts`、`authed.spec.ts` 中依赖旧导航文案的断言同步更新。
- [ ] **Step 5: 提交** `feat(nav): five items — research, assistant, watchlist, portfolio, settings`

### Task 8: 助理页

规格 §6.4。画板 `Pos-Assistant`。

**Files:**
- Modify: `src/app/(app)/copilot/page.tsx`、`CopilotClient.tsx`；`messages/{zh,en}/` 中助理页文案；`src/app/(app)/intel/page.tsx`（原 `/skills` 链接改指 `/copilot#methods`）；`src/components/DcfStudio.tsx`（搜索改调证券主表的搜索接口——先在 `src/app/api/securities/` 下确认现有搜索路由及其返回结构，按它适配；不新建接口）
- Create: `src/app/(app)/copilot/MethodsAndTools.tsx`、`RecentOutputs.tsx`、`SourceNotice.tsx`
- Replace: `src/app/(app)/skills/page.tsx` 改为 `redirect('/copilot#methods')`
- Test: 各新组件的 `*.test.tsx`

- [ ] **Step 1: 写失败测试**
  - `SourceNotice`：渲染一段 `role="note"` 的说明，中文含"回答中的数字暂不带出处"，英文含"do not carry sources yet"；没有关闭按钮。
  - `MethodsAndTools`：列出通用问答、公司尽调、五步决策框架、DCF 估值；每项带数据性质标签，前三项为"未存档数据 / Unarchived data"，DCF 为"披露事实，可打开出处 / Filing facts, sources open"；不出现 perspectives、radar、signals、一级市场提纲。条目来自方法注册表与工具注册表，不另写一份清单。
  - `RecentOutputs`：有数据时列出标题、方法、日期；空时显示"还没有产出。发送一个问题后，结果会保存在这里。"及英文对应。数据来自现有 `/api/artifacts`。
  - `/skills` 页面模块导出的默认组件调用 `redirect('/copilot#methods')`。
  - `DcfStudio` 的搜索请求地址不含 `/api/search`。
- [ ] **Step 2: 运行确认失败。**
- [ ] **Step 3: 实现**，页面结构按画板：页头（含今日用量）→ 说明 → 提问与最近产出两栏 → 方法与工具。
- [ ] **Step 4: 验收** `npx vitest run "src/app/(app)/copilot" src/components`、`npm run typecheck`、`npm run lint`。
- [ ] **Step 5: 提交** `feat(copilot): assistant page with source notice, methods and recent outputs`

**PR-B 收尾**：全量测试、构建、`~/.local/bin/ssd-run npm run e2e`（本地能跑的部分）；开 PR；CI 绿。

---

## PR-C：公开页

### Task 9: 首页只读接口

规格 §5.1"数据来源"。

**Files:**
- Create: `src/lib/public-landing/read.ts`、`read.test.ts`、`src/app/api/public/landing/route.ts`、`route.test.ts`

**接口:**
```ts
type Unavailable = { status: 'unavailable' }
type LandingFigure = {
  status: 'ok'
  seriesId: 'US_CPI_YOY'
  value: number
  unit: 'percent'
  observationPeriod: string   // 例如 '2026-10'
  publisher: string           // 'BLS via FRED'
  fetchedAt: string           // ISO 8601
  contentHash: string         // 存档对象的 sha256
  sourceUrl: string
}
type LandingCount = { status: 'ok'; count: number; asOf: string }
type LandingPayload = {
  figure: LandingFigure | Unavailable
  coverage: {
    macroSeries: LandingCount | Unavailable
    industries: LandingCount | Unavailable
    companies: LandingCount | Unavailable
  }
}
export async function readLanding(deps: LandingDeps): Promise<LandingPayload>
```
`LandingDeps` 是四个可注入的读取函数（一个取观测值及出处，三个取数量），便于测试。生产实现复用宏观模块已有的序列读取与证据读取函数、行业与公司模块已有的计数查询；先在 `src/lib/macro/`、`src/lib/industry/`、`src/lib/company/` 里找到它们再接，不新建表、不新写 SQL 视图。

- [ ] **Step 1: 写失败测试**
  - 四个依赖都成功：返回的四部分都是 `status: 'ok'`，`seriesId` 恒为 `'US_CPI_YOY'`。
  - 任一依赖抛错：对应部分为 `{ status: 'unavailable' }`，其余不受影响，函数不抛。
  - 观测值依赖返回的序列 id 不是 `US_CPI_YOY`：`figure` 为 `unavailable`。
  - 路由：`GET` 返回 200 与上述结构；带任意查询参数时结果相同（参数被忽略）；响应头含 `Cache-Control`，`s-maxage=600`；非 `GET` 方法 405。
  - 路由文件不读取 `request.nextUrl.searchParams`（源码断言）。
- [ ] **Step 2: 运行确认失败。**
- [ ] **Step 3: 实现。** 路由无需登录（`/api/*` 在中间件里本来就是公开的）；用服务端只读客户端；不返回任何超出上述类型的字段。
- [ ] **Step 4: 验收** `npx vitest run src/lib/public-landing src/app/api/public`、`npm run typecheck`、`npm run lint`。
- [ ] **Step 5: 提交** `feat(landing): read-only public endpoint for one licensed figure and coverage counts`

### Task 10: 首页重写

规格 §5.1。画板 `Pos-Landing`、`Pos-Landing-en`、`M-Pos-Landing`、`Pos-States`。

**Files:**
- Modify: `src/app/page.tsx`、`messages/zh/landing.json`、`messages/en/landing.json`（除 `about` 子树外全部重写；`about` 留给任务 11）
- Create: `src/components/landing/FigureWithSource.tsx`、`CoverageLine.tsx` 及各自测试
- Modify: 现有禁用词测试（`forbidden-terms.test.ts`，先用 `git ls-files | grep forbidden-terms` 定位）

**文案**（中文；英文见画板 `Pos-Landing-en`，逐句对应）：
- 页面标题：`OsbornAlpha · 会给出处的 AI 研究助理`
- 主标题：`会给出处的 AI 研究助理`
- 副标题：`宏观、行业、公司三段研究链。研究链页面上的每个数字都能打开出处；事实与判断分开；缺失就写缺失。`
- 主视觉注：`不构成投资建议。右侧是一个真实数字和它的出处，不是示意。`
- 助理说明：`助理回答中的数字目前不带出处，请以研究链页面为准。我们正在让助理只引用可打开出处的数据。`
- 其余各段文案取画板原文。

- [ ] **Step 1: 写失败测试**
  - 禁用词（对 `messages/{zh,en}/landing.json` 去掉 `about` 子树后的全部值，以及 `src/app/page.tsx` 源码）：简报、委员会、大师、雷达、回测、置信度、PM、巴菲特、芒格、德鲁肯米勒、John Cameron、StockMonitor；英文 brief、committee、master、radar、backtest、confidence、Buffett、Munger、Druckenmiller。另禁："回答里的每个数字""every number in an answer""every number in its answers"。
  - `src/app/page.tsx` 与 `src/components/landing/*` 源码不含 `SAMPLE_ROWS`，不含形如 `[+-]\d+(\.\d+)?%` 的字面量，不含 `radial-gradient`、`linear-gradient`、`backdrop-blur`、`rounded-2xl`、`rounded-xl`、`rounded-full`、`animation`。
  - `FigureWithSource`：`status: 'ok'` 时显示数值、观测期、发布机构、取数时间、存档哈希前 12 位、原始链接；`unavailable` 时显示"暂不可用 / Unavailable"及说明，DOM 中不含任何数字字符。
  - `CoverageLine`：`ok` 时显示数量与截止日期；`unavailable` 时显示"暂不可用"。
  - 首页渲染：含指向 `/pricing`、`/about`、`/register`、`/login` 的链接；已登录时主按钮指向 `/macro`。
- [ ] **Step 2: 运行确认失败。**
- [ ] **Step 3: 实现。** 首页是服务端组件，直接调用 `readLanding`（不经 HTTP）。颜色只用 `globals.css` 的变量；卡片圆角 `rounded-md`（6px）以内；无动画背景。手机宽度下各段纵向堆叠，不横向滚动。
- [ ] **Step 4: 验收** 受影响测试、`npm run typecheck`、`npm run lint`、`~/.local/bin/ssd-run npm run build`；`e2e/smoke.spec.ts` 中首页断言同步更新。
- [ ] **Step 5: 提交** `feat(landing): rewrite the home page around the research chain and one sourced figure`

### Task 11: 关于页

规格 §5.2。画板 `Pos-About`。

**Files:**
- Modify: `src/app/about/page.tsx`、`messages/{zh,en}/landing.json` 的 `about` 子树；`src/lib/frozen/no-dangling-links.test.ts`（把 `src/app/about/page.tsx` 移出排除表）

- [ ] **Step 1: 写失败测试**
  - 任务 10 的禁用词表同样适用于 `about` 子树和 `src/app/about/page.tsx`；另禁：`legacy-demo`、`github.com`、`launchd`、`Telegram`、`Next.js`、`Supabase`、`Vercel`。
  - 源码不含 `COMMITTEE_KEYS`。
  - 文案值不含表情符号（断言不匹配 `\p{Extended_Pictographic}`）。
  - 页面含三条原则、"是什么 / 不是什么"表、三个覆盖数量（复用 `CoverageLine`）、免责声明组件。
- [ ] **Step 2: 运行确认失败。**
- [ ] **Step 3: 实现**，文案取画板原文。
- [ ] **Step 4: 验收** 受影响测试、`npx vitest run src/lib/frozen`、`npm run typecheck`、`npm run lint`。
- [ ] **Step 5: 提交** `feat(about): rewrite the about page; drop the old name, persona list and dead links`

### Task 12: 定价页

规格 §5.3。画板 `Pos-Pricing`、`Pos-States`。

**Files:**
- Create: `src/app/pricing/page.tsx`、`src/lib/billing/public-limits.ts`、`public-limits.test.ts`；`messages/{zh,en}/landing.json` 加 `pricingPage` 子树
- Modify: `src/middleware.ts`（`PUBLIC_PATHS` 加 `/pricing`）；`src/lib/billing/quota.ts`（导出配额表供只读使用，不改数值）；`.env.example`（加三个变量的说明，不填值）

**接口:**
```ts
export type PublicLimitRow = { feature: 'copilot' | 'topic_summary'; free: number; pro: number }
export function publicLimitRows(opts: { topicsOpen: boolean }): PublicLimitRow[]
// 恒含 copilot；topicsOpen 为 true 时追加 topic_summary；永不含 perspectives、brief_preview
export function proPriceDisplay(env: Record<string, string | undefined>, locale: 'zh' | 'en'): string | null
// 读 NEXT_PUBLIC_PRO_PRICE_DISPLAY_ZH / _EN；两者任一缺失或为空白时两种语言都返回 null
```

- [ ] **Step 1: 写失败测试**
  - `publicLimitRows({topicsOpen:false})` 只有 `copilot` 一行，数值等于配额表里的 free、pro 值（从配额表读，不在测试里写死 20、100 以外的来源——测试直接对比导出的配额表）。
  - `publicLimitRows({topicsOpen:true})` 两行。
  - `proPriceDisplay`：两个变量都有值时返回对应语言的值；缺一个时两种语言都是 `null`。
  - 页面：`proPriceDisplay` 为 `null` 时 Pro 卡显示"邀请制 / By invitation"，无金额、无购买链接；`NEXT_PUBLIC_CONTACT_EMAIL` 有值时显示该地址的纯文本，无值时不显示联系方式。有价格时显示金额和指向 `/login`（未登录）或 `/settings`（已登录）的升级链接。
  - 页面首句为规格 §5.3 的那一句。
  - 中间件：未登录请求 `/pricing`、`/en/pricing` 不跳转登录。
  - 任务 10 的禁用词表适用于 `pricingPage` 子树。
- [ ] **Step 2: 运行确认失败。**
- [ ] **Step 3: 实现。** 首页的定价段此前已在任务 10 改为一句话加链接。
- [ ] **Step 4: 验收** 受影响测试、`npm run typecheck`、`npm run lint`、`~/.local/bin/ssd-run npm run build`。
- [ ] **Step 5: 提交** `feat(pricing): public pricing page that states the real quota difference`

**PR-C 收尾**：全量测试、构建；端到端冒烟补一条：未登录依次打开 `/`、`/en`、`/about`、`/en/about`、`/pricing`、`/en/pricing`，均 200 且含各自主标题；开 PR；CI 绿。

---

## PR-D：引导、语言前缀、收尾

### Task 13: 首次登录引导条

规格 §6.2。画板 `Pos-FirstRun`、`M-Pos-FirstRun`。

**Files:**
- Create: `supabase/migrations/<UTC 时间戳>_profiles_onboarding.sql`；`src/app/api/onboarding/dismiss/route.ts`、`route.test.ts`；`src/components/onboarding/FirstRunGuide.tsx`、`FirstRunGuide.test.tsx`
- Modify: `src/app/(app)/macro/page.tsx`（在页头之上渲染引导条）；`src/lib/supabase/database.types.ts`（`profiles` 加字段）；`messages/{zh,en}/common.json` 加 `onboarding` 子树

**迁移内容**（只此两句，可重复执行）：
```sql
alter table public.profiles add column if not exists onboarding_dismissed_at timestamptz;
update public.profiles set onboarding_dismissed_at = now() where onboarding_dismissed_at is null;
```
迁移文件时间戳必须晚于仓库里现有最新迁移；先 `ls supabase/migrations | tail -3` 确认。迁移只进仓库，**不在本会话对生产库执行**。

- [ ] **Step 1: 写失败测试**
  - 接口 `POST /api/onboarding/dismiss`：未登录 401；已登录时把当前用户的 `onboarding_dismissed_at` 设为当前时间并返回 `{ ok: true }`；重复调用不改已有时间戳；非 `POST` 405。只更新调用者自己的行。
  - `FirstRunGuide`：传入 `dismissedAt = null` 时渲染三步（文案取画板）和"不再显示 / Dismiss"按钮；点击后调用接口并从 DOM 移除；传入非空时不渲染任何内容。三步的链接分别是当前页锚点、`/intel/industries`、`/intel/companies`。按钮高度不小于 44px。
  - 宏观页：服务端读取当前用户的 `onboarding_dismissed_at` 并传给组件。
- [ ] **Step 2: 运行确认失败。**
- [ ] **Step 3: 实现。**
- [ ] **Step 4: 验收** 受影响测试、`npm run typecheck`、`npm run lint`、`~/.local/bin/ssd-run npm run test:migrations`（本地数据库环境：`LC_ALL=C`、不使用 `.env.local`）。
- [ ] **Step 5: 提交** `feat(onboarding): first-run guide on the macro page`

### Task 14: `/en` 前缀保留语言

规格 §6.3。

**Files:**
- Modify: `src/middleware.ts`
- Test: 中间件测试文件

- [ ] **Step 1: 写失败测试**：请求 `/en/macro`（已登录）得到指向 `/macro` 的重定向，且响应带 `Set-Cookie: NEXT_LOCALE=en`；未登录时重定向到 `/login`（带回跳目标 `/macro`），同样带该 cookie；请求 `/macro`（无前缀）不改 cookie。
- [ ] **Step 2: 运行确认失败。**
- [ ] **Step 3: 实现**：在处理"`/en` 前缀加受保护路径"的那个分支里，给重定向响应设置 `NEXT_LOCALE=en`，cookie 属性与 `src/components/nav/language-preference.ts` 写入时一致。
- [ ] **Step 4: 验收** `npx vitest run src/middleware`、`npm run typecheck`、`npm run lint`。
- [ ] **Step 5: 提交** `fix(i18n): keep English when an /en link points at a signed-in page`

### Task 15: 收尾

**Files:**
- Modify: `docs/superpowers/specs/2026-11-04-SPEC-INDEX.md`（追加本规格一行与状态）；`DESIGN.md`（"Cards (Stock Cards, Brief Cards, Radar Cards)""Radar Card"两小节标注"已冻结，见 2026-12-08 定位收口规格"，不删内容）；`README.md` 中若有旧定位描述，改为新的一句话定位

- [ ] **Step 1:** 全量 `~/.local/bin/ssd-run npm run test`。
- [ ] **Step 2:** `~/.local/bin/ssd-run npm run build`。
- [ ] **Step 3:** `~/.local/bin/ssd-run npm run e2e`（本地可跑的部分）。
- [ ] **Step 4:** 本地起开发服务，用浏览器逐页核对画板：`/`、`/en`、`/about`、`/pricing`、登录后的 `/macro`（新账号与老账号各一次）、`/copilot`、`/stock/<一个美股>`、`/portfolio`、手机宽度下的底栏与"更多"；逐个请求冻结表里的路径确认 404。把核对结果（含截图）贴进 PR。
- [ ] **Step 5:** 更新文档并提交 `docs: record the positioning consolidation`。
- [ ] **Step 6:** 开 PR；CI 绿。

---

## 规格覆盖对照

| 规格小节 | 任务 |
|---|---|
| §3.1 第一期硬约束（公开页不得出现完整承诺） | 10、11、12 的禁用词测试 |
| §4 冻结：雷达、回测、信号、委员会、推送、Research OS、一级市场提纲、工具首页 | 1、2、5、6 |
| §4 删除：`/briefs`、`/design`、`/api/stocks/[ticker]`、公司页占位视图 | 3、4 |
| §4 改造：分析师、助理、五段式、技能目录、DCF | 5、6、7、8、4 |
| §4 外资研报关闭时 404 | 7 |
| §5.1 首页 | 9、10 |
| §5.2 关于 | 11 |
| §5.3 定价 | 12 |
| §6.1 导航、研究链条 | 7 |
| §6.2 引导条 | 13 |
| §6.3 `/en` 前缀 | 14 |
| §6.4 助理页 | 8 |
| §6.5 公司页 | 4 |
| §7 冻结实现、残留引用清理 | 1、6 |
| §8 对本体包第二期的影响 | 无代码任务；本计划不改任何 §8 所列表的结构，唯一的结构变更是任务 13 的 `profiles` 一列 |
| §9 测试 | 各任务的失败测试；15 |

## 本计划不做的事

- 不删除任何数据表（规格 §8.3 的三张候选表保持原样）。
- 不对生产库执行迁移，不部署。
- 不动 `/api/diag/tushare`、行情类接口的鉴权、`MOCK_UNIVERSE`（规格 §4.2 的后续项）。
- 不做助理引用约定（第二期）。
