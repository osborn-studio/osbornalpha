# 判断记录（命题 5 第一期）Implementation Plan

> **For agentic workers:** 本计划按 owner 的固定分工执行：指挥会话（Fable 5.2）只下达任务、审阅结果；代码和验证由 Codex CLI 完成。因此每个任务给出的是**文件、接口、要先写的失败测试、实现要点、验收命令**，不预写实现代码。步骤用 `- [ ]` 勾选跟踪。

**Goal:** 把已登记的宏观象限判断按“地区 + 参考月份”汇总成一份公开、可核对、不可事后修改的判断记录：每日哈希摘要存证，免登录页面如实列出全部判断及判定结果。

**Architecture:** 在现有判断底座（F4）之上加薄层，不改 F4 的表、触发器、结算与校准。汇总是纯函数；存证是两张只追加的新表加一个每日任务和一个 GitHub 定时工作流；页面只读公开数据。`TRACK_RECORD_LEDGER_ENABLED` 控制每日任务、CLI 和两个摘要接口，`TRACK_RECORD_ENABLED` 控制页面、汇总接口和两处入口链接，并隐含启用存证。两个开关默认关闭。

**Tech Stack:** Next.js 15（App Router）、React 18、next-intl、Tailwind、Supabase（PostgreSQL 17）、Vitest、Playwright、GitHub Actions。

**规格:** `docs/superpowers/specs/2026-12-13-judgment-track-record-design.md`（下称“规格”）。**画布:** 统一画布第 10 节 https://claude.ai/artifact/SUEMb6xw32UReg6vEEtzYg （`Tr-*`、`M-Tr-*`；源文件在 `docs/superpowers/plans/assets/2026-12-13-track-record-canvas/`）。

---

## 执行约定

- **Codex 调用**（每个任务一次，提示词写入暂存目录的文件）：
  `codex exec -s workspace-write -c 'model="gpt-6.3-astra"' -c 'model_reasoning_effort="medium"' --skip-git-repo-check -o <out> - < <prompt>`
  模型被拒时退回 `gpt-6.2-sol`，其余参数不变。
- **每份提示词固定包含**：本任务的“文件”“接口”“失败测试”“实现要点”“验收命令”原文；规格的相关小节号；以及这几条约束——
  - 先写失败测试并贴出失败输出，再实现；
  - 不修改 F4 已有的表、触发器、函数、方法文件（`supabase/migrations/20261116090000_judgments.sql` 及之后已锁定的迁移一律不动；`src/lib/judgments/methodologies/**`、`origins.ts`、`formula-hash.ts` 及其哈希闭包内的文件不动）；
  - 不新增依赖；
  - 文案中英都写；视觉只用 `DESIGN.md` 和 `src/app/globals.css` 的变量（不用紫色、渐变、发光，圆角不超过 6px）；
  - 仓库是公开的，不写入任何其他产品、内部主机或客户的信息；
  - 沿用所在目录已有的代码风格与测试写法。
- **Codex 沙箱不能提交、连不上 PostgreSQL**：指挥会话审阅 diff 后按明确路径暂存并提交；`git commit` 单独一条命令运行。需要数据库的测试（`*.integration.test.ts`、`npm run test:db`、`npm run test:migrations`）由指挥会话运行，失败输出回传给 Codex 修。
- **本地数据库测试环境**：`LC_ALL=C`，不放 `.env.local`，依赖用全新的 `npm ci`。
- **重活一次只跑一个**，并用 `~/.local/bin/ssd-run`：`npm ci`、`npm run build`、`npm run test`（全量）、`npm run test:db`、`npm run test:migrations`、`npm run e2e`。
- **每个任务的验收**（除任务自己列的命令外）：`npm run typecheck`、`npm run lint`、受影响的测试文件。每个 PR 结束时再跑全量 `npm run test`、`npm run test:db`、`npm run build`。
- **分两个 PR**，按顺序合并，开关关闭时都不改变线上行为：
  - PR-A（任务 1–7）：汇总、存证、接口、核对脚本、GitHub 工作流
  - PR-B（任务 8–11）：页面、入口、运行手册
- **与命题 2 的文件重叠**：只有 `src/middleware.ts`（公开路径列表）和 `messages/*/judgments.json`、`messages/*/macro.json` 可能相碰。任务 9、10 开工前先 `git fetch`，若命题 2 的改动已进 `main` 就先合并 `main`；未进则只做最小插入。
- **不做任何生产操作**。规格第 15 节的每一步（生产迁移、部署、运行每日任务、建存证分支、法务确认、打开开关）都要 owner 本人逐步同意；合并进 `main` 也是。

## 文件结构

