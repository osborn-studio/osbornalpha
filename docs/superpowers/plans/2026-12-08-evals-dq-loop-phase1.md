# 评测尺子与数据质量闭环 · 第一期实施计划

> **给执行者：** 按任务顺序逐个实施，步骤用 `- [ ]` 勾选。每个任务一个提交。
> 本项目的分工规则高于通用计划模板：Fable 5.2 只指挥、设计、审阅，不手写代码；代码和验证由 Codex CLI 完成。所以本计划每个任务给出**文件、契约（类型与表结构）、必须先失败的测试用例（输入与期望）、命令和验收**，不给实现代码。契约里的类型定义是设计的一部分，Codex 照此实现。

**目标：** 两周内让 ⑤ 按时更新、② 美股双源、① 美股金标三把尺子和隔离区流程出第一组真实读数，并在 `/admin/dq` 顶部显示。

**做法：** 在现有 `src/lib/dq` 和 `src/lib/evals` 上扩展，不另起框架。新鲜度改为以登记表为准重算；读数由一个纯函数库汇总并每天存快照；隔离区先改三条规则再加按规则批量处置；金标用 F6 格式新建美股文件。

**技术栈：** Next.js（App Router）、TypeScript、Supabase PostgreSQL 17、Vitest、Playwright、Vercel Cron。

**规格：** `docs/superpowers/specs/2026-12-08-evals-dq-loop-design.md`　**画布：** <https://claude.ai/artifact/SUEMb6xw32UReg6vEEtzYg#artboard-Dq-Rulers>

---

## 0. 执行约定

**Codex 调用**（每个任务一次，提示词写进文件再传入）：

```bash
codex exec -s workspace-write -c 'model="gpt-6.3-astra"' -c 'model_reasoning_effort="medium"' --skip-git-repo-check -o <out> - < <prompt>
```

模型标识被拒时退回 `gpt-6.2-sol`。沙箱默认不能联网、不能写外接盘缓存；需要 `npm ci` 或访问 SEC 时给它联网和缓存目录写权限。Codex 的沙箱不能提交，也连不上本地 PostgreSQL：提交和数据库测试由指挥方在沙箱外运行。

**环境：**

- 实施用的工作树不能有 `.env.local`；先跑真实的 `npm ci`。
- 数据库测试前置 `LC_ALL=C`。
- 重活（安装依赖、构建、全量测试）用 `~/.local/bin/ssd-run <命令>`，同一时间只跑一个。
- `git commit` 单独一条命令运行（钩子会误拦带 `-n` 的复合命令）。暂存时写明路径，不用 `git add -A`。

**每个任务的自检（都要过才提交）：**

```bash
npx tsc --noEmit
npx eslint <本任务改动的文件>
LC_ALL=C npx vitest run <本任务的测试文件>
```

任务 12 之前再跑一次全量：`~/.local/bin/ssd-run npm run build` 和 `LC_ALL=C ~/.local/bin/ssd-run npx vitest run`。已知的本地全量偶发失败见项目记忆“Alpha local DB harness environment”，遇到时单独重跑该文件确认。

**不许做的事：** 不改实体主数据表（`issuers`、`securities`、标识类表）的结构；不改 `src/lib/facts/fixtures/gold/plan2.json`；不在夹具里放聚源等受许可限制的数据；不写任何关于公司其他私有产品的内容；不连生产库写入；不部署。

**公式哈希闭包（规格 §10a，高于各任务里的文件清单）：** `src/lib/judgments/methodologies/macro-regime.v2.test.ts` 第 250–337 行列出的文件必须与 `origin/main` 字节一致，其中包括 `src/lib/facts/types.ts`、`src/lib/facts/classify.ts`、`src/lib/facts/derive.ts`、`src/lib/facts/json-numbers.ts`、`src/lib/dq/raw-store.ts`、`src/lib/dq/reconcile/types.ts`。任务 6、7b、7c、10 里写着要改这些文件的地方，一律改为：新逻辑和新类型放进新文件（非标准期间用 `src/lib/facts/period-class.ts`），调用方改用新函数；新文件不得被闭包内任何文件引入；对账未关联原因放进 `detail` 的 JSON，取值固定为 `filing_absent`、`accession_mismatch`、`period_mismatch`。这些任务提交前后各跑一次 `npx vitest run src/lib/judgments/methodologies/macro-regime.v2.test.ts src/lib/macro/display-registry.hash.test.ts src/lib/judgments/formula-hash.test.ts`，哈希变了就停下报告。

实施中迁移增加到十个，任务 13 的上线清单以此为准（按编号顺序应用）：`20261227090000_dq_freshness_checked`、`090500_fact_abandon_manifest`、`091000_dq_ruler_snapshots`、`091500_dq_reconcile_unlinked`、`092000_dq_disposition_rules`、`093000_facts_nonstandard_duration`、`094000_industry_activation_batches`、`095000_dq_unlinked_reasons`、`096000_dq_reconcile_coverage`、`100000_company_fact_evidence_audience`。在同一事务内应用这批迁移，避免中途暴露未合并来源权限过滤的证据函数。

**需要 owner 亲口同意的步骤**标为 **【owner】**，执行者到这里停下并报告。

---

## 1. 文件结构

| 文件 | 责任 | 任务 |
|---|---|---|
| `src/lib/dq/datasets.ts`（改） | 登记表：每个数据集加期限、类别、开关、是否排期、是否单机 | 1 |
| `src/lib/dq/freshness.ts`（改） | 按登记表重算状态 | 1、2 |
| `src/lib/dq/freshness-schedule.test.ts`（新） | 登记表与 `vercel.json` 一致 | 1 |
| `supabase/migrations/20261227090000_dq_freshness_checked.sql`（新） | `dq_freshness.last_checked_at` | 2 |
| `src/lib/facts/sync.ts`、`src/lib/documents/sync.ts`、`src/lib/entities/load-sec.ts`、`src/lib/dq/calendar-sync.ts`（改） | “成功”与“检查过”分开记 | 2 |
| `src/lib/facts/tushare-statements.ts`、`src/lib/facts/sync.ts`、`src/lib/industry/index-memberships.ts`（改） | 失败原因带说明；月更重试 | 3 |
| `supabase/migrations/20261227091000_dq_ruler_snapshots.sql`（新） | 快照表 | 4 |
| `src/lib/dq/rulers/types.ts`、`freshness-ruler.ts`、`dual-source-ruler.ts`、`gold-ruler.ts`、`quarantine-ruler.ts`、`placeholders.ts`、`index.ts`、`snapshot.ts`（新） | 读数计算与快照 | 4 |
| `src/app/api/admin/dq/rulers/route.ts`（新） | 管理端读数接口 | 4 |
| `src/lib/dq/digest.ts`、`src/app/api/cron/dq-digest/route.ts`（新）、`vercel.json`（改） | 每日汇总与告警 | 5 |
| `src/lib/dq/reconcile/*`、`src/lib/evals/kinds/pairs.ts`、`registry.ts`、`src/lib/evals/adapters/pair-source-db.ts`（新）、`src/lib/evals/cli/run-cli.ts`（改） | 未关联单列；启用 `dual_source` | 6 |
| `src/lib/facts/tushare-statements.ts`、`classify.ts`、`types.ts`、`sync.ts`、`rules.ts`、`concepts.ts`、`edgar-companyfacts.ts`、`read.ts`（改） | 三条规则改动 | 7 |
| `supabase/migrations/20261227092000_dq_disposition_rules.sql`（新） | 处置规则表与批量执行函数 | 8 |
| `src/lib/dq/disposition/selectors.ts`、`rules.ts`、`apply.ts`（新）、`src/app/api/admin/dq/dispositions/route.ts`、`[rule_id]/route.ts`（新） | 处置规则 | 8 |
| `src/lib/industry/run-aggregation-us.ts` 及其 SQL（改） | SIC 聚合超时 | 9 |
| `src/lib/facts/concepts.ts`、`src/lib/facts/bank-revenue.ts`（新） | 银行营收 | 10 |
| `src/lib/evals/gold/schema.ts`、`admission.ts`（改）、`src/lib/evals/fixtures/gold/recorders.json`（改）、`scripts/evals/gold-us-read-a.ts`、`gold-us-read-b.ts`、`gold-us-merge.ts`（新）、`src/lib/evals/fixtures/gold/facts/us-annual-v1.json`（新） | 美股金标 | 11 |
| `src/app/(app)/admin/dq/*`、`src/lib/dq/dashboard*.ts`、i18n 文案文件（改） | 总览界面 | 12 |
| `docs/audits/2026-12-13-evals-dq-loop/first-readings.md`（新） | 第一组读数报告 | 13 |