| 文件 | 职责 |
|---|---|
| `src/lib/judgments/track-record/types.ts`（新） | 记录单元、状态、汇总、存证的类型 |
| `src/lib/judgments/track-record/units.ts`（新） | 归组、计分登记选取、改判次数、单元状态（纯函数） |
| `src/lib/judgments/track-record/summary.ts`（新） | 分组计数、成立比例、Wilson 区间、基准（纯函数） |
| `src/lib/judgments/track-record/ledger.ts`（新） | 叶子哈希、当日摘要、链条校验（纯函数） |
| `src/lib/judgments/track-record/flag.ts`（新） | `trackRecordEnabled()` |
| `src/lib/judgments/track-record/reads.ts`（新） | 公开读取：判断、结算、摘要、叶子、停止公开的方法、校准状态 |
| `src/lib/judgments/track-record/ledger-job.ts`（新） | 每日存证任务的核心（依赖注入，可用内存实现测试） |
| `src/lib/judgments/track-record/ledger-db.ts`（新） | 任务用的数据库适配（服务端密钥） |
| `src/lib/judgments/track-record/payload.ts`（新） | 把单元、汇总、存证拼成接口返回体 |
| `supabase/migrations/<时间戳>_judgment_ledger.sql`（新） | 两张表、触发器、行级安全、三个函数 |
| `supabase/migrations.lock.json` | 追加新迁移的条目 |
| `src/app/api/cron/judgments-ledger/route.ts`（新）、`vercel.json` | 每日任务入口与定时 |
| `scripts/judgments/ledger.ts`（新） | 命令行运行每日任务（与定时入口同一核心） |
| `src/app/api/track-record/route.ts`、`digests/route.ts`、`digests/[day]/route.ts`（新） | 三个公开接口 |
| `scripts/judgments/verify-ledger.ts`（新）、`src/lib/judgments/track-record/verify.ts`（新） | 核对脚本及其核心 |
| `scripts/judgments/anchor-digests.mjs`（新）、`.github/workflows/ledger-anchor.yml`（新） | GitHub 存证 |
| `messages/{zh,en}/trackRecord.json`（新） | 页面文案 |
| `src/app/track-record/page.tsx`（新）、`src/components/track-record/*`（新） | 页面与组件 |
| `src/middleware.ts` | 公开路径加 `/track-record` |
| `src/components/macro/MacroJudgmentSlot.tsx`、`src/app/(app)/intel/methods/page.tsx` | 各加一个入口链接 |
| `docs/runbooks/judgment-ledger.md`（新） | 运行与人工处置手册 |

所有新的库代码放在 `src/lib/judgments/track-record/`，不放进 F4 方法的公式哈希闭包；任务 1 的验收里包含一条检查：`macro_regime@v2` 的 `formula_hash` 在本分支上不变。

---

## PR-A：汇总、存证、接口

### Task 1: 记录单元与状态

规格 §5。

**Files:**
- Create: `src/lib/judgments/track-record/types.ts`、`src/lib/judgments/track-record/units.ts`
- Test: `src/lib/judgments/track-record/units.test.ts`

**接口:**
```ts
// types.ts
export type UnitStatus = 'pending' | 'overdue' | 'held' | 'not_held' | 'void' | 'withdrawn' | 'abstained';

export interface TrJudgment {          // 一条判断，时间均为 UTC ISO 字符串
  judgment_id: string; subject_type: string; subject_key: string;
  methodology_id: string; methodology_version: string;
  as_of: string;                        // YYYY-MM-DD
  registered_at: string; retrospective: boolean;
  abstained: boolean; abstain_reason: string | null;
  selected: string | null;              // claim.selected
  reference_period: string | null;      // condition.params.reference_period
  condition_text: { zh: string; en: string } | null;
  settle_after: string | null; settle_by: string | null;
}
export interface TrSettlement {
  settlement_id: string; judgment_id: string; seq: number;
  kind: 'settled' | 'void' | 'withdrawn' | 'reopened';
  outcome: 'hit' | 'miss' | null; realized_class: string | null;
  reason: string | null; actor: string | null; settled_at: string;
}
export interface TrRevision { judgment: TrJudgment; status: UnitStatus; timeline: TrSettlement[] }
export interface TrUnit {
  key: string;                          // `${methodology_id}|${subject_type}|${subject_key}|${reference_period}`
  methodology_id: string; subject_type: string; subject_key: string; reference_period: string;
  status: UnitStatus;
  scoring: TrRevision | null;           // 计分登记；全弃权时为 null
  revisions: TrRevision[];              // 单元内全部登记（含计分登记），按 registered_at、judgment_id 升序
  changes: number;                      // 改判次数
  realized_class: string | null;        // 计分登记最新 settled 记录的实际象限
}
export interface TrUnitsResult { units: TrUnit[]; retrospective_excluded: number; ungrouped: TrJudgment[] }

// units.ts
export function referencePeriodOf(j: TrJudgment): string | null;   // 非弃权取 reference_period；弃权取 as_of 的 YYYY-MM
export function statusOf(j: TrJudgment, timeline: TrSettlement[], now: string): UnitStatus;
export function buildUnits(judgments: TrJudgment[], settlements: TrSettlement[], now: string): TrUnitsResult;
```

**失败测试（先写）:**
- 同一地区同一月 3 条非弃权登记 → 1 个单元，`scoring` 是 `registered_at` 最早的一条，`revisions.length === 3`。
- 两条 `registered_at` 相同 → 取 `judgment_id` 升序第一条。
- 先弃权、后非弃权 → `scoring` 是那条非弃权的；`status` 不是 `abstained`。
- 全是弃权 → `status === 'abstained'`、`scoring === null`，按 `as_of` 的月份归组。
- 同月先 v2 后 v3 → 同一单元。
- `retrospective: true` 的登记不进任何单元，`retrospective_excluded` 计数。
- 非弃权但 `reference_period` 为空 → 进 `ungrouped`，不丢弃。
- 改判次数：非弃权登记的 `selected` 序列 `A, A, B, A` → `changes === 2`；弃权登记不参与比较。
- 七种状态各一例：无结算且 `now ≤ settle_by` → `pending`；无结算且 `now > settle_by` → `overdue`；最新 `settled/hit` → `held`；`settled/miss` → `not_held`；`void` → `void`；`withdrawn` → `withdrawn`；全弃权 → `abstained`。
- 时间线 `settled(hit) → withdrawn → reopened → settled(miss)` → `not_held`；停在 `reopened` 且未过期 → `pending`。
- 单元状态只看计分登记的时间线，修订各自有自己的 `status`。
- 输入数组乱序不影响输出（对同一组数据打乱顺序，`JSON.stringify` 结果相同）。
- 函数不读系统时钟：对同一输入和同一 `now` 调用两次，结果逐字节相同。

**实现要点:** 纯函数，不引入 I/O；`now` 由调用方传入；排序用字符串比较（ISO 时间与 uuid 都可直接比较）。时间线按 `seq` 升序。

**验收:** `npx vitest run src/lib/judgments/track-record/units.test.ts`；`npx vitest run src/lib/judgments/formula-hash.test.ts src/lib/judgments/methodology-sync.test.ts`（确认方法哈希未变）。

- [ ] 写失败测试并确认失败
- [ ] 实现并通过
- [ ] typecheck、lint
- [ ] 提交 `feat(track-record): units and statuses`

### Task 2: 汇总

规格 §6。

**Files:**
- Create: `src/lib/judgments/track-record/summary.ts`
- Modify: `src/lib/judgments/track-record/types.ts`
- Test: `src/lib/judgments/track-record/summary.test.ts`

**接口:**
```ts
export const THRESHOLD_N_DECIDED = 20;
export interface TrCounts { held: number; not_held: number; void: number; withdrawn: number; pending: number; overdue: number; abstained: number; total: number; n_decided: number }
export interface TrRatio { held_share: number; wilson_low: number; wilson_high: number; baseline_share: number | null }   // 0–1，保留 6 位小数
export interface TrGroup { scope: 'all' | 'subject' | 'year' | 'subject_year'; subject_key: string | null; year: string | null; counts: TrCounts; ratio: TrRatio | null }
export function wilson95(k: number, n: number): { low: number; high: number };
export function summarize(units: TrUnit[]): TrGroup[];   // 顺序固定：all；subject 按 key 升序；year 降序；subject_year 按 (key, year 降序)
```

**失败测试（先写）:**
- 计数：给出七种状态各若干个单元，`counts` 各项与 `total`、`n_decided = held + not_held` 正确。
- `n_decided = 19` → `ratio === null`；`n_decided = 20` → `ratio` 非空。
- `wilson95(15, 20)` → `low ≈ 0.531299`、`high ≈ 0.888138`（容差 1e-6）；`wilson95(0, 20)` 的 `low === 0`；`wilson95(20, 20)` 的 `high === 1`。
- 基准：20 个已判定单元的 `realized_class` 为 12 个 A、5 个 B、3 个 C → `baseline_share === 0.6`。
- 任一已判定单元的 `realized_class` 为空 → `baseline_share === null`，其余字段照常。
- 分组：两个地区、两个年份 → 1 个 `all`、2 个 `subject`、2 个 `year`、4 个 `subject_year`，顺序如接口所述；年份取 `reference_period` 前四位。
- 重复运行逐字节相同；单元数组乱序不影响输出。

**实现要点:** Wilson 区间用 z = 1.959963984540054；数值四舍五入到 6 位小数后输出；不读时钟。

**验收:** `npx vitest run src/lib/judgments/track-record/summary.test.ts`

- [ ] 写失败测试并确认失败
- [ ] 实现并通过
- [ ] typecheck、lint
- [ ] 提交 `feat(track-record): summary with counts, ratio gate and baseline`

### Task 3: 叶子与摘要

规格 §7.2、§7.3。

**Files:**
- Create: `src/lib/judgments/track-record/ledger.ts`
- Modify: `src/lib/judgments/track-record/types.ts`
- Test: `src/lib/judgments/track-record/ledger.test.ts`

**接口:**
```ts
export const LEDGER_ALGORITHM = 'ledger-digest/1';
export const GENESIS_PREV = '0'.repeat(64);
export interface LedgerRow { kind: 'j' | 's'; row_id: string; day: string; payload: Record<string, unknown> }   // payload = 规格 §7.2 列出的字段，时间已是 UTC 微秒 ISO 字符串
export interface Leaf { kind: 'j' | 's'; row_id: string; row_sha256: string }
export interface DayDigest { day: string; seq: number; n_judgments: number; n_settlements: number; leaves_sha256: string; prev_digest: string; digest: string; algorithm_version: string }
export const JUDGMENT_LEAF_FIELDS: readonly string[];     // 规格 §7.2 的 20 个字段，顺序即规格顺序
export const SETTLEMENT_LEAF_FIELDS: readonly string[];   // 规格 §7.2 的 11 个字段
export function leafOf(row: LedgerRow): Leaf;             // 只取对应字段表里的键；缺键抛错；多余键忽略
export function leavesSha256(leaves: Leaf[]): string;     // 按 (kind, row_id) 升序，行格式 `j:<id>:<hash>` / `s:<id>:<hash>`，换行连接
export function dayDigest(day: string, seq: number, prev: string, leaves: Leaf[]): DayDigest;
export type ChainProblem = { day: string; code: 'gap' | 'seq' | 'prev_mismatch' | 'digest_mismatch' };
export function verifyChain(digests: DayDigest[]): ChainProblem[];
```

**失败测试（先写）:**
- `leafOf`：同一 payload 键顺序打乱，哈希相同；改动任一字段，哈希变化；payload 多一个无关键，哈希不变；缺一个必需键 → 抛错。
- 哈希用 `src/lib/judgments/canonical.ts` 的 `digest`（规范化 JSON 的 SHA-256）。
- `leavesSha256`：叶子顺序打乱结果相同；空数组等于空串的 SHA-256（`e3b0c442…b855`）；`j` 排在 `s` 前。
- `dayDigest`：`digest` 等于 `sha256([algorithm_version, day, prev, leaves_sha256].join('\n'))`；计数按种类统计。
- `verifyChain`：连续三天通过；缺一天 → `gap`；`seq` 不连续 → `seq`；第二天 `prev_digest` 不等于第一天 `digest` → `prev_mismatch`；篡改 `leaves_sha256` 而不改 `digest` → `digest_mismatch`；第一条的 `prev_digest` 不是 `GENESIS_PREV` → `prev_mismatch`。

**实现要点:** 纯函数。日期加一天用 UTC 计算，不依赖本地时区。

**验收:** `npx vitest run src/lib/judgments/track-record/ledger.test.ts`