---

## 任务 1：登记表字段与新鲜度重算

**文件：** 改 `src/lib/dq/datasets.ts`、`src/lib/dq/freshness.ts`；测试 `src/lib/dq/freshness.test.ts`、`src/lib/dq/datasets.test.ts`、新建 `src/lib/dq/freshness-schedule.test.ts`。

**契约：**

```ts
// datasets.ts：每个登记项新增
export type DatasetKind = 'periodic' | 'event' | 'one_off';
export interface DatasetPolicy {
  kind: DatasetKind;
  cadence: 'daily' | 'weekly' | 'monthly' | 'quarterly' | null; // periodic 才有
  maxAgeDays: number | null;      // periodic 由 cadence 推出：3 / 9 / 34 / 95；event 必填，默认 35；one_off 为 null
  reviewBy: string | null;        // one_off 必填，YYYY-MM-DD
  enabledBy: string | null;       // 功能开关的环境变量名；null 表示始终启用
  scheduled: boolean;             // 是否有定时任务
  singleHost: boolean;            // 是否依赖单机采集
}

// freshness.ts
export type FreshStatus =
  | 'fresh' | 'stale' | 'error' | 'never_ok' | 'review_due' | 'one_off' | 'disabled';
export interface FreshRow {
  dataset: string; status: FreshStatus; staleDays: number | null;
  lastOkAt: string | null; lastCheckedAt: string | null; lastAttemptAt: string | null;
  consecutiveErrors: number; lastErrorNote: string | null;
  unscheduled: boolean; singleHost: boolean; policy: DatasetPolicy;
}
export function evaluateFreshness(
  policy: DatasetPolicy,
  row: { last_ok_at: string | null; last_checked_at: string | null; last_attempt_at: string | null; consecutive_errors: number; detail: unknown } | null,
  now: Date,
  flags: Record<string, string | undefined>,
): FreshRow;
export function evaluateAll(rows: StoredRow[], now: Date, flags: Record<string, string | undefined>): FreshRow[]; // 登记表里每个数据集一行，没有存储行的也要出现
```

判定顺序：`enabledBy` 指向的开关关闭 → `disabled`；`one_off` 且过了 `reviewBy` → `review_due`，否则 `one_off`；没有 `last_ok_at` → `never_ok`；距 `last_ok_at` 超过 `maxAgeDays` → `stale`（`staleDays` = 超出的整天数）；`consecutive_errors ≥ 2` → `error`；其余 `fresh`。`consecutive_errors = 1` 且仍在期限内时状态为 `fresh`，`lastErrorNote` 非空。期限一律取登记表，不取存储行里的 `expected_cadence`。

特例写在登记表里：`dq.calendar.us` 的 `maxAgeDays` 为 5；`dq.calendar.cn` 为 3。

`enabledBy` 的取值：`documents.*` 系列按各自的 `DOCUMENTS_*` 开关；`broker_research` 按外资研报开关；`topics.replay` 按 `TOPICS_ENABLED`；`facts.cn` 与 `reconcile.cn.*` 按 `FACTS_CN_ENABLED`。开关名以代码里实际读取的为准，先 `grep` 确认再填。

`scheduled`：对照 `vercel.json`。已知没有排期的：`documents.extract`、`documents.candidates`、`issuers.a_stock`、`vendor.gildata.*`、`broker_research`、`topics.replay`（如其生产者是 `topic-drift` 或 `topic-verify`）。`singleHost`：`macro.akshare`。

18 个事件型数据集逐个定类别：确实只跑一次的回填（`entities.windows`、`entities.ah-link`、`industry.official` 等，以生产者是否为一次性脚本为准）标 `one_off`，`reviewBy` 填 `2027-03-31`；其余 `event`，`maxAgeDays` 35。

- [ ] **步骤 1：写失败的测试。** `freshness.test.ts` 新增用例（`now = 2026-12-09T12:00:00Z`）：

| 用例 | 输入 | 期望 |
|---|---|---|
| 事件型会过期 | `entities.sec`，`last_ok_at = 2026-10-20`（50 天前） | `stale`，`staleDays = 15` |
| 事件型期限内 | `entities.sec`，`last_ok_at = 2026-11-07` | `fresh` |
| 日更过期 | `documents.edgar`，开关开，`last_ok_at = 2026-11-07` | `stale`，`staleDays = 29` |
| 开关关闭 | `documents.edgar`，开关未设 | `disabled` |
| 从未运行 | `reconcile.cn.tushare_vs_cninfo_pdf_gold`，无存储行，`FACTS_CN_ENABLED=1` | `never_ok` |
| 失败 1 次仍在期限内 | `universe.csi300`，`last_ok_at = 2026-11-26`，`consecutive_errors = 1` | `fresh`，`lastErrorNote` 非空 |
| 失败 2 次 | 同上，`consecutive_errors = 2` | `error` |
| 日历特例 | `dq.calendar.us`，`last_ok_at = 2026-12-05` | `fresh` |
| 未排期标记 | `issuers.a_stock`，`last_ok_at = 2026-11-26` | `stale`，`unscheduled = true` |
| 一次性 | `entities.windows`，`now` 早于复查日 | `one_off` |
| 待复查 | 同上，`now = 2027-04-01` | `review_due` |
| 登记表全量 | `evaluateAll([], now, {})` | 返回行数等于登记表项数 |
| 周期以登记表为准 | 存储行 `expected_cadence = 'monthly'`、登记表为 `daily`，`last_ok_at` 5 天前 | `stale` |

`freshness-schedule.test.ts`：读 `vercel.json`，断言每个 `scheduled: true` 的数据集其生产者路由出现在 crons 里，每个 `scheduled: false` 的不出现。生产者路由与数据集的对应关系加在登记表里（字段 `cronPath: string | null`）。

- [ ] **步骤 2：运行确认失败。** `LC_ALL=C npx vitest run src/lib/dq/freshness.test.ts src/lib/dq/freshness-schedule.test.ts`，期望新增用例失败。
- [ ] **步骤 3：实现。** 改 `datasets.ts` 和 `freshness.ts`；`freshnessOf` 改为调用 `evaluateFreshness`；`src/lib/sources/admin-reader.ts:17` 和 `src/lib/dq/dashboard.ts` 里读 `status` 列的地方改读重算结果。全仓 `grep "dq_freshness"` 确认没有其他地方把存储的 `status` 当结论。
- [ ] **步骤 4：运行确认通过**，并跑本节自检三条命令。
- [ ] **步骤 5：提交。** `feat(dq): freshness from the registry — event max age, never-ok, disabled, unscheduled`

## 任务 2：“成功”与“检查过”分开

**文件：** 新建 `supabase/migrations/20261227090000_dq_freshness_checked.sql`；改 `src/lib/dq/freshness.ts`（写入函数）、`src/lib/facts/sync.ts:451-454`、`src/lib/documents/sync.ts:417`、`src/lib/entities/load-sec.ts:94`、`src/lib/dq/calendar-sync.ts:287`；测试各自的 `*.test.ts` 与 `src/lib/dq/dq-foundation.integration.test.ts`。

**迁移：**

```sql
alter table public.dq_freshness add column if not exists last_checked_at timestamptz;
comment on column public.dq_freshness.status is
  'Value at write time. Readers must recompute from the dataset registry; do not treat as current.';
```

**契约：** 写入函数的结果类型改为三种。

```ts
export type RunOutcome =
  | { kind: 'ok'; detail?: unknown }            // 更新 last_ok_at、last_checked_at、last_attempt_at，清零连续失败
  | { kind: 'checked'; detail?: unknown }       // 只更新 last_checked_at、last_attempt_at；不动 last_ok_at 和连续失败
  | { kind: 'error'; note: string; detail?: unknown }; // 更新 last_attempt_at，连续失败 +1，note 写进 detail.last_error
```

各生产者的规则：

| 生产者 | `ok` | `checked` | `error` |
|---|---|---|---|
| 事实同步 | 尝试数 > 0 且失败数 ≤ 尝试数的 10% | 尝试数 = 0（没有到期的公司） | 其余 |
| 文档同步 | 批次 `success` 且成功数 > 0 | idle | `partial`、失败 |
| 实体加载 | 批次 `success` | — | `partial`、失败 |
| 申报日历 | 一轮 `complete`、无失败成员、用时不超过登记表的期限 | 一轮仍在进行 | `complete_with_failures`、超时 |

事实同步现在“有公司在失败就整次不写新鲜度”（`sync.ts:454`）的分支去掉，改为照上表写，并把“连续失败 3 次以上的公司数”放进 `detail.failing_issuers`。

- [ ] **步骤 1：写失败的测试。**
  - `freshness.test.ts`：`checked` 不推进 `last_ok_at`；`error` 的 `note` 能在 `lastErrorNote` 读到。
  - `facts/sync` 的单元测试：尝试 0 家 → `checked`；尝试 20 家失败 2 家 → `ok`；尝试 20 家失败 3 家 → `error`。
  - `documents/sync` 的单元测试：idle → `checked`；5 家成功 1 家 → `error`。
  - `calendar-sync` 的单元测试：一轮 4 天完成、期限 5 天 → `ok`；一轮 6 天 → `error`。
  - 集成测试：迁移后列存在；写 `checked` 后 `last_ok_at` 不变。
- [ ] **步骤 2：运行确认失败。**
- [ ] **步骤 3：实现。**
- [ ] **步骤 4：运行确认通过**（集成测试由指挥方在沙箱外跑），自检。
- [ ] **步骤 5：提交。** `feat(dq): record "checked" separately from "ok"; tighten producer success rules`

## 任务 3：失败原因落地，月更重试

**文件：** 改 `src/lib/facts/tushare-statements.ts`、`src/lib/facts/sync.ts`、`src/lib/industry/index-memberships.ts`、`src/app/api/cron/filing-calendar/route.ts`（或日历路由的实际位置，先 `grep calendar_failed`）；测试对应的 `*.test.ts`。

**要求：**

1. `tushare_unavailable` 的错误项必须带 `message`：上游返回的 `code` 与 `msg`、HTTP 状态、接口名、是否超时。令牌等敏感值不得进入说明（沿用现有的脱敏函数）。
2. 被放弃的事实同步运行（`fact_sync_runs.status = 'abandoned'`）在 `manifest` 里写放弃原因和已完成的步骤。
3. 日历路由的 500 响应和批次错误里带异常说明（截到 300 字符）。
4. `universe.csi300`、`universe.star50`：上次成功早于本月且最近一次失败时，每天重试一次，最多 7 天。实现方式：把该任务的定时改为每日，任务内部判断“本月已成功则直接返回 `checked`”。`vercel.json` 相应修改，任务 1 的排期测试同步更新。

- [ ] **步骤 1：写失败的测试。**
  - Tushare 适配器：模拟返回 `{code: 40203, msg: '抱歉，您每分钟最多访问该接口200次'}` → 错误项的 `message` 含 `40203` 和接口名；模拟超时 → `message` 含 `timeout`；断言 `message` 里不含令牌字符串。
  - 成分任务：本月已成功 → `checked`，不调用上游；本月未成功、昨天失败 → 调用上游；连续失败第 8 天 → 仍调用（上限只限制告警重复，不停止重试）并在 `detail` 里写 `retry_day: 8`。
- [ ] **步骤 2：运行确认失败。**
- [ ] **步骤 3：实现。**
- [ ] **步骤 4：运行确认通过**，自检。
- [ ] **步骤 5：提交。** `fix(sync): keep upstream error text; retry monthly index memberships daily until they land`
- [ ] **步骤 6（诊断，不改代码）：** 指挥方在本地用 A 股失败名单里的一只（如 `601211.SH`）跑一次事实同步，把得到的错误说明记进 `docs/audits/2026-12-13-evals-dq-loop/cn-sync-failures.md`。若原因是限流或分页（`multi_page_unverified`），在该文件里写出修法并追加为任务 3b，仍按先失败测试的顺序做。本地运行需要 `TUSHARE_TOKEN`，只读上游，不写生产库。

## 任务 4：读数计算库与快照

**文件：** 新建 `supabase/migrations/20261227091000_dq_ruler_snapshots.sql`、`src/lib/dq/rulers/{types,freshness-ruler,dual-source-ruler,gold-ruler,quarantine-ruler,placeholders,index,snapshot}.ts`、`src/app/api/admin/dq/rulers/route.ts`；测试同目录 `*.test.ts` 与 `src/lib/dq/rulers/rulers.integration.test.ts`。

**迁移：**

```sql
create table public.dq_ruler_snapshots (
  snapshot_date date not null,
  ruler text not null check (ruler in ('gold','dual_source','provenance','calibration','freshness','quarantine')),
  status text not null check (status in ('pass','fail','unmeasured','stale')),
  value numeric,
  numerator bigint,
  denominator bigint,
  detail jsonb not null default '{}'::jsonb,
  computed_at timestamptz not null default now(),
  code_version text,
  primary key (snapshot_date, ruler)
);
alter table public.dq_ruler_snapshots enable row level security;
revoke all on public.dq_ruler_snapshots from anon, authenticated;
```

不建任何面向 `anon`、`authenticated` 的策略；只有服务端角色读写。

**契约：**