- [ ] 写失败测试并确认失败
- [ ] 实现并通过
- [ ] typecheck、lint
- [ ] 提交 `feat(track-record): ledger leaves, daily digest and chain check`

### Task 4: 迁移——存证表与函数

规格 §7.4、§8。

**Files:**
- Create: `supabase/migrations/<时间戳>_judgment_ledger.sql`（时间戳取开工时 `supabase/migrations/` 中最大值之后的下一个 `YYYYMMDD090000`；合并前若 `main` 新增了更晚的迁移，改名排到最后）
- Modify: `supabase/migrations.lock.json`（按仓库现有做法追加条目；先读 `scripts/ci/research-checks.ts` 和 `scripts/ci/check-migration-history.ts` 了解锁文件与清单的规则）
- Test: `src/lib/judgments/track-record/ledger-db.integration.test.ts`（数据库集成测试，写法与夹具沿用 `src/lib/judgments/judgments-db.integration.test.ts` 和 `db-contract.ts`）

**数据库对象:**
```sql
-- 表（列见规格 §7.4）
public.judgment_ledger_digests(day date primary key, seq integer not null unique, n_judgments integer not null, n_settlements integer not null,
  leaves_sha256 text not null, prev_digest text not null, digest text not null unique, algorithm_version text not null, code_version text not null, created_at timestamptz not null default now())
public.judgment_ledger_leaves(day date not null references public.judgment_ledger_digests(day) on delete restrict, kind text not null check (kind in ('j','s')),
  row_id uuid not null, row_sha256 text not null, primary key (kind, row_id))
-- 两张表各挂 <表名>_append_only（before update or delete）与 <表名>_no_truncate（before truncate），执行已有的 public.judgments_append_only()
-- 行级安全开启；anon、authenticated、service_role 只有 select；不授予任何写权限

-- 读：某一 UTC 日的行，时间列已格式化为 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'（UTC），as_of 为 'YYYY-MM-DD'
-- security invoker：服务端密钥看到全部行，匿名只看到公开方法的行
public.judgment_ledger_rows(p_day date) returns table(kind text, row_id uuid, day date, payload jsonb)

-- 写：security definer，只授予 service_role
public.append_ledger_digest(p_day date, p_seq integer, p_n_judgments integer, p_n_settlements integer, p_leaves_sha256 text,
  p_prev_digest text, p_digest text, p_algorithm_version text, p_code_version text, p_leaves jsonb) returns jsonb
-- 返回 {"status":"inserted"} 或抛出下列错误码之一（errcode '23514'，消息即错误码）：
--   ledger_day_not_closed      p_day 不早于当前 UTC 日
--   ledger_gap                 p_day 不是上一条的次日；无上一条时 p_day 不是库内最早一条判断的 UTC 登记日
--   ledger_seq                 p_seq 不是上一条 seq + 1（首条须为 1）
--   ledger_prev_mismatch       p_prev_digest 不等于上一条 digest（首条须为 64 个 '0'）
--   ledger_leaves_mismatch     p_leaves 的 (kind,row_id) 集合与库内当日 judgments / judgment_settlements 的行不完全一致，或计数不符
--   unanchored_rows            库内存在归属日期早于 p_day 且未在 judgment_ledger_leaves 中的行
-- 函数开头取一个事务级咨询锁，防止并发写入

-- 读：当前不公开但曾经公开过的方法版本（security definer，只返回计数与时间）
public.track_record_hidden_methods() returns table(methodology_id text, version text, n_judgments bigint, hidden_since timestamptz)
```
行的归属日期：判断取 `(registered_at at time zone 'UTC')::date`，结算取 `(settled_at at time zone 'UTC')::date`。

**失败测试（先写，数据库集成测试）:**
- 对 `judgment_ledger_digests`、`judgment_ledger_leaves` 的 update、delete、truncate 均被拒绝（错误消息含 `append_only`）。
- 登记一条判断后，直接 `update public.judgments set claim = …` 被拒绝（错误消息含 `append_only`）。这是“发布即定格、不可改写”的验收证据。
- `append_ledger_digest` 逐项拒绝：当日或未来日期；跳过一天；`seq` 错；`prev_digest` 错；叶子少一条、多一条、计数不符；存在更早的未入账行（先入账第 2 天再补插第 1 天的行，用测试夹具直接插入指定 `registered_at`）。
- 正常路径：连续两天入账成功，第二次用同一天再调 → `ledger_gap`（不是重复写入）。
- 无任何判断的日子可以入账（叶子为空，计数为 0）。
- `judgment_ledger_rows`：服务端密钥角色返回当日全部判断与结算；匿名角色只返回公开方法的行；时间列格式符合 `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$`；判断行的 payload 键集合等于 `JUDGMENT_LEAF_FIELDS`，结算行等于 `SETTLEMENT_LEAF_FIELDS`。
- 匿名角色可 select 两张存证表；匿名与登录角色调用 `append_ledger_digest` 被拒绝。
- `track_record_hidden_methods`：方法从公开改为不公开后返回一行（条数正确，`hidden_since` 为事件时间）；从未公开过的方法不返回；当前公开的方法不返回。

**实现要点:**
- 只新增对象，不 `alter` 任何已有表或函数。函数一律 `set search_path = ''`、对象名带 `public.`。
- 生产库的 `postgres` 角色不是超级用户：`security definer` 函数创建后显式 `revoke execute … from public, anon, authenticated` 再按需 `grant`；注意 Supabase 默认权限会给新函数授予 anon/authenticated 的执行权。
- 迁移必须可在全新库上通过 `npm run test:migrations`。
- 若 `scripts/ci/research-checks.ts` 的关键测试清单要求登记新的集成测试文件，一并登记。

**验收（指挥会话运行）:** `~/.local/bin/ssd-run npm run test:migrations`；`~/.local/bin/ssd-run npm run test:db`（至少新集成测试与 `judgments*.integration.test.ts` 通过）。