```ts
// types.ts
export type RulerId = 'gold' | 'dual_source' | 'provenance' | 'calibration' | 'freshness' | 'quarantine';
export type RulerStatus = 'pass' | 'fail' | 'unmeasured' | 'stale';
export interface RulerReading {
  ruler: RulerId; status: RulerStatus;
  value: number | null; numerator: number | null; denominator: number | null;
  passLine: string;            // 给界面显示的通过线文字键
  measuredAt: string | null;   // 读数依据的最新一次测量时间
  detail: Record<string, unknown>;
}
```

各尺子的纯函数（输入是已读出的行，输出 `RulerReading`）：

| 函数 | 输入 | 规则 |
|---|---|---|
| `freshnessRuler(rows: FreshRow[], now)` | 任务 1 的结果 | 分母 = 状态不是 `disabled`、`one_off` 的数据集数；分子 = `fresh` 数。`stale`、`error`、`never_ok` 任一存在即 `fail`。`detail.by_dataset` = `{数据集: 状态}`；`detail.counts` = 各状态数量；`detail.unresolved_over_3d` = 非新鲜超过 3 天的数量 |
| `dualSourceRuler(pairs)` | 每个配对最近一轮的一致、不一致、未关联、未比数量 | 只算美股配对。分母 = 一致 + 不一致；一致率 100% 且未关联为 0 才 `pass`。分母为 0 → `unmeasured`。`detail.cn = 'no_second_source'` |
| `goldRuler(run)` | `dq_eval_runs` 里 `official_reconciliation` 最近一次 `report` 模式运行的汇总 | 无运行 → `unmeasured`；分母 = 金标条数；相符率 100% 且未能比为 0 才 `pass`；运行早于 9 天 → `stale` |
| `quarantineRuler(stats)` | 各原因的未处理数、最早时间、是否有批准的处置规则 | `detail.open`、`detail.over_14d`、`detail.reasons_without_rule`；后两者都为 0 才 `pass`；`value` = `over_14d` |
| `placeholderRuler(id)` | — | `provenance`、`calibration` 返回 `unmeasured`，`detail.reason = 'phase_2'` |

`snapshot.ts`：`writeSnapshots(readings, date, codeVersion)` 用 `on conflict (snapshot_date, ruler) do update`，同一天重跑覆盖。`readTrend(ruler, weeks = 8)` 返回每周最后一次快照。

接口 `GET /api/admin/dq/rulers`：`requireAdminUser`；返回 `{readings: RulerReading[], trend: Record<RulerId, {date: string; value: number | null; status: RulerStatus}[]>, snapshotAt: string | null}`。任一尺子读取失败时该尺子返回 `{status: 'unmeasured', detail: {read_error: true}}`，其余照常。

- [ ] **步骤 1：写失败的测试。** 每个纯函数至少：全通过、有一项不通过、分母为 0、读数过旧四个用例。具体数字：
  - `freshnessRuler`：10 行里 7 `fresh`、1 `stale`、1 `disabled`、1 `one_off` → `numerator 7`、`denominator 8`、`fail`。
  - `dualSourceRuler`：一致 4381、不一致 0、未关联 67 → `value 1`、`fail`、`detail.unlinked = 67`；一致 4381、未关联 0 → `pass`；全 0 → `unmeasured`。
  - `goldRuler`：无运行 → `unmeasured`；144 条相符 144、未能比 0 → `pass`；相符 143 → `fail`；相符 140、未能比 4 → `fail` 且 `value = 140/144`。
  - `quarantineRuler`：`over_14d = 0` 且 `reasons_without_rule = 0` → `pass`；任一非 0 → `fail`。
  - 集成：`writeSnapshots` 同一天两次只有 6 行；`anon` 角色 `select` 返回权限错误。
  - 接口：非管理员 403；一个尺子抛错时其余五个仍返回。
- [ ] **步骤 2：运行确认失败。**
- [ ] **步骤 3：实现。**
- [ ] **步骤 4：运行确认通过**，自检。
- [ ] **步骤 5：提交。** `feat(dq): ruler readings and daily snapshots`

## 任务 5：每日汇总与告警

**文件：** 新建 `src/lib/dq/digest.ts`、`src/app/api/cron/dq-digest/route.ts`；改 `vercel.json`、`src/lib/dq/datasets.ts`（登记 `dq.digest`，日更）、`src/lib/observability/delivery.ts`（新增类别 `dq_daily`）；测试 `src/lib/dq/digest.test.ts`、路由测试。

**契约：**

```ts
export interface DigestInput {
  today: Record<string, FreshStatus>;            // 今天每个数据集的状态
  yesterday: Record<string, FreshStatus> | null; // 昨天快照里的；没有则为 null
  unresolvedSince: Record<string, string>;       // 非新鲜的数据集 → 开始日期
  readings: RulerReading[];
  date: string;                                   // YYYY-MM-DD
  adminUrl: string;
}
export interface Digest { send: boolean; subject: string; body: string; worsened: string[]; recovered: string[]; reminders: string[] }
export function buildDigest(input: DigestInput): Digest;
```

规则：

- `worsened`：昨天是 `fresh`、今天不是；或昨天不存在而今天不是 `fresh`、`disabled`、`one_off`。
- `recovered`：昨天不是 `fresh`、今天是。
- `reminders`：未解决天数为 3 的倍数且不小于 3 的。
- `send` 为真的条件：`worsened`、`recovered`、`reminders` 任一非空；或当天是周一（周报）。
- `yesterday` 为 `null`（首次运行）：`send` 为真，正文列出全部非新鲜项，标题注明“首次读数”。
- 正文版式照画布 `Dq-States` 的“每日告警”。`unresolvedSince` 存在 `freshness` 快照的 `detail.unresolved_since` 里，逐日延续。

路由 `GET /api/cron/dq-digest`：用 `cron-auth.ts` 的校验；依次计算读数、写快照、生成汇总、按需发送、把自身结果写成 `dq.digest` 的新鲜度（`ok`）。发送失败时快照仍然保留，`dq.digest` 记 `error`。`vercel.json` 排在每天 06:30 UTC（宏观同步之后）。

- [ ] **步骤 1：写失败的测试。**

| 用例 | 期望 |
|---|---|
| 今天与昨天完全相同、周三、无到期提醒 | `send = false` |
| `industry.agg.sic` 由 `fresh` 变 `stale` | `send = true`，`worsened` 含它，正文含“新鲜 → 过期” |
| `facts.cn` 由 `stale` 变 `fresh` | `recovered` 含它 |
| 某项未解决第 3 天、第 6 天 | 进 `reminders`；第 4 天不进 |
| 周一、无变化 | `send = true`，标题含“周报” |
| `yesterday = null` | `send = true`，标题含“首次读数” |
| 正文的尺子一行 | 含 `① … ② … ③ 未量 ④ 未量 ⑤ …` |
| 路由：发送抛错 | 快照已写；`dq.digest` 为 `error`；响应 200 且 `sent: false` |

- [ ] **步骤 2：运行确认失败。**
- [ ] **步骤 3：实现。**
- [ ] **步骤 4：运行确认通过**，自检。
- [ ] **步骤 5：提交。** `feat(dq): daily digest — alert on status changes, weekly summary on Mondays`

## 任务 6：对账未关联单列，启用 dual_source