- [ ] 写迁移与失败的集成测试
- [ ] 指挥会话跑迁移演练与数据库测试，回传结果直至通过
- [ ] 锁文件追加条目
- [ ] 提交 `feat(track-record): ledger tables, append function and public reads (migration)`

### Task 5: 每日存证任务

规格 §7.5、§13。

**Files:**
- Create: `src/lib/judgments/track-record/flag.ts`、`ledger-job.ts`、`ledger-db.ts`、`src/app/api/cron/judgments-ledger/route.ts`、`scripts/judgments/ledger.ts`
- Modify: `vercel.json`（新增 `/api/cron/judgments-ledger`，`30 0 * * *`）
- Test: `src/lib/judgments/track-record/ledger-job.test.ts`、`src/app/api/cron/judgments-ledger/route.test.ts`；数据库集成用例加入 Task 4 的集成测试文件

**接口:**
```ts
// flag.ts
export function trackRecordEnabled(env?: NodeJS.ProcessEnv): boolean;   // 仅当 TRACK_RECORD_ENABLED === '1'

// ledger-job.ts
export const MAX_DAYS_PER_RUN = 60;
export interface LedgerJobDeps {
  now(): Date;
  lastDigest(): Promise<DayDigest | null>;
  firstJudgmentDay(): Promise<string | null>;           // 库内最早一条判断的 UTC 登记日
  rowsForDay(day: string): Promise<LedgerRow[]>;
  append(d: DayDigest, leaves: Leaf[], codeVersion: string): Promise<void>;   // 数据库拒绝时抛出带 code 的错误
  codeVersion: string;
}
export interface LedgerReceipt { status: 'success' | 'preview' | 'idle' | 'disabled' | 'error'; days: { day: string; n_judgments: number; n_settlements: number; digest: string }[]; error: { code: string; day?: string } | null }
export function runLedger(deps: LedgerJobDeps, o: { preview: boolean; enabled: boolean }): Promise<LedgerReceipt>;
```

**失败测试（先写，内存依赖）:**
- `enabled: false` → `disabled`，不调用任何读写。
- 库内没有判断 → `idle`。
- 已有上一条摘要为前天 → 只处理昨天一天；`prev_digest` 接上一条；`seq` 加一。
- 没有任何摘要、最早判断在 5 天前 → 处理 5 天（到昨天为止，含无叶子的日子）。
- 落后 90 天 → 只处理 60 天，`status: 'success'`，下次接着处理剩余。
- `preview: true` → 计算并返回各天计数与 `digest`，不调用 `append`。
- `append` 抛 `unanchored_rows` → `status: 'error'`、`error.code === 'unanchored_rows'`、`error.day` 为那一天；之前已成功的天保留在 `days` 里；不再继续后面的天。
- 运行两次：第二次 `idle`。
- 路由：没有或错误的 `CRON_SECRET` → 401；`preview` 参数非法 → 400；开关关闭 → 200 且 `status: 'disabled'`；收据里只有日期、计数、摘要和错误码，没有行内容。

**实现要点:** 路由的鉴权、`preview` 参数、`VERCEL_GIT_COMMIT_SHA` 处理照抄 `src/app/api/cron/judgments-settle/route.ts` 的做法。`ledger-db.ts` 用服务端密钥客户端：`rowsForDay` 调 `judgment_ledger_rows`，`append` 调 `append_ledger_digest`。“昨天”按 UTC 计算。命令行脚本支持 `--preview`，与路由共用 `runLedger`。

**验收:** `npx vitest run src/lib/judgments/track-record/ledger-job.test.ts src/app/api/cron/judgments-ledger/route.test.ts`；数据库集成用例由指挥会话运行（真实库上连续两天入账、第二次运行为 `idle`）。

- [ ] 写失败测试并确认失败
- [ ] 实现并通过
- [ ] 指挥会话跑数据库集成用例
- [ ] typecheck、lint
- [ ] 提交 `feat(track-record): daily ledger job, cron route and CLI`

### Task 6: 公开读取与三个接口

规格 §7.6、§8、§9。

**Files:**
- Create: `src/lib/judgments/track-record/reads.ts`、`payload.ts`、`src/app/api/track-record/route.ts`、`src/app/api/track-record/digests/route.ts`、`src/app/api/track-record/digests/[day]/route.ts`
- Test: `src/lib/judgments/track-record/payload.test.ts`、`src/app/api/track-record/route.test.ts`、`src/app/api/track-record/digests/route.test.ts`

**接口:**
```ts
// reads.ts —— 一律用匿名密钥客户端，公开范围由行级安全决定（写法参照 src/lib/judgments/public-reads.ts）
export interface TrackRecordReads {
  judgments(): Promise<TrJudgment[]>;                    // 分页取完；不取 inputs 列
  settlements(): Promise<TrSettlement[]>;                // 分页取完；realized_class 取结算 realized 中的实际象限
  digests(after: string | null, limit: number): Promise<DayDigest[]>;
  digestWithLeaves(day: string): Promise<{ digest: DayDigest; leaves: Leaf[] } | null>;
  hiddenMethods(): Promise<{ methodology_id: string; version: string; n_judgments: number; hidden_since: string | null }[]>;
  calibration(): Promise<{ state: string; n_independent: number; threshold_n: number; computed_at: string } | null>;   // 最新一条 scope_type='all' 的报告
}
export function trackRecordReads(): TrackRecordReads;

// payload.ts
export const SCOPE_NOTE_KEY = 'macro_regime_revision_stability';
export function buildPayload(input: { units: TrUnitsResult; groups: TrGroup[]; calibration: …; hidden: …; ledger: { first_day: string | null; latest: DayDigest | null }; now: string; filter: { subject: string | null; year: string | null } }): TrackRecordPayload;
```
`TrackRecordPayload` 的字段按规格 §9：`generated_at`、`threshold_n_decided`、`scope_note`、`summary`、`units`（参考期倒序，同参考期按地区升序）、`calibration`、`hidden_methods`、`ledger`（含 `branch_url` 常量 `https://github.com/osborn-studio/osbornalpha/blob/ledger-digests/digests.jsonl`）、`retrospective_excluded`、`ungrouped_count`。每个单元带 `detail_href: /api/judgments/<计分登记编号>`。