**文件：** 改 `src/lib/dq/reconcile/pair-us-ixbrl.ts`、`src/lib/dq/dashboard.ts:151-186`、新迁移 `supabase/migrations/20261227091500_dq_reconcile_unlinked.sql`（重建 `dq_reconcile_failed_counts`，把 `left_unlinked` 分出去）、新建 `src/lib/evals/adapters/pair-source-db.ts`、改 `src/lib/evals/kinds/pairs.ts`、`src/lib/evals/kinds/registry.ts:12-16`、`src/lib/evals/cli/run-cli.ts:103`；测试对应文件与 `src/lib/evals/evals-store.integration.test.ts`。

**要求：**

1. 未关联的行在 `detail.unlinked_reason` 写三种之一：`filing_absent`（本地没有这份申报）、`accession_mismatch`、`period_mismatch`。
2. 汇总视图返回四个数：一致、不一致、未关联、未比。面板和任务 4 的 `dualSourceRuler` 读它。
3. `PairSource` 的数据库实现：只读 `dq_reconciliations` 中指定配对最新一轮（`cycle_id`）的行。登记配对 `us.companyfacts_vs_ixbrl`。`KIND_RUNNERS` 加 `dual_source`。注册表里该类型的停用标记去掉；其余三类的停用理由改成 §3.1 表里的“实际缺什么”。
4. `dual_source` 运行的判定沿用 `kinds/dual-source.ts`：容差 0.005；未关联计为“未能比”，使运行结果为不通过。

- [ ] **步骤 1：写失败的测试。**
  - 配对单元测试：本地无对应申报 → `left_unlinked` 且 `unlinked_reason = 'filing_absent'`。
  - 视图集成测试：插入 3 条一致、1 条不一致、2 条未关联 → 四个数为 3、1、2、0。
  - `pair-source-db`：两轮数据只返回最新一轮。
  - CLI：`--kind dual_source --mode ci` 不再返回 `kind_not_enabled`；其余三类仍返回并带新理由。
- [ ] **步骤 2：运行确认失败。**
- [ ] **步骤 3：实现。**
- [ ] **步骤 4：运行确认通过**，自检。
- [ ] **步骤 5：提交。** `feat(evals): enable dual_source over reconciliations; count unlinked separately`
- [ ] **步骤 6（诊断）：** 指挥方用只读查询把生产库现有 67 对未关联按申报号列出，查每一对属于三种原因的哪一种，记进 `docs/audits/2026-12-13-evals-dq-loop/unlinked-67.md`。能靠补关联解决的，写出修法并追加为任务 6b。

## 任务 7：三条隔离规则改动

每条规则一个提交。

### 7a：A 股“更新前后两行”

**文件：** 改 `src/lib/facts/tushare-statements.ts:174-185`；测试 `src/lib/facts/tushare-statements.test.ts`。

规则：同一来源引用、同一概念下，把行按 `update_flag` 分组；有 `update_flag = 1` 的行时只保留这些行，再判断是否多值。保留下来的行里值仍不同的，照旧 `ambiguous_value`。被舍弃的行记进该事实的来源元数据（`superseded_rows`，含定位串和原始哈希），不丢。

- [ ] **步骤 1：失败的测试。** 夹具全部用编造的公司和数值（不取自任何供应商的真实返回）：
  - 两行 `update_flag` 1 与 0，值 `9644444445` 与 `9644444000` → 一条事实，值 `9644444445`，`superseded_rows` 长度 1。
  - 两行都是 `update_flag = 1`、值不同 → `ambiguous_value`。
  - 两行都是 0、值不同 → `ambiguous_value`。
  - 只有一行 → 行为不变。
- [ ] **步骤 2–4：** 确认失败、实现、确认通过并自检。
- [ ] **步骤 5：提交。** `fix(facts-cn): prefer the updated row when Tushare returns both versions`

### 7b：美股非标准期间

**文件：** 改 `src/lib/facts/types.ts`（`Duration` 增加 `'NONSTANDARD'`）、`src/lib/facts/classify.ts`、`src/lib/facts/sync.ts:236`、`src/lib/facts/read.ts`、读取事实做序列和衍生指标的模块（先 `grep -rn "duration" src/lib` 列出全部使用点，逐个决定）；数据库里 `financial_facts.duration` 若有 `check` 约束，新迁移 `supabase/migrations/20261227093000_facts_nonstandard_duration.sql` 放宽它；测试 `classify.test.ts`、`read.test.ts`、同步的测试。

规则：`classifyDuration` 对 1 到 400 天、且不在四段内的期间返回 `'NONSTANDARD'`；小于等于 0、超过 400 天或日期无效仍返回 `'odd'`（照旧隔离）。`NONSTANDARD` 的事实正常入库，状态 `ok`。所有按期间取序列的读取（季度、半年、九个月、年度、TTM、同比、环比、行业聚合、判断输入）默认排除 `NONSTANDARD`；只有申报明细视图显式包含它，并带标记。

动手前先跑判断框架的公式哈希测试并记下结果：

```bash
LC_ALL=C npx vitest run src/lib/judgments/formula-hash.test.ts src/lib/judgments/methodology-sync.test.ts
```

改完再跑一次。如果已发布方法的哈希变了，**停下来报告**，不升方法版本，不改期望值。

- [ ] **步骤 1：失败的测试。**
  - `classifyDuration('2025-09-01','2025-12-21')`（111 天）→ `NONSTANDARD`；`('2025-01-01','2025-09-08')`（250 天）→ `NONSTANDARD`；`('2020-05-21','2020-06-30')`（40 天）→ `NONSTANDARD`；364 天、371 天 → `12M`（不变）；`('2025-01-01','2026-06-01')`（516 天）→ `odd`；起止相同 → `odd`。
  - 读取：一家公司有 3 个 `3M` 和 1 个 `NONSTANDARD` 的营收，季度序列只返回 3 个；`includeNonstandard: true` 返回 4 个。
  - 行业聚合与判断输入的现有测试不变且通过。
- [ ] **步骤 2–4：** 确认失败、实现、确认通过并自检；公式哈希测试前后一致。
- [ ] **步骤 5：提交。** `feat(facts): admit non-standard periods as NONSTANDARD, excluded from series`

### 7c：毛利恒等式同口径

**文件：** 改 `src/lib/facts/rules.ts:95-115`、`src/lib/facts/concepts.ts`、`src/lib/facts/edgar-companyfacts.ts:136-145`；测试 `rules.test.ts`。

规则：

1. 恒等式只对本申报的当期数校验：事实的期间止于该申报的报告期末。上年对比数不校验。
2. 校验用的营收和成本必须来自同一口径：登记“标签对”——`Revenues` 配 `CostOfRevenue`；`RevenueFromContractWithCustomerExcludingAssessedTax` 配 `CostOfGoodsAndServicesSold`；`SalesRevenueNet` 配 `CostOfGoodsSold`。实际取到的两个标签不成对时，不做恒等式校验，记一条警告（不隔离）。
3. 容差保持 0.5%。

- [ ] **步骤 1：失败的测试。**
  - 当期数、成对标签、差 0.3% → 通过；差 1% → `identity_gp`。
  - 上年对比数、差 10% → 不隔离。
  - 标签不成对（`Revenues` 与 `CostOfGoodsAndServicesSold`）、差 10% → 不隔离，有警告。
- [ ] **步骤 2–4：** 确认失败、实现、确认通过并自检；公式哈希测试前后一致，不一致则停下报告。
- [ ] **步骤 5：提交。** `fix(facts): check the gross-profit identity only on current-period, same-basis pairs`