**失败测试（先写）:**
- `buildPayload`：包含不成立、作废、撤回的单元（不被过滤）；`units` 排序正确；`subject`、`year` 过滤同时作用于 `units` 与 `summary` 的选择；`ratio` 为空时仍返回 `counts`。
- `GET /api/track-record`：开关关闭 → 404；开启 → 200，`Cache-Control` 为 `public, s-maxage=300`；读取抛错 → 503 和 `{"error":{"code":"track_record_unavailable"}}`，不含旧数据；`subject`、`year` 参数非法 → 400。
- `GET /api/track-record/digests`：开关关闭 → 404；`after` 非日期、`limit` 越界（1–400）→ 400；返回按日期升序。
- `GET /api/track-record/digests/<day>`：不存在的日期 → 404；存在 → 摘要与叶子清单（叶子按 `(kind,row_id)` 升序）。
- 三个接口都不需要登录（中间件对 `/api/` 放行，测试直接调用处理函数）。

**实现要点:** 路由的参数读取与错误返回沿用 `src/lib/judgments/route-utils.ts` 的工具。`realized_class` 的取法先读 `src/lib/judgments/resolvers/macro.ts` 确认结算 `realized` 的实际字段名，测试夹具用同一形状。读取函数分页直到空页。

**验收:** `npx vitest run src/lib/judgments/track-record src/app/api/track-record`

- [ ] 写失败测试并确认失败
- [ ] 实现并通过
- [ ] typecheck、lint
- [ ] 提交 `feat(track-record): public reads and API routes behind TRACK_RECORD_ENABLED`

### Task 7: 核对脚本与 GitHub 存证

规格 §7.7、§7.8。

**Files:**
- Create: `src/lib/judgments/track-record/verify.ts`、`scripts/judgments/verify-ledger.ts`、`scripts/judgments/anchor-digests.mjs`、`.github/workflows/ledger-anchor.yml`
- Test: `src/lib/judgments/track-record/verify.test.ts`、`scripts/ci/anchor-digests.test.ts`

**接口:**
```ts
// verify.ts —— 纯逻辑，取数函数注入
export interface VerifySource {
  digests(): Promise<DayDigest[]>;
  leaves(day: string): Promise<Leaf[]>;
  publicRows(day: string): Promise<LedgerRow[]>;        // 公开方法的行
  anchored?(): Promise<DayDigest[]>;                    // ledger-digests 分支上的文件内容，可选
}
export type VerifyProblem = { day: string; code: 'gap' | 'seq' | 'prev_mismatch' | 'digest_mismatch' | 'leaves_sha256_mismatch' | 'count_mismatch' | 'row_hash_mismatch' | 'row_missing_leaf' | 'anchor_mismatch' | 'anchor_missing'; row_id?: string };
export interface VerifyReport { ok: boolean; days: number; leaves: number; public_rows_checked: number; hidden_rows: number; problems: VerifyProblem[] }
export function verifyLedger(src: VerifySource, o: { from?: string; to?: string }): Promise<VerifyReport>;
```
```
# verify-ledger.ts
npx tsx scripts/judgments/verify-ledger.ts [--base https://www.osbornalpha.com] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--anchor <digests.jsonl 的路径或地址>]
# 只读，不需要任何密钥；退出码 0 通过，1 有不一致，2 无法读取
# 公开行经 Supabase 匿名接口调用 judgment_ledger_rows 取得（地址与匿名密钥从 --supabase-url / --anon-key 或环境变量 NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY 读取；缺省时跳过逐行核对并在报告中写明）

# anchor-digests.mjs（Node 内置模块即可，不依赖仓库代码）
node scripts/judgments/anchor-digests.mjs --base <站点地址> --file <digests.jsonl>
# 读取文件最后一行的 day，向 /api/track-record/digests?after=<day> 取新增摘要并追加；一行一个 JSON，键顺序固定
# 取到的某天与文件里已有的那一行不一致 → 退出码 1，不改文件
# 接口返回 404（开关关闭）或网络失败 → 退出码 0，输出 skipped，不改文件
# 追加前校验新增部分与文件末尾链条相接，不相接 → 退出码 1
```

**失败测试（先写）:**
- `verifyLedger`：一组固定数据通过；分别篡改一条判断内容（`row_hash_mismatch`）、删一条结算（`leaves_sha256_mismatch` 或 `count_mismatch`）、改一条摘要（`digest_mismatch`）、公开行在叶子清单里找不到（`row_missing_leaf`）、分支文件与接口不一致（`anchor_mismatch`）、分支文件缺最近之前的某天（`anchor_missing`）——各自被发现。
- 未公开的行只计入 `hidden_rows`，不报问题。
- `anchor-digests.mjs`（用本地临时 HTTP 服务和临时文件测）：空文件 → 追加全部；已有 3 行、接口新增 2 行 → 追加 2 行；接口重返已有某天但内容不同 → 退出码 1 且文件字节不变；接口 404 → 退出码 0 且文件不变；新增部分链条不相接 → 退出码 1。

**工作流要点（`.github/workflows/ledger-anchor.yml`）:**
- 触发：`schedule: '0 2 * * *'` 与 `workflow_dispatch`。`permissions: contents: write`。只在 `osborn-studio/osbornalpha` 仓库运行。
- 步骤：检出默认分支取得脚本；检出 `ledger-digests` 分支到子目录（不存在则创建孤立分支，含 `README.md` 与空的 `digests.jsonl`）；运行 `anchor-digests.mjs --base https://www.osbornalpha.com`；文件有变化则用 `github-actions[bot]` 身份提交并推送；脚本退出码 1 时工作流失败。
- 不使用任何密钥；不安装依赖；Node 版本用仓库现有工作流的版本。
- `ledger-digests` 分支上的 `README.md` 由脚本内置文本生成：说明文件格式、算法版本、如何用 `verify-ledger.ts` 核对。

**验收:** `npx vitest run src/lib/judgments/track-record/verify.test.ts scripts/ci/anchor-digests.test.ts`；工作流文件用 `npx --yes yaml-lint` 之类的新依赖**不要**引入，改为在测试里用仓库已有的 YAML 解析方式（若无则只做字符串断言：包含两个触发器、`contents: write`、仓库判断）。

- [ ] 写失败测试并确认失败
- [ ] 实现并通过
- [ ] typecheck、lint
- [ ] 提交 `feat(track-record): ledger verifier and GitHub anchoring workflow`

**PR-A 收尾（指挥会话）:** 全量 `npm run test`、`npm run test:db`、`npm run test:migrations`、`npm run build`（逐个运行）；推送分支；开 PR，说明开关默认关闭、不含生产操作；绑定 PR 并读 CI。

---

## PR-B：页面与入口

### Task 8: 文案与用词约束

规格 §10、§11。

**Files:**
- Create: `messages/zh/trackRecord.json`、`messages/en/trackRecord.json`
- Modify: next-intl 的命名空间登记处（先查 `messages/zh/judgments.json` 是如何被加载的，照做）
- Test: `src/components/track-record/wording.test.ts`、`src/components/track-record/marketing-no-figures.test.ts`

**文案来源:** 中英文案以 `docs/superpowers/plans/assets/2026-12-13-track-record-canvas/gen.py` 中 `T["zh"]`、`T["en"]` 为准，逐条搬入；状态用词：成立 / 不成立 / 作废 / 已撤回 / 待到期 / 逾期未判定 / 未作判断（Held / Did not hold / Void / Withdrawn / Not yet due / Overdue / No judgment）。四句固定声明原文见规格 §11。

**失败测试（先写）:**
- `wording.test.ts`：
  - 扫描 `messages/{zh,en}/trackRecord.json` 的全部值，不得出现——中文：胜率、战绩、命中率、收益、回报、跑赢、推荐、买入、卖出、增持、减持、目标价；英文（整词、不分大小写）：win rate、hit rate、return、returns、outperform、recommend、buy、sell、target price。
  - 扫描 `src/components/track-record/**`、`src/app/track-record/**` 的源码，不得出现上述中文词，以及英文的 win rate、hit rate、outperform、recommend、target price（源码里的 `return` 关键字不在检查范围）。
  - 文案须照规格的否定句措辞（“不预测未来象限，不对应任何资产表现”），画布状态板上“地址返回站点的普通 404”这类说明性文字不进文案文件。
- 同一测试：中英两个文件的键集合完全一致；四句固定声明的键存在且非空。
- `marketing-no-figures.test.ts`：`messages/{zh,en}/landing.json`（及命题 2 新增的定价、关于页文案文件，若已存在）的值不含“成立比例”“判断记录”后跟数字、`held share`、`judgment record` 后跟数字的表述；并且这些文件里不出现 `trackRecord` 命名空间的引用。

**验收:** `npx vitest run src/components/track-record`

- [ ] 写失败测试并确认失败
- [ ] 写文案并通过
- [ ] 提交 `feat(track-record): copy in zh and en with wording guards`

### Task 9: 页面

规格 §10；画布 `Tr-Record-Early`、`Tr-Record`、`Tr-Record-en`、`Tr-States`、`M-Tr-Record`。

**Files:**
- Create: `src/app/track-record/page.tsx`、`src/components/track-record/StatusMark.tsx`、`SummaryPanel.tsx`、`DueCalendar.tsx`、`UnitTable.tsx`、`UnitDetail.tsx`、`LedgerPanel.tsx`、`view-model.ts`
- Modify: `src/middleware.ts`（`PUBLIC_PATHS` 加 `'/track-record'`）
- Test: `src/components/track-record/view-model.test.ts`、`src/components/track-record/ui-source.test.ts`、`e2e/track-record.spec.ts`

**接口:**
```ts
// view-model.ts —— 把 TrackRecordPayload 变成页面要用的行，纯函数
export interface DueRow { settle_after: string; settle_by: string; count: number; labels: string[] }
export function dueRows(units: TrackRecordPayload['units']): DueRow[];          // 只含 pending 单元，按到期日升序
export function showDueCalendar(summary: TrGroup): boolean;                      // n_decided === 0 且 pending > 0
export function ratioView(g: TrGroup): { kind: 'below_threshold'; n_decided: number; threshold: number } | { kind: 'ratio'; held_pct: string; low_pct: string; high_pct: string; baseline_pct: string | null; n_decided: number; held: number };
```