## 任务 8：处置规则、批量执行、自动关闭

**文件：** 新建 `supabase/migrations/20261227092000_dq_disposition_rules.sql`、`src/lib/dq/disposition/{selectors,rules,apply}.ts`、`src/app/api/admin/dq/dispositions/route.ts`、`src/app/api/admin/dq/dispositions/[rule_id]/route.ts`；改 `src/lib/dq/quarantine.ts`、`src/lib/dq/facts-resolver.ts`、各同步的写入路径（自动关闭）；测试同目录 `*.test.ts` 与 `src/lib/dq/disposition/disposition.integration.test.ts`。

**迁移：**

```sql
create table public.dq_disposition_rules (
  rule_id uuid primary key default gen_random_uuid(),
  reason_code text not null,
  dataset text not null,
  selector_id text not null,
  selector_params jsonb not null default '{}'::jsonb,
  action text not null check (action in ('auto_close_on_pass','adopt_candidate','accept','reject')),
  rationale text not null check (length(trim(rationale)) > 0),
  status text not null default 'draft' check (status in ('draft','approved','revoked')),
  approved_by uuid,
  approved_at timestamptz,
  preview_count integer,
  applied_count integer,
  applied_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
alter table public.dq_disposition_rules enable row level security;
revoke all on public.dq_disposition_rules from anon, authenticated;

alter table public.dq_quarantine
  add column if not exists disposition_rule_id uuid references public.dq_disposition_rules(rule_id),
  add column if not exists resolution_kind text check (resolution_kind in ('rule','manual','auto'));
```

再加一个函数 `dq_apply_disposition(p_rule_id uuid, p_expected_count integer, p_actor uuid)`：在一个事务里锁住规则行；要求 `status = 'approved'` 且 `applied_at is null`；按 `selector_id` 对应的 SQL 条件选出 `open` 的条目；条数与 `p_expected_count` 相差超过 5%（且绝对差大于 5 条）时抛 `preview_drift`；对选中的条目写 `status`、`resolved_by`、`resolved_at`、`disposition_rule_id`、`resolution_kind = 'rule'`；写回 `applied_count`、`applied_at`。函数 `security definer`，`search_path` 固定，只授权给服务端角色。事实行的放行或采纳（现有 `facts-resolver.ts` 的逻辑）由应用层在同一请求里对选中条目逐条调用；任何一条失败则整批回滚（应用层用一个事务包住两步，或把放行逻辑也放进数据库函数——由实现者按 `facts-resolver.ts` 现有写法选择其一，并在提交说明里写明）。

**选择器。** `selectors.ts` 导出一个固定的表，不接受任意 SQL：

| `selector_id` | 选中 |
|---|---|
| `all_open_for_reason` | 该原因、该数据集全部未处理条目 |
| `cn_update_flag_pair` | `ambiguous_value` 中候选行恰好是 `update_flag` 1 与 0 各一的 |
| `us_nonstandard_period` | `odd_duration` 中期间在 1–400 天的 |
| `gp_prior_period_or_mixed_basis` | `identity_gp` 中属于上年对比数或标签不成对的 |
| `vendor_key_later_succeeded` | 厂商类原因中，同一键之后有成功取数记录的 |

每个选择器同时提供 TypeScript 谓词（单元测试用）和等价的 SQL 条件（数据库函数用），集成测试断言两者在同一批夹具上选出的集合相同。

**接口：**

- `POST /api/admin/dq/dispositions`：建草稿，返回预览（条数、涉及公司数、随机 5 条样本及原件链接）。
- `POST /api/admin/dq/dispositions/[rule_id]`，`{op: 'approve' | 'revoke'}`：批准即执行；撤销把这批条目恢复为 `open`、清空处置字段，并撤回因此放行的事实（恢复为 `quarantined`）。
- `GET /api/admin/dq/dispositions`：各原因现状（未处理数、涉及公司、最早时间、是否有批准的规则）和处置记录。
- 全部 `requireAdminUser`；写操作记操作人。

**自动关闭。** 事实同步、厂商同步在一个键写入成功后，调用 `autoCloseOnPass(dataset, naturalKey)`：存在已批准的 `auto_close_on_pass` 规则覆盖该原因时，把该键上未处理的条目关掉，`resolution_kind = 'auto'`。7a、7b 的规则改动上线后，重跑同步时原来被隔离的键会走到这里。

- [ ] **步骤 1：写失败的测试。**
  - 选择器谓词：每个至少一个命中、一个不命中的样本（样本为编造数据）。
  - 集成：建规则 → 预览 10 条 → 批准 → 10 条变 `resolved_accept`、带 `disposition_rule_id`；`applied_count = 10`。
  - 预览 10 条，执行前再插入 3 条匹配的 → `preview_drift`，没有任何条目被改。
  - 撤销 → 10 条回到 `open`；被放行的事实回到 `quarantined`。
  - 草稿状态不能执行；已执行的不能再执行。
  - 自动关闭：有已批准规则时同步成功关闭该键；没有规则时不关闭。
  - 接口：非管理员 403；理由为空 400。
  - 权限：`anon` 不能读规则表，不能执行函数。
- [ ] **步骤 2：运行确认失败。**
- [ ] **步骤 3：实现。**
- [ ] **步骤 4：运行确认通过**，自检。
- [ ] **步骤 5：提交。** `feat(dq): disposition rules — preview, approve, apply in bulk, revoke, auto-close on pass`

## 任务 9：SIC 聚合超时

**文件：** `src/lib/industry/run-aggregation-us.ts` 及它调用的数据库函数（先读代码定位）；测试同目录。

- [ ] **步骤 1（诊断）：** 指挥方用只读查询取第 9 代运行的批次记录，定位超时发生在哪一步；用 `explain`（不带 `analyze`）在生产库上看该语句的计划。把发现记进 `docs/audits/2026-12-13-evals-dq-loop/sic-agg-timeout.md`：哪条语句、行数规模、计划里的顺序扫描或嵌套循环。
- [ ] **步骤 2：** 在本地数据库用同等规模的合成数据（818 家公司、与生产相近的事实行数，用脚本生成，不导出生产数据）复现超时或接近超时的耗时。写一个集成测试：聚合在该规模下在语句超时的一半时间内完成。确认测试失败。
- [ ] **步骤 3：实现。** 按诊断结果选：按行业分批计算；或给过滤列加索引（新迁移）；或改写语句。不靠调大超时。
- [ ] **步骤 4：** 测试通过；现有聚合测试的结果逐值不变（方法版本不变）。自检。
- [ ] **步骤 5：提交。** `fix(industry): keep the SIC aggregation inside the statement timeout`

## 任务 10：银行营收映射

**文件：** 改 `src/lib/facts/concepts.ts:22`；新建 `src/lib/facts/bank-revenue.ts`；测试 `src/lib/facts/bank-revenue.test.ts`、`concepts.test.ts`。

**规则：** 发行人的 SIC 属于 `6021`、`6022`、`6029`、`6035`、`6036`，或属于 `6711`、`6712` 且该申报期报了 `InterestIncomeExpenseNet` 时，按银行处理：

1. 营收取 `RevenuesNetOfInterestExpense`；
2. 没有时取 `InterestIncomeExpenseNet + NoninterestIncome`，记为推算（来源里写两个输入的定位）；
3. 两者都没有时该期营收缺失，不回退到手续费标签。