**页面行为:**
- 服务端组件，直接调用 `trackRecordReads()` 与 Task 1、2、6 的函数取数（不经 HTTP）；开关关闭 → `notFound()`；读取失败 → 显示“暂时无法读取”，不显示任何数字。
- 自上而下：标题与说明、固定声明（不可折叠）、汇总（次数、比例或“不足 20 条”、地区与年份筛选、统计校准一行及口径说明）、到期日历（按 `showDueCalendar`）、逐条记录表（行可展开：判定条件文字、当月修订、判定时间线、“查看依据”“查看方法”）、存证、停止公开的方法（有才显示）、回溯与无法归组计数（非零才显示）。
- 筛选用地址参数 `?subject=&year=`，服务端渲染，无客户端取数；展开行与“查看依据”抽屉是客户端组件，抽屉复用 `src/components/judgments/InputsDrawer.tsx`，数据走已有的 `/api/judgments/[id]`。
- 状态标记 `StatusMark`：七种状态用中性色，以填充、边框样式和图形区分，样式照 `gen.py` 里的 `STYLE` 与 `SVG`；不得使用站内表示涨跌的红绿变量。
- 不成立、作废、撤回的行与成立的行同等展示：不折叠、不默认筛掉、不降低对比度到低于正文。
- 页头用公开页的页头（标志、语言切换、登录），不是登录后的应用外壳；页脚一行免责声明。手机宽度下表格改为卡片列表（见 `M-Tr-Record`），无横向滚动。
- 可访问性：展开按钮带 `aria-expanded`；表格有表头；触控目标不小于 44px；正文对比度不低于 4.5:1。

**失败测试（先写）:**
- `view-model.test.ts`：`dueRows` 分组与排序；`showDueCalendar` 的三种情况；`ratioView` 在 19、20 条时的分支，百分比保留一位小数。
- `ui-source.test.ts`（写法参照 `src/components/judgments/ui-source.test.ts`）：`StatusMark` 源码不含涨跌颜色变量名；页面源码不含对 `inputs` 的直接读取；固定声明组件没有折叠控件。
- `e2e/track-record.spec.ts`：开关开启、未登录访问 `/track-record` 返回 200，能看到标题、四句声明、汇总区；开关关闭时为 404。数据用现有 e2e 夹具方式提供；若现有夹具无法提供判断数据，则本用例只断言页面骨架与空状态文案。

**验收:** `npx vitest run src/components/track-record`；`~/.local/bin/ssd-run npm run build`；`~/.local/bin/ssd-run npm run e2e -- track-record`。指挥会话用浏览器预览对照画布核对桌面与手机宽度，截图附在 PR。

- [ ] 写失败测试并确认失败
- [ ] 实现并通过
- [ ] 指挥会话对照画布核对并截图
- [ ] 提交 `feat(track-record): public judgment record page`

### Task 10: 入口链接

规格 §10 末段。

**Files:**
- Modify: `src/components/macro/MacroJudgmentSlot.tsx`、`src/app/(app)/intel/methods/page.tsx`、`messages/{zh,en}/macro.json`、`messages/{zh,en}/judgments.json`（只加一条链接文案）
- Test: `src/components/macro/MacroJudgmentSlot-display.test.ts`（补用例）、`src/components/track-record/entry-links.test.ts`

**行为:** 两处各加一个文字链接“查看全部判断记录”（`See the full judgment record`），指向 `/track-record`；仅当 `trackRecordEnabled()` 为真时渲染。不改导航、首页、定价页、页脚。

**失败测试（先写）:** 开关开启时两处源码渲染出指向 `/track-record` 的链接，关闭时不渲染；`src/components/nav/**`、`src/app/page.tsx` 中不出现 `/track-record`。

**验收:** `npx vitest run src/components/macro src/components/track-record`

- [ ] 写失败测试并确认失败
- [ ] 实现并通过
- [ ] 提交 `feat(track-record): entry links from the macro judgment card and methods page`

### Task 11: 运行手册与收尾

**Files:**
- Create: `docs/runbooks/judgment-ledger.md`
- Modify: `docs/runbooks/judgments.md`（加一行指向新手册）、规格文件的“状态”行

**手册内容（由 Codex 起草，指挥会话审阅）:**
1. 开关与环境变量：`TRACK_RECORD_ENABLED`、`CRON_SECRET`。
2. 上线步骤：规格 §15 的七步原文，每步写明“需 owner 本人同意”、执行命令、核对办法（生产迁移走管理接口并同时写迁移历史；预览运行 `…/api/cron/judgments-ledger?preview=1`；首次补账；手动触发工作流；运行核对脚本；法务确认；打开开关后的只读对照查询）。
3. 人工处置：`unanchored_rows`（先只读查出未入账的行与其归属日期，判断是漏账还是补插；不自动修复；处置方案交 owner）、工作流因不一致失败、任务长时间落后。
4. 存证的边界：起始日之前的记录只能证明自起始日起未改动。
5. 不要做的事：不要停用触发器；不要手工写两张存证表；不要改写 `ledger-digests` 分支历史。

**收尾（指挥会话）:** 全量 `npm run test`、`npm run test:db`、`npm run build`、`npm run e2e`（逐个运行）；推送；开 PR-B（基于 PR-A 或其合并后的 `main`），附页面截图与画布链接；更新共享笔记与记忆。

- [ ] 手册起草并审阅
- [ ] 全量检查通过
- [ ] 提交 `docs(track-record): ledger runbook`
- [ ] 开 PR-B

---

## 规格覆盖对照

| 规格小节 | 任务 |
|---|---|
| §5 记录单元与状态 | 1 |
| §6 汇总 | 2 |
| §7.2–7.3 叶子与摘要 | 3 |
| §7.4 表与写入函数 | 4 |
| §7.5 每日任务 | 5 |
| §7.6 公开接口、§8、§9 | 6 |
| §7.7 GitHub 存证、§7.8 核对脚本 | 7 |
| §10 页面 | 8、9、10 |
| §11 合规口径 | 8（用词与营销页测试）、9（声明不可折叠）、11（法务确认写入上线步骤） |
| §12 衔接 | 执行约定（命题 2 文件重叠）、9（证据抽屉复用） |
| §13 错误处理 | 1（无法归组）、2（基准不可算）、5（未入账行、中断续跑）、6（503）、7（不一致即失败） |
| §14 测试与验收 | 各任务的失败测试；验收 1 = 任务 4，验收 2 = 任务 1、2，验收 3 = 任务 6、9 |
| §15 上线步骤 | 11（手册）；执行均需 owner 同意，不在本计划内执行 |