其他发行人的映射顺序不变。映射代数 `mapping_gen` 加一。

动手前后各跑一次公式哈希测试（命令见任务 7b）。哈希变了就停下报告。

- [ ] **步骤 1：失败的测试。**（数值为编造）
  - 银行、三个标签都有（净收入 1000、合同收入 300）→ 营收 1000。
  - 银行、无净收入标签、净利息收入 700、非利息收入 300 → 营收 1000，标为推算，输入两项。
  - 银行、只有合同收入 300 → 营收缺失。
  - 非银行（SIC `3571`）、有 `Revenues` → 行为不变。
  - `6712` 但没有净利息收入 → 按非银行处理。
- [ ] **步骤 2–4：** 确认失败、实现、确认通过并自检。
- [ ] **步骤 5：提交。** `fix(facts): banks report net revenue, not fee income, as revenue`
- [ ] **步骤 6：【owner】** 上线后受影响的银行要重新同步（生产库写入）。指挥方先用只读查询列出受影响的发行人数量和现有营收事实条数，报给 owner，等同意。同时把口径变化写进给命题 7 的说明。

## 任务 11：美股金标 144 条

**文件：** 改 `src/lib/evals/gold/schema.ts`、`src/lib/evals/gold/admission.ts`、`src/lib/evals/fixtures/gold/recorders.json`、`src/lib/evals/types.ts:27-47`；新建 `scripts/evals/gold-us-read-a.ts`、`scripts/evals/gold-us-read-b.ts`、`scripts/evals/gold-us-merge.ts`、`src/lib/evals/fixtures/gold/facts/us-annual-v1.json`；更新 `src/lib/evals/fixtures/gold/lock.json`（用 `scripts/evals/lock-gold.ts`）；测试 `schema.test.ts`、`admission.test.ts`、新建 `src/lib/evals/gold/two-readings.test.ts`。

**公司与期间**（都在现有美股覆盖内，2026-12-13 核对）：AAPL、MSFT、COST、NVDA、WMT、AMZN、GOOGL、PEP、SBUX、INTC、HBAN（银行）、CINF（保险）。每家取最近两个已披露完整财年的 10-K。概念：`revenue`、`net_income`、`total_assets`、`total_liabilities`、`equity`、`operating_cash_flow`（概念名以 `src/lib/facts/concepts.ts` 里的规范名为准）。保险公司没有单列总营收以外的口径问题时照常取；某家公司的报表上确实没有某个概念的印刷值时，该条不建，并在文件头的 `omitted` 里写明原因。

**格式改动：**

```ts
// recorders.json 新增一类
{ "id": "method:ixbrl-display/1", "role": "method", "modules": ["facts"], "added_at": "2026-12-15", "approved_by": "owner",
  "description": "Displayed text of inline tags in the primary 10-K document, with scale and sign attributes" }
{ "id": "method:llm-table/1", "role": "method", "modules": ["facts"], "added_at": "2026-12-15", "approved_by": "owner",
  "description": "Row lookup by a language model over the tag-stripped statement table; model id and prompt version recorded per case" }

// GoldCase 新增可选字段
spot_check?: { by: string; at: string; result: 'match' | 'mismatch'; note?: string } | null;
readings?: { a: Reading; b: Reading };
interface Reading { method: string; text: string; unit_label: string; scale: number; locator: Record<string, string | number>; model?: string; prompt_version?: string }
```

校验规则：`reviewed_by ≠ recorded_by`；两者各自必须是 `recorders.json` 里登记的人或方法；两者都是方法时 `readings.a`、`readings.b` 必填，且换算后的规范值相等，否则拒绝入库。

**三个脚本：**

- `gold-us-read-a.ts <ticker> <accession>`：从 SEC 下载该申报的主文档（请求头用通用客户端名，遵守 SEC 的访问频率要求），解析内联标记，对每个目标概念找到合并报表里当期的标记，输出显示文本、`scale`、`sign`、元素标识和文档 SHA-256。同一概念出现多个当期标记且显示值不同 → 该条标 `needs_human`。
- `gold-us-read-b.ts <ticker> <accession>`：把同一文档里三张主表去掉全部标记后的纯文本表格，连同目标行的标准名称清单，交给模型，要求只返回该行当期列的印刷文本和表头里的单位说明。模型用平台配置里的非默认供应商（规格 D3）；记录模型标识和提示词版本。模型返回“找不到”或格式不合 → `needs_human`。
- `gold-us-merge.ts`：合并两次读数。相等 → 写入金标，`recorded_by = method:ixbrl-display/1`，`reviewed_by = method:llm-table/1`。不相等或任一 `needs_human` → 写入 `docs/audits/2026-12-13-evals-dq-loop/gold-us-needs-human.md`，不进金标文件。再按固定随机种子抽 10%（15 条）输出抽检清单 `gold-us-spot-check.md`：公司、期间、概念、印刷值、原件链接、位置。

这三个脚本不进 CI（要联网、要调模型）。它们的解析与合并逻辑抽成纯函数放在 `src/lib/evals/gold/two-readings.ts`，有单元测试。

- [ ] **步骤 1：写失败的测试。**
  - 校验：两个方法都登记、两次读数相等 → 通过；读数不等 → 拒绝；`reviewed_by` 未登记 → 拒绝；`reviewed_by = recorded_by` → 拒绝；人工录入加人工复核（旧形态）→ 仍通过。
  - 解析：一段编造的内联标记片段（`scale="6"`、显示 `1,234`、带负号属性）→ 规范值 `-1234000000`。
  - 合并：A 为 `1,234`（百万）、B 为 `1.234`（十亿）→ 相等；A `1,234`、B `1,243` → `needs_human`。
  - 抽检：固定种子下 144 条抽出 15 条，重复运行结果相同。
- [ ] **步骤 2：运行确认失败。**
- [ ] **步骤 3：实现校验、纯函数和三个脚本。**
- [ ] **步骤 4：运行确认通过**，自检。提交：`feat(evals): gold cases admitted on two independent readings`
- [ ] **步骤 5：生成金标。** 指挥方在沙箱外依次对 12 家 × 2 期运行两个读数脚本和合并脚本（联网；一次一家，不并发）。检查 `gold-us-needs-human.md` 的条数。
- [ ] **步骤 6：锁定并校验。** `npx tsx scripts/evals/lock-gold.ts`，再跑 CI 用的校验命令（`.github/workflows/ci.yml:31-76` 里的 `validate.ts --gold --lock --redact --gold-diff origin/main`），期望通过。提交：`feat(evals): US annual gold set v1`（提交里只有金标文件、锁文件和两份清单）。
- [ ] **步骤 7：【owner】** 把抽检清单交给 owner，15 条逐条对照原件；结果写回各条的 `spot_check`。`needs_human` 清单里的条目由 owner 看原件决定，决定后以 `recorded_by = owner`、`reviewed_by = method:ixbrl-display/1` 或另一方法入库。有任何一条抽检不符：停下，查清是读数方法的问题还是个案，再决定金标是否可用。
- [ ] **步骤 8：第一次评测运行（只读）。** `npx tsx scripts/evals/run.ts --kind official_reconciliation --module facts --set src/lib/evals/fixtures/gold/facts/us-annual-v1.json --mode report`。这一步读生产库、不写。把汇总记进任务 13 的报告。若匿名密钥读不到所需的表，改用只读查询把对应事实导出为本地临时文件再比对，并在报告里写明做法。
- [ ] **步骤 9：【owner】** 带 `--write-db` 的正式运行会写生产库的 `dq_eval_runs`，等 owner 同意后再跑。

## 任务 12：`/admin/dq` 总览界面

**文件：** 改 `src/app/(app)/admin/dq/page.tsx` 及其组件、`src/lib/dq/dashboard.ts`、`dashboard-view.ts`、`dashboard-blocks.ts`、中英文文案文件（先 `grep` 现有 `/admin/dq` 的文案键所在文件）；新建组件 `RulerTiles`、`NeedsAttention`、`FreshnessTable`（替换现有新鲜度表）、`EvalRunsTable`、`DispositionPanel`；测试组件测试与 `e2e` 下的管理页用例。

**设计依据：** 画布第 12 节，逐块对照。

- 桌面：<https://claude.ai/artifact/SUEMb6xw32UReg6vEEtzYg#artboard-Dq-Rulers>
- 隔离区处置：<https://claude.ai/artifact/SUEMb6xw32UReg6vEEtzYg#artboard-Dq-Quarantine>
- 状态：<https://claude.ai/artifact/SUEMb6xw32UReg6vEEtzYg#artboard-Dq-States>
- 手机：<https://claude.ai/artifact/SUEMb6xw32UReg6vEEtzYg#artboard-M-Dq-Rulers>

画板源文件在 `docs/superpowers/plans/assets/2026-12-13-dq-rulers-canvas/`。遵守 `DESIGN.md`：不用紫色、渐变、发光；圆角不超过 6px；Geist 与 Geist Mono；红绿只用于资产涨跌，状态用铜色（留意）和玫红（出错）。

**要求：**

1. 页面顶部五格尺子，数据来自 `GET /api/admin/dq/rulers`。每格：名称、读数、通过线、状态、近 8 周走势、上次量的时间。`unmeasured` 写“未量”；`stale` 读数变灰并写天数；`detail.read_error` 写“读取失败”并给重试。快照少于 2 次不画线。
2. “需要处理”五行，数量为 0 的行不显示；全为 0 时写“没有待处理的事项”。
3. 新鲜度表换成新词表（任务 1 的七种状态加“未排期”“单机采集”标记），列：数据集、周期、期限、上次成功、上次检查、状态、说明。筛选：全部、只看有问题的、已停用。
4. 对账区显示四个数，未关联给出原因分布。
5. 金标与评测运行：金标集列表、评测运行列表（读已有的 `GET /api/admin/evals`），每行可打开报告。
6. 隔离区：各原因现状表、处置规则面板（预览、样本、理由、批准）、处置记录、撤销。原有的逐条列表和按钮保留在下方。
7. 手机宽度（390）：五格竖排；表格改为两行一条；页面不横向滚动；批准按钮不出现，写明“批准要在桌面上做”。
8. `dq.digest` 过期时页面顶部显示横幅。
9. 非管理员只看到“此页仅管理员可见”，接口 403。
10. 中英文文案齐全；新增文案键不得硬编码中文。

- [ ] **步骤 1：写失败的测试。**
  - 组件：`RulerTiles` 对四种状态各渲染正确的文字；`unmeasured` 时页面上不出现 `0%` 或 `0`。
  - 组件：趋势点 1 个时不渲染折线。
  - 端到端（本地数据库夹具）：管理员打开页面看到五格；非管理员看不到任何读数；390 宽度下 `document.documentElement.scrollWidth <= clientWidth`。
  - 端到端：建处置草稿 → 看到预览条数 → 批准 → 记录里出现一行 → 撤销 → 条目恢复。
- [ ] **步骤 2：运行确认失败。**
- [ ] **步骤 3：实现。**
- [ ] **步骤 4：运行确认通过**；指挥方用浏览器预览逐块对照画布（桌面、390、深色与浅色），截图存 `docs/audits/2026-12-13-evals-dq-loop/ui/`。
- [ ] **步骤 5：提交。** `feat(admin-dq): rulers overview, freshness vocabulary, eval runs, bulk disposition`

## 任务 13：第一组读数报告与上线前检查

**文件：** 新建 `docs/audits/2026-12-13-evals-dq-loop/first-readings.md`。

- [ ] **步骤 1：全量自检。** `~/.local/bin/ssd-run npm run build`；`LC_ALL=C ~/.local/bin/ssd-run npx vitest run`；`npx tsc --noEmit`；`npm run lint`。全部通过；失败的贴出输出并修。
- [ ] **步骤 2：用只读查询算第一组读数**（不依赖迁移是否已应用到生产库）。指挥方写一个只读脚本，把生产库的 `dq_freshness`、`dq_reconciliations`、`dq_quarantine` 行读出来，喂给任务 1、4 的纯函数，得到 ⑤、②、隔离区的读数；① 取任务 11 步骤 8 的结果。
- [ ] **步骤 3：写报告。** 内容：每把尺子的读数、分子分母、是否通过、不通过的具体项；隔离区三条规则改动预计自动关闭的条数（用选择器在只读数据上数出来）和预计剩余人工条数；A 股同步失败、未关联 67 对、SIC 超时三份诊断的结论；③、④ 写“未量”及原因。
- [ ] **步骤 4：推送分支，PR 转为可审。** CI 绿。验证账号的标签流程见项目记忆“Alpha PR verifier loop”。
- [ ] **步骤 5：【owner】上线清单**，逐项等 owner 同意，本会话不部署：
  1. 按本文开头的迁移清单，在生产库依次应用十个迁移，并写入迁移历史行。
  2. 合并进 `main`，部署。
  3. 规则改动后的首次事实重跑（预计影响条数见报告）。
  4. 批准四条处置规则（A 股更新前后两行、美股非标准期间、毛利恒等式、厂商类自动关闭）。
  5. 银行发行人重新同步。
  6. 带 `--write-db` 的金标正式运行。
  7. 确认告警收件配置（规格 D5）。
- [ ] **步骤 6：上线后复核。** 第二天检查：`dq_ruler_snapshots` 有 6 行；收到首次读数的告警；`/admin/dq` 五格有数。把实际读数补进报告。

---

## 自查记录

| 规格条目 | 任务 |
|---|---|
| §4 读数结构、§4.2 快照表 | 4 |
| §5.1 金标规则与美股金标 | 11 |
| §5.2 双源、未关联 | 6 |
| §5.3 出处、§5.4 判断校准 | 第二期；第一期在任务 4 里以占位读数出现 |
| §5.5 状态词表、期限、成功定义、登记表字段 | 1、2 |
| §5.5 告警 | 5 |
| §5.6 规则改动 | 7 |
| §5.6 处置规则、执行、自动关闭、流程指标 | 8、4（`quarantineRuler`） |
| §6 故障 1–5 | 9、3、3、1、10 |
| §6 工程债可见 | 1（`scheduled`、`singleHost`） |
| §7 界面 | 12 |
| §8 第一期读数、owner 步骤 | 13 |
| §9 验收 | 各任务的测试；13 |

类型一致性：`FreshStatus`、`FreshRow`、`DatasetPolicy`（任务 1）被任务 4、5、12 使用；`RulerReading`、`RulerId`、`RulerStatus`（任务 4）被任务 5、12 使用；`RunOutcome`（任务 2）被任务 3、5 使用。名称在各任务里一致。
