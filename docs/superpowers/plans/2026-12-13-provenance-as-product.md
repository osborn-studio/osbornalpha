# 命题 4：出处即产品（实施计划）

规格：`docs/superpowers/specs/2026-12-10-provenance-as-product-design.md`　　代码基线：`origin/main` @ `c6da5561`　　状态：待 owner 审阅

画布：https://claude.ai/artifact/SUEMb6xw32UReg6vEEtzYg 第 11 节（规格里写“第 10 节”，该编号已被判断记录占用）。画板源文件与生成脚本在 `docs/superpowers/plans/assets/2026-12-13-provenance-canvas/`。实现以画布为准。

**目标：** 研究链页面上的每个数字都带出处状态标记并能一步打开；助理回答里的每个数字由程序判定为有出处、推算、实时、无出处或与出处不符；有一条可重复运行的命令给出覆盖率读数。

**做法：** 复用已有的 `evidence-ref/1` 读取层，不新建跨域证据表。助理侧用“证据包 + 本次运行内的编号 + 文内标记 + 确定性校验”四件事实现引用约定 `copilot-citation/1`。页面侧用一个数字组件 `Num` 把状态写进 DOM，覆盖率检查按 DOM 属性计数。

**技术栈：** Next.js（App Router）、TypeScript、Supabase Postgres、vitest、Playwright。

分工：设计与审查由 Fable 做；代码由 Codex 写并自己跑验证；提交、需要数据库的验证、PR 由 Fable 做。Codex 的沙箱不能提交，也连不上数据库。重任务一次只跑一个，用 `~/.local/bin/ssd-run`。

Codex 调用：

```bash
codex exec -s workspace-write -c 'model="gpt-6.3-astra"' -c 'model_reasoning_effort="medium"' --skip-git-repo-check -o <out> - < <prompt>
```

模型被拒时退回 `gpt-6.2-sol`。每个任务一份提示词，内容是本计划对应小节加上规格的相关章节号。

## 通用约束（每一期都适用）

1. 下列文件在已登记方法的公式哈希闭包里，不改：`src/lib/data/sources/eastmoney.ts`、`src/lib/supabase/database.types.ts`、`src/lib/industry/types.ts`、`src/lib/facts/types.ts`、`src/lib/judgments/origins.ts`。必须改时停下来报告。新表的类型手写，不重新生成 `database.types.ts`。
2. `src/lib/evidence/ref.ts` 的六种证据种类不增不减（增加种类等于新的契约版本，不在本期）。
3. 已合并的迁移文件不改，只加新迁移。迁移文件名的时间戳取开工当天 `origin/main` 上最大时间戳之后的下一个整点。
4. 每个任务先写会失败的测试，再写实现；一个任务一次提交。
5. 提交信息、注释、PR 描述只写工程事实；不出现任何其他私有产品的表名、列名、结构。
6. 公开页文案不动。`messages/*/market.json` 以外的公开页文案文件本计划不碰；首页那句完整承诺等规格 §9 的门槛达到并经 owner 确认后另开一个小 PR。
7. 生产库只做只读查询。迁移在本机数据库演练通过后，由 owner 决定何时在生产执行；部署和合并进 `main` 同样须 owner 明确同意。
8. 每一期收尾都跑：`npm run typecheck`、`npm run lint`、`npx vitest run`、`npm run build`。涉及迁移或数据库读取的期另跑 `npm run test:db` 与 `npm run test:migrations`（本机数据库环境见记忆 `alpha-local-db-harness-env.md`：`LC_ALL=C`、不用 `.env.local`、先 `npm ci`）。

## 对其他命题的依赖

| 对方 | 依赖内容 | 本计划怎么处理 |
|---|---|---|
| 命题 6（数据权利，PR #375，分支 `claude/p6-audience-gate` 待建）| 实时数据和 A 股事实“能不能对这个受众显示”由它的“来源 → 受众”判定决定。它的 1a 第 13 项会改 `src/lib/agent/tools.ts`（工具声明来源、带会话调用），1b 第 2 项会在助理页加固定说明行 | 本计划只规定显示出来时怎么标。第 3 期（工具与证据包）在命题 6 的 1a 合并后开工；开工前先读它的分支，在它的工具结构上加证据包，不重复做来源过滤。第 5 期的实时标记在它的 1b 合并后开工，“受限”态直接用它的组件 |
| 安全与运维加固（处置表第 6 条）| 留痕数据的保留期限和用户删除由它统一做，覆盖 `ai_runs` 和本计划新增的两张表。期限：用户运行 90 天；评测运行不含用户内容，可以更久 | 第 2 期的表结构留好口子：每行带 `user_id` 和 `created_at` 并各有索引；对 `ai_runs` 外键 `on delete cascade`，所以按期或按用户删除 `ai_runs` 的行即可带走两张新表的行；`ai_runs.origin` 区分用户运行与评测运行。本计划不实现定时删除和用户自助删除 |
| 命题 6 对“打开原始出处”的约束 | 存档副本能否给出按来源区分 | 第 1 期抽屉里的“存档的原始响应”链接只在载荷已带可用链接时显示，本计划不新增任何给出存档副本的途径；没有时只显示发布机构的原始地址 |
| 命题 7（首版范围：美股单家公司基本面）| 站内助理在它那里是“实验”档，引用约定落地并通过固定题集后升档 | 第 3 期的工具、第 4 期的校验用例、第 7 期的固定题集优先覆盖“美股单家公司基本面”这条链（披露事实、DCF 输入、所在 SIC 行业、相关宏观序列）；A 股和实时类排在其后 |
| 命题 6 对 Tushare 展示许可的结论 | `FACTS_CN_FILE_GRADE` 何时打开 | 开关默认关闭，代码合并后保持关闭；打开由 owner 决定，不在本计划内 |
| 命题 3（评测与数据质量，PR #381）| 它读本计划的两张留痕表和 `provenance:check` 的 JSON；要求运行表能区分评测运行与用户运行，并记录实际使用的供应商和模型（第 2 期已并入）| 表结构和 JSON 字段即接口，定稿后改动要通知它（共享笔记 `p4-provenance-handover.md`）|
| 本体路线 | 14 张出处表的合并、补可得时间 | 不做。`src/lib/evidence/grade.ts` 的字段名与本体包 `dist/core` 里 Evidence、Measurement 的字段对应关系写在文件头注释里 |

## 分期总览

| 期 | 分支 | 内容 | 依赖 |
|---|---|---|---|
| 1 | `claude/p4-1-read-layer` | 出处级别判定、解析接口、数字组件、抽屉级别标记 | 无 |
| 2 | `claude/p4-2-run-trace` | 助理留痕两张表与写入 | 无 |
| 3 | `claude/p4-3-evidence-packs` | 证据包、两个新工具、实时行 | 第 2 期；命题 6 的 1a |
| 4 | `claude/p4-4-citation-contract` | 标记、校验、新事件、助理界面 | 第 1、3 期 |
| 5 | `claude/p4-5-page-gaps` | 研究链页面补齐、实时标记 | 第 1 期；命题 6 的 1b |
| 6 | `claude/p4-6-cn-file-grade` | A 股文件级开关（默认关）| 第 1 期 |
| 7 | `claude/p4-7-provenance-check` | 覆盖率检查命令与 CI 门槛 | 第 4、5 期 |

每一期一个分支、一个 PR，从当时的 `origin/main` 切出。第 1、2 期可以先后紧接着做，互不依赖。

---

## 第 1 期：读取层与数字组件

规格 §3、§4。画板 `Prov-Legend`、`Prov-Drawer-Grades`、`M-Prov-Drawer`。

| # | 任务 | 主要文件 | 验证 |
|---|---|---|---|
| 1 | 合并重复的 `SourceDrawerPayload`：以 `src/lib/evidence/drawer.ts` 为唯一定义，`src/components/research-ui/source-drawer/types.ts` 改为从它再导出 | 上述两个文件 | `npm run typecheck`；新测试断言两处导出是同一个类型（编译期赋值互通）|
| 2 | 级别判定 `gradeOf(payload): 'value' \| 'file' \| 'incomplete'` | 新建 `src/lib/evidence/grade.ts`、`grade.test.ts` | 见下方用例 |
| 3 | 解析接口 `GET /api/evidence/resolve?ref=<base64url 的 EvidenceRef JSON>`：须登录，受众固定 `public`，返回 `{state, reason, grade, drawer, display}`；非法引用 400，未登录 401 | 新建 `src/app/api/evidence/resolve/route.ts`、`route.test.ts` | 路由测试：六种 `state` 各一例（用 `memoryResolver`）、非法引用、未登录 |
| 4 | 数字组件 `Num` 与范围组件 `ProvScope` | 新建 `src/components/research-ui/provenance/Num.tsx`、`ProvScope.tsx`、`index.ts` 与测试 | 见下方用例 |
| 5 | 来源抽屉加级别标记和文件级固定说明；“入库时间”改称“取数时间”，“变换”改称“怎么算的” | `src/components/research-ui/source-drawer/SourceDrawer.tsx`、`model.ts`、`messages/zh/*.json`、`messages/en/*.json` 中抽屉用到的键 | 组件测试：值级不出现说明条；文件级出现固定一句，“文件内定位”显示“未核对到原始公告” |

任务 2 的规则与用例。七项对应的载荷字段：发布机构 `source.publisher`；文件或接口地址 `source.url`；文件内定位 `source.locator`；可得时间 `times.available_at`；取数时间 `times.ingested_at`；存档哈希 `source.evidence_sha256`；怎么算的 `transform` 里 `code_version`、`mapping_version`、`method_version` 至少一项非空。

- 七项都非空 → `value`。
- 只缺 `source.locator`，其余六项非空 → `file`。
- 其他任何缺失 → `incomplete`。
- 空字符串、只含空白的字符串按缺失算。
- 用例：七项齐全；只缺定位；缺哈希；缺可得时间；定位是空白字符串；`transform` 三项全空。

任务 4 的接口：

```ts
type Prov =
  | { kind: 'value' | 'file'; ref: EvidenceRef }          // 可打开来源抽屉
  | { kind: 'derived'; expr: string; inputs: DerivedInput[] } // 可打开推算面板
  | { kind: 'live'; source: string; fetchedAt: string }   // 不可打开
  | { kind: 'none' };                                     // 不可打开
interface DerivedInput { handle: string; label: string; valueText: string; unit: string; ref?: EvidenceRef }
function Num(props: { prov: Prov; children: React.ReactNode; onOpen?: (prov: Prov) => void }): JSX.Element
function ProvScope(props: { scope: 'ui' | 'user' | 'live'; source?: string; fetchedAt?: string; children: React.ReactNode }): JSX.Element
```

- `prov` 是必填属性，没有默认值。
- `Num` 渲染出的元素带 `data-prov="value|file|derived|live|none"`；`ProvScope` 渲染的容器带 `data-prov-scope="ui|user|live"`。
- `value`、`file`、`derived` 渲染为 `<button type="button">`，带中英文 `aria-label`；`live`、`none` 渲染为 `<span>`。
- 线型与小标按画板 `Prov-Legend`：值级点线铜色；文件级实线灰色加“文件”小标；推算前缀“=”；实时加“实时”小标；无出处灰字加虚线“无出处”小标。区分不只靠颜色。
- 用例：五种 `kind` 的 `data-prov` 值；可打开的三种点击后调用 `onOpen`；`live`、`none` 没有按钮角色；`ProvScope` 三种取值的属性。

收尾：通用约束第 8 条的四条命令。提交后开 PR，标题 `feat(provenance): evidence grade, resolve endpoint and the Num component`。

---

## 第 2 期：助理留痕

规格 §5.6。无界面。

| # | 任务 | 主要文件 | 验证 |
|---|---|---|---|
| 1 | 迁移：新表 `ai_run_steps`、`ai_run_citations`；`ai_runs` 加两列 | `supabase/migrations/<时间戳>_ai_run_trace.sql` | `npm run test:migrations`（Fable 跑）|
| 2 | 手写表类型与写入函数 | 新建 `src/lib/copilot/trace.ts`、`trace.test.ts` | 见下方 |
| 3 | 循环里逐步上报留痕 | `src/app/api/copilot/loop.ts`、`loop.test.ts`、`route.ts` | 见下方 |
| 4 | 数据库集成测试：行级策略 | `scripts/ci/research-db.ts` 所加载的集成测试目录下新增一个文件（按现有文件的写法）| `npm run test:db`（Fable 跑）|

任务 1 的表结构：

`ai_run_steps`

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | bigint identity 主键 | |
| `run_id` | uuid，外键 `ai_runs(id) on delete cascade` | |
| `user_id` | uuid，非空 | 与 `ai_runs.user_id` 相同，冗余存一份，供按用户删除 |
| `seq` | int，非空 | 本次运行内从 0 递增；`(run_id, seq)` 唯一 |
| `kind` | text，取值 `system_prompt`、`model_turn`、`tool_call`、`tool_result` | check 约束 |
| `name` | text，可空 | 工具名或模型名 |
| `payload` | jsonb，非空 | 序列化后不超过 64 KB，超出时截断并在对象里加 `"truncated": true` |
| `payload_sha256` | text，非空 | 截断前全文的 SHA-256 |
| `created_at` | timestamptz，默认 `now()` | 供按期删除 |

`ai_run_citations`

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | bigint identity 主键 | |
| `run_id`、`user_id`、`created_at` | 同上 | |
| `ordinal` | int，非空 | 数字在回答里的序号；`(run_id, ordinal)` 唯一 |
| `char_start`、`char_end` | int | 数字在最终回答文本里的位置 |
| `number_text` | text | 回答里写的原文 |
| `class` | text，取值 `sourced`、`derived`、`live`、`unsourced`、`mismatch` | check 约束 |
| `check_result` | text，取值 `ok`、`mismatch`、`unknown_handle`、`unresolved`、`bad_expr`、`unmarked` | check 约束 |
| `handle` | text，可空 | 如 `F1` |
| `ref` | jsonb，可空 | `evidence-ref/1` |
| `ref_hash` | text，可空 | `refHash(ref)` |
| `grade` | text，可空，取值 `value`、`file` | |
| `source_value_text`、`source_unit` | text，可空 | 出处里的值与单位 |
| `expr` | text，可空 | 推算的算式 |
| `inputs` | jsonb，可空 | 推算用到的编号列表 |
| `live_source`、`live_fetched_at` | text / timestamptz，可空 | |

`ai_runs` 新增六列：

| 列 | 类型 | 说明 |
|---|---|---|
| `citation_contract` | text，可空 | 第 4 期起写入 `copilot-citation/1`；旧行为空 |
| `provenance_summary` | jsonb，可空 | `{total, sourced, derived, live, unsourced, mismatch}` |
| `origin` | text，非空，默认 `'user'`，取值 `user`、`eval` | 评测运行不计入用户用量，也不计入线上覆盖率读数 |
| `eval_set` | text，可空 | 评测集标识；`origin = 'eval'` 时必填（check 约束），`user` 时必须为空 |
| `provider`、`model` | text，可空 | 本次运行最后实际使用的供应商与模型（发生回退时是回退后的）|
| `key_source` | text，可空，取值 `platform`、`byo` | 用的是平台密钥还是用户自带密钥 |

`createAiRun` 增加可选入参 `origin`、`evalSet`（默认用户运行）；`completeAiRun`、`failAiRun` 增加可选入参 `provider`、`model`、`keySource`，由 `route.ts` 在收尾处传入它已经掌握的实际供应商信息（与写用量记录处同源）。本期不新增任何产生评测运行的入口，只留列和入参。索引加一条 `(origin, created_at)`，供按来源分期限删除和读数过滤。

索引：两张表各建 `(run_id)`、`(user_id)`、`(created_at)`。行级策略：启用 RLS；登录用户只能 `select` 自己 `user_id` 的行；没有面向登录角色的 `insert`、`update`、`delete` 策略，写入只走服务端的管理连接。匿名角色无任何权限。

任务 2 的接口：

```ts
interface TraceDb { from(table: string): any }
type StepKind = 'system_prompt' | 'model_turn' | 'tool_call' | 'tool_result';
function createTraceWriter(db: TraceDb, ids: { runId: string; userId: string }): {
  step(kind: StepKind, name: string | null, payload: unknown): void;   // 只入队，不抛错
  flush(): Promise<{ written: number; failed: number }>;               // 不抛错
};
function writeCitations(db: TraceDb, ids: { runId: string; userId: string }, rows: CitationRow[]): Promise<{ written: number; failed: boolean }>;
function writeProvenanceSummary(db: TraceDb, runId: string, summary: ProvenanceSummary): Promise<void>;
```

- 写入前沿用 `src/lib/copilot/runs.ts` 里对密钥形态的脱敏（把那两个正则导出复用，不复制）。
- 任何留痕写入失败都只 `console.warn` 一条带 `run_id` 的记录，不影响回答，不向用户报错。
- `runs.test.ts` 补用例：默认 `origin='user'`；传入 `origin='eval'` 与 `evalSet` 时写入两列；完成时写入供应商、模型、密钥来源。`trace.test.ts` 用例：`seq` 连续；超 64 KB 截断且哈希是截断前全文的；带 `sk-` 形态的字符串被脱敏；数据库报错时 `flush` 返回 `failed > 0` 而不抛出。

任务 3：`LoopOpts` 增加可选 `onStep?: (kind: StepKind, name: string | null, payload: unknown) => void`。循环在四个位置调用：开始时的系统提示词（由 `route.ts` 在调用循环前上报）、每次模型返回、每次工具调用的参数、每次工具结果（完整结果，不是截断后的）。`route.ts` 在运行结束处 `await writer.flush()`，放在现有 `completeAiRun` / `failAiRun` 的同一个 `try` 里。用例：一次“模型 → 两个工具 → 模型”的假运行产生 1 + 1 + 2 + 2 + 1 = 7 步且顺序正确；`onStep` 抛错不打断循环。

任务 4 用例：用户甲能读到自己的步骤和引用行，读不到用户乙的；登录角色直接插入被拒；删除一条 `ai_runs` 后两张表对应行被级联删除；`origin='eval'` 而 `eval_set` 为空的插入被 check 约束拒绝。

收尾：通用约束第 8 条全部命令。PR 标题 `feat(copilot): record run steps and per-number citations`。PR 描述写明：含一个迁移，生产执行须 owner 同意；保留期限与用户删除由安全与运维加固统一处理。

---

## 第 3 期：证据包与工具

规格 §5.1、§5.2。无界面。开工前先同步 `origin/main` 并读命题 6 的 1a 对 `src/lib/agent/tools.ts` 的改动。

命题 6 的 1a（PR #387，分支 `claude/p6-audience-gate`，2026-12-13 读过，尚未合并）给本期定下的接口，合并后以 `main` 上的实际代码为准：

- 判定入口 `src/lib/sources/audience.ts`：`viewerLevel()`、`mayServe(sourceId, domain, viewerLevel)`；路由助手在 `src/lib/sources/route.ts`。本期不再写任何来源过滤。
- `AgentTool` 多了必填字段 `sources: readonly {source: SourceId; domain?: DataDomain}[]`。本期新增的 `macro_series`、`industry_metrics` 必须声明各自读到的来源（宏观按序列的来源，行业 SIC 聚合为 `sec`），这样 `toolsForViewer`（`src/lib/agent/selection.ts`）会按访问者自动去掉无权的工具。
- `ToolCtx` 现为 `{origin, cookie}`，`callApi(ctx, path)` 带用户会话调内部接口。本期在 `ToolCtx` 上再加 `handles`（编号登记表），不改 `cookie` 的传法。
- 路由里工具清单已是按访问者过滤后的 `definitions` 与 `allowed`。第 2 期留痕的系统提示词步骤里记录的工具名，合并后改为取 `definitions`（实际提供给模型的清单）。
- 新工具直接读库而不经 HTTP 时，绕过了接口层的判定，所以必须在工具内部对每条序列或每个行业数据集调用 `mayServe`，无权的行不进证据包并在 `note` 里写明；事实类仍经 `/api/companies/<ticker>/packet`，由接口判定兜底。

与 #387 的文件重叠：`src/app/api/copilot/route.ts`（系统提示词、工具清单、`runTool`）和 `scripts/ci/research-checks.ts`（各加一行集成测试登记）。第 2 期的 #388 与 #387 谁后合并谁先同步 `main` 并解决这两处。

| # | 任务 | 主要文件 | 验证 |
|---|---|---|---|
| 1 | 证据包数据结构与编号分配 | 新建 `src/lib/copilot/evidence-pack.ts`、测试 | 见下方 |
| 2 | `financials`、`dcf` 两个工具的结果改成证据包 | `src/lib/agent/tools.ts`、新建 `src/lib/agent/packs/facts.ts`、测试 | 见下方 |
| 3 | 新工具 `macro_series` | 新建 `src/lib/agent/packs/macro.ts`；`tools.ts` 注册 | 见下方 |
| 4 | 新工具 `industry_metrics` | 新建 `src/lib/agent/packs/industry.ts`；`tools.ts` 注册 | 见下方 |
| 5 | 实时类工具（`quote`、`kline`、`search`、`flows`、`holders`、`calendar`）的结果包成实时行 | 新建 `src/lib/agent/packs/live.ts`；`tools.ts` | 见下方 |
| 6 | 循环用证据包替换 6000 字符硬截断 | `src/app/api/copilot/loop.ts`、`route.ts` | 见下方 |

任务 1 的接口：

```ts
type HandlePrefix = 'F' | 'M' | 'I' | 'L';
interface PackRow {
  handle: string;                 // F1、M2、I3、L4，本次运行内唯一
  label: string;                  // 例：营收 · FY2026 Q3
  value_text: string;             // 出处里的值，字符串，不做浮点转换
  unit: string;
  period: string | null;
  grade: 'value' | 'file' | null; // 实时行为 null
  ref: EvidenceRef | null;        // 实时行为 null
  live?: { source: string; fetched_at: string };
}
interface EvidencePack { tool: string; rows: PackRow[]; omitted: number; note?: string }
function createHandleRegistry(): {
  assign(prefix: HandlePrefix, row: Omit<PackRow, 'handle'>): PackRow; // 同一 ref_hash 再次出现时返回原编号
  get(handle: string): PackRow | undefined;
  all(): PackRow[];
};
function renderPackForModel(pack: EvidencePack, budgetChars: number): string;
```

- 给模型看的文本每行一条：`F1 | 营收 · FY2026 Q3 | 12840 | 百万美元 | 值级`。不含 `ref`，编号到引用的对应只在服务端。
- 超出预算时整行丢弃，从末尾丢，绝不截断半行；丢了多少写进最后一行 `（另有 N 行未列出）`。单个包预算 16000 字符。
- 用例：编号从 1 递增且分前缀计数；同一引用两次分配得到同一编号；预算不足时输出里没有半行，`omitted` 正确；渲染结果不含 `ref` 的任何字段。

任务 2：`financials` 现在调 `/api/companies/<ticker>/packet`。新实现从返回里取每个事实的 `fact_id`、值、单位、期间、是否被扣住，为每个未被扣住的事实构造 `{v:1, kind:'financial_fact', id: fact_id, as_of}` 并经 `productionResolver()` 解析一次以取得级别。被扣住的事实不进包，包的 `note` 写明“有 N 项披露事实暂不可引用”。`dcf` 的事实输入同样处理；它的计算结果不进包（模型若要写结果，用推算标记）。用例：美股夹具得到全是值级的行；A 股夹具在开关关闭时行数为 0 且 `note` 非空；解析状态不是 `ok` 的事实不进包。

任务 3：`macro_series`，入参 `{series_id: string, periods?: number}`（默认 8，上限 24）。读法与 `/api/macro` 页面读观测的服务端函数相同（先在 `src/lib/macro` 里找到页面用的读取函数直接调用，不经 HTTP）。每期一行，引用种类 `macro_observation`。序列不存在或受限时返回空包加 `note`。用例：返回行数等于请求期数；受限序列空包；每行的 `ref` 能被 `memoryResolver` 解析为 `ok`。

任务 4：`industry_metrics`，入参 `{scheme: 'sic', code: string, metric: string}`。本期只开 `sic`，申万方案仍是管理员预览，入参给 `sw2021` 时返回空包加 `note`。读当前生效运行的格子，引用种类 `industry_metric`，`id` 按 `src/lib/evidence/ref.ts` 的 `parseIndustryId` 约定拼。用例：同上三类。

任务 5：实时行的 `value_text`、`unit` 从现有返回里取主要字段（最新价、涨跌幅、市值、成交量；K 线只取最近一根的开高低收）。`live.source` 用返回里已有的来源字段，没有则写接口名；`live.fetched_at` 用服务端当前时刻。用例：每个工具一例；上游失败时返回空包加 `note`，不编造行。

任务 6：`runTool` 的返回类型约定为 `EvidencePack | unknown`。是证据包时写进对话的内容是 `renderPackForModel(pack, 16000)`；不是时（`record_decision`、`get_portfolio`、`save_artifact`、`review_earnings_quality`）保持现有行为，但把 `.slice(0, 6000)` 改成对 JSON 字符串按完整字段截断的函数 `truncateJson(value, 6000)`（放 `evidence-pack.ts`，用例：结果仍是合法 JSON）。编号登记表由 `route.ts` 每次运行创建一个，传给工具上下文 `ToolCtx`（新增字段 `handles`）。留痕里记录的是完整证据包（含 `ref`）。

收尾：通用约束第 8 条。PR 标题 `feat(copilot): evidence packs for tool results, macro and industry tools`。这一期合并后模型已经能看到编号，但回答还不带标注；助理页现有的“暂不带出处”说明保持不变。

---

## 第 4 期：引用约定、校验与助理界面

规格 §5.3–§5.5。画板 `Prov-Answer`、`Prov-Answer-States`、`Prov-Calc`、`M-Prov-Answer`。

开工前置条件：十块画板先在浏览器里逐块看一遍渲染并修好（画板发布时只检查过标签闭合），截图附在给 owner 的报告里。第 5 期同此条件。第 1、2、3 期不受它阻塞。

| # | 任务 | 主要文件 | 验证 |
|---|---|---|---|
| 1 | 标记解析 | 新建 `src/lib/copilot/citation/markers.ts`、测试 | 见下方 |
| 2 | 数字识别 | 新建 `src/lib/copilot/citation/numbers.ts`、测试 | 见下方 |
| 3 | 算式求值 | 新建 `src/lib/copilot/citation/calc.ts`、测试 | 见下方 |
| 4 | 校验器 | 新建 `src/lib/copilot/citation/validate.ts`、测试 | 见下方 |
| 5 | 提示词里的引用约定段 | 新建 `src/lib/copilot/citation/prompt.ts`；`route.ts` 拼接 | 快照测试 |
| 6 | 新事件 `answer`、`provenance`；写入引用行与汇总 | `src/app/api/copilot/loop.ts`、`route.ts`、`src/lib/copilot/trace.ts` | 路由测试 |
| 7 | 助理界面 | `src/app/(app)/copilot/CopilotClient.tsx`；新建同目录 `AnswerWithProvenance.tsx`、`ProvenanceSummary.tsx`、`CitedSources.tsx`、`CalcPanel.tsx`；删除 `SourceNotice.tsx` 及其测试；`messages/zh/market.json`、`messages/en/market.json` | 组件测试 + 浏览器 |

任务 1。三种标记，紧跟在数字后面：`{{ev:F1}}`、`{{calc:(F1-F2)/F2*100}}`、`{{ev:L1}}`（实时行也用 `ev`，类别由编号前缀决定）。

```ts
type Marker = { kind: 'ev'; handle: string; start: number; end: number } | { kind: 'calc'; expr: string; start: number; end: number };
function parseMarkers(text: string): { clean: string; markers: Array<Marker & { cleanPos: number }> };
```

`clean` 是去掉全部标记后的文本，`cleanPos` 是该标记在 `clean` 里所处的位置。用例：三种标记；标记紧邻标点；同一句多个标记；残缺标记（`{{ev:F1`）原样保留在文本里并且不产生标记；嵌套花括号不匹配。

任务 2。

```ts
interface NumberSpan { text: string; start: number; end: number; value: number; scale: number; decimals: number; percent: boolean }
function findNumbers(clean: string): NumberSpan[];
```

- 识别：阿拉伯数字（含千分位逗号、小数点、正负号含全角负号）、紧随的量级词（万、亿、千、百万、thousand、million、billion、K、M、B）和百分号。`scale` 是量级词折算出的倍数。
- 不算数字（规格 §5.4 的豁免）：年份与日期（`2026`、`2026-09`、`2026Q3`、`FY2025`、`2026 年 9 月`）；序号与列表编号（行首 `1.`、`一、`、`第 3`）；证券代码（紧邻 `.SH`、`.SZ`、`.HK` 或在方括号、括号里的 4–6 位代码）；标准名称里的数字（`SIC 7372`、`10-Q`、`10 年期`）；Markdown 标题井号后的编号。
- 中文数字词（“两位数”“约三成”）识别为数字跨度，`value` 为 `NaN`，后续只能是无出处。
- 用例：每条规则至少一正一反；“128.4 亿美元”得到 `value=128.4, scale=1e8, decimals=1`；“-0.4%” 与 “−0.4%”。

任务 3。`evalExpr(expr, lookup: (handle) => number | undefined): {ok: true; value: number} | {ok: false; reason: 'bad_expr' | 'unknown_handle' | 'div_zero'}`。只支持数字字面量、编号、`+ - * /`、括号、一元负号。自己写递归下降，不用 `eval`、不用 `Function`。用例：优先级；括号；除以零；未知编号；含字母函数名的输入被拒。

任务 4。

```ts
interface CitationRow { /* 与第 2 期 ai_run_citations 的列一一对应 */ }
function validateAnswer(input: { text: string; handles: { get(h: string): PackRow | undefined } }): {
  clean: string;                 // 去标记后的文本，交给界面
  citations: CitationRow[];      // 每个数字一行
  summary: { total: number; sourced: number; derived: number; live: number; unsourced: number; mismatch: number };
};
```

规则：

- 标记绑定到它前面最近的一个数字，且两者之间只能有空白或单位词；绑定不上的标记忽略。
- 没有标记的数字 → `unsourced`，`check_result = 'unmarked'`。
- `ev` 标记：编号不存在 → `mismatch`，`unknown_handle`。编号是实时行 → `live`，`ok`（不比较数值）。其余：把出处值按出处单位换成基础量，把回答的数字按它的量级词换成基础量，再把出处值舍入到回答的小数位后比较，相等 → `sourced`，`ok`；不等 → `mismatch`，`mismatch`。没有其他容差。
- `calc` 标记：求值失败 → `mismatch`，`bad_expr` 或 `unknown_handle`；算式里任一输入是实时行 → 结果类别为 `live`；否则按同样的舍入规则比较，相等 → `derived`，不等 → `mismatch`。
- 单位换算表只含：百分号与小数（`%` ↔ ×100）、中文量级（万、亿）、英文量级（thousand、million、billion）、出处单位里的“百万”“千”前缀。不做币种换算；币种不同按不等处理。
- 结论 JSON 块（最后一个可被 `extractJson` 解析的块）整段排除，不识别数字。
- 用例（每条一例）：全部有出处；量级换算（出处 12840 百万美元，回答 128.4 亿美元）；舍入（出处 7.6278，回答 7.6% 相等、7.7% 不等）；未标记；未知编号；实时；推算一致、不一致、算式非法；含实时输入的推算；币种不同；结论块里的数字不计。

任务 5。提示词段落（中英各一份）说明：只能引用工具结果里带编号的行；数字后紧跟标记；需要计算时用 `calc` 并只引用编号；没有编号的数字不要写，确需估计时不要加标记；不要输出编号对应的引用内容。拼在各方法的系统提示词之后，所有方法都加。

任务 6。循环的最后一轮不再把文本当 `token` 发出（中间轮次的文本照旧）。最终文本先过 `sanitizeAiText`，再 `validateAnswer`，然后发：

```ts
| { type: 'answer'; text: string; citations: Array<{ ordinal: number; start: number; end: number; class: string; check: string; handle?: string; expr?: string }> }
| { type: 'provenance'; summary: ProvenanceSummary; sources: Array<{ handle: string; label: string; period: string | null; grade: 'value' | 'file' | null; ref: EvidenceRef | null; live?: { source: string; fetched_at: string } }> }
```

- `sources` 只含回答实际用到的编号。
- 最终一轮生成期间仍向客户端流式发 `token`，让用户看到文字；`answer` 事件到达后界面用带标注的版本整体替换（画板 `Prov-Answer-States` 底部说明）。流式文本里的标记在客户端用同一个 `parseMarkers` 去掉后再显示。
- `ai_runs.content_md` 存带标记的原文；`citation_contract` 写 `copilot-citation/1`；`provenance_summary` 写汇总；`ai_run_citations` 写每个数字一行。
- 校验器抛错时：不发 `answer` 和 `provenance`，改发 `{type:'notice', code:'provenance_unavailable'}`，回答照常保留。
- 路由测试：正常路径事件顺序 `run → token… → answer → provenance → verdict? → done`；校验器抛错路径；留痕写入失败路径回答不受影响。

任务 7。按画板实现：

- 统计行（`ProvenanceSummary`）：文字计数加比例条，五类各有文字图例；没有数字时写“本次回答没有数字”；核对中、核对失败两种文案。
- 正文（`AnswerWithProvenance`）：把 `answer.text` 按 `citations` 切段，每个数字用第 1 期的 `Num` 渲染；有出处的后面加上标编号。点击有出处的数字 → 用 `/api/evidence/resolve` 取载荷，打开统一来源抽屉；点击推算 → 打开 `CalcPanel`。
- 出处清单（`CitedSources`）：每行编号、内容、期间、来源、级别；手机上每行不低于 44px，是主要入口。
- 推算面板（`CalcPanel`）：算式、输入表（每个输入一个“打开出处”按钮）、重算结果与回答原文的对照；不一致和三种失败写法。
- 提示条：有无出处数字时一条普通说明；有不符时一条错误色说明并列写出两个值；A 股文件级时一条固定说明。
- 结论卡整体带“判断”标签，沿用现有卡片内容。
- 过程折叠：列出本次工具调用和每个工具取回的编号范围。
- 复制按钮复制带标注的纯文本：数字后跟 `[F1]`、`[推算]`、`[实时]`、`[无出处]`。
- 删除 `SourceNotice`，文案键 `market.copilot.sourceNotice` 一并删除；新增文案键中英文同时加。
- 组件测试覆盖画板 `Prov-Answer-States` 的六种情形。浏览器验证：本机起服务，用夹具账户提一个问题，逐一点开三种可打开的数字，手机宽度再走一遍。

收尾：通用约束第 8 条。PR 标题 `feat(copilot): citation contract — markers, deterministic validation, annotated answers`。

---

## 第 5 期：研究链页面补齐与实时标记

规格 §6.1、§6.2。画板 `Prov-Pages`、`Prov-Live`。开工前先同步 `origin/main`，读命题 6 的 1b 合并后的公司页、自选、组合组件。

| # | 位置 | 文件 | 处理 |
|---|---|---|---|
| 1 | 宏观关键指标卡 | `src/components/macro/KeyIndicatorCards.tsx` | 主值用 `Num`（值级，引用该期观测）；“较上期”用 `Num`（推算，输入为本期与上期观测）|
| 2 | 宏观变化卡 | `src/components/macro/ChangesCard.tsx` | 同上 |
| 3 | 宏观相关性页签 | 相关性页签组件（在 `src/components/macro` 下，开工时定位）| 系数用 `Num`（推算）；输入列出两条序列与窗口 |
| 4 | 宏观图表点 | 宏观图表组件 | 悬停读数里加“打开出处”，读数元素带 `data-prov` |
| 5 | 分析运行视图 | `src/components/macro/AnalysisRunView.tsx` | 输入值用 `Num`；阈值包在 `ProvScope scope="ui"` 里并链接到方法版本 |
| 6 | 研究首页摘要与计数 | `src/components/macro/MacroSummaryCard.tsx`、`/intel` 页面里的计数卡 | 指标值用 `Num`；条数、家数包在 `ProvScope scope="ui"` |
| 7 | 方法页校准统计 | `src/components/judgments/ReliabilityTable.tsx` | 计数用 `Num`（值级，判断类证据）；命中率用 `Num`（推算）；样本不足保持现状 |
| 8 | DCF | 公司页 DCF 组件 | 事实输入用 `Num`；用户假设包在 `ProvScope scope="user"` 并写“你输入的”；结果用 `Num`（推算）；与现价比较归为实时 |
| 9 | 公式抽屉、输入抽屉 | `FormulaDrawer`、`InputsDrawer`（开工时定位）| 输入值 `Num`；中间量推算；参数 `ProvScope scope="ui"` |
| 10 | 实时区域 | `src/components/WatchlistTable.tsx`、`src/components/KlineChart.tsx`、组合页表格、分析师评分 | 容器包 `ProvScope scope="live"`，带数据商名与读取时刻的说明条；用户输入的数量、成本价另包 `scope="user"` |
| 11 | 公司页同屏混排 | 公司页头部 | 实时数字逐个用 `Num kind="live"` |

规则：

- 每一行先写一条组件测试，断言渲染结果里该处数字带预期的 `data-prov`，再改组件。
- 某处数字今天拿不到引用所需的 id（服务端没有把它带到组件）时，先改服务端读取函数把 id 带出来；如果要改的文件在通用约束第 1 条的清单里，停下来报告，不绕过。
- 规格 §6.1 里标“待核”的三处（相关性页签、图表点、公式与输入抽屉）开工第一步先核对现状，核对结果写进 PR 描述；已经带出处的只补 `data-prov` 属性。
- 实时区域能否显示服从命题 6 的判定：判定为不可显示时渲染它的“受限”态，本期的说明条不出现。
- 取不到值写“—”，不写 0。
- 改动 `src/lib/judgments` 或 `src/lib/macro` 下的文件后，跑 `npx vitest run src/lib/judgments/formula-hash.test.ts src/lib/judgments/registry.test.ts src/lib/macro/display-registry.hash.test.ts`，三者必须通过；不通过说明碰到了公式哈希闭包，停下来报告。

收尾：通用约束第 8 条，加 `npm run e2e`（Fable 跑）。PR 标题 `feat(provenance): mark every number on research pages; label live regions`。本期可按宏观、研究首页与方法页、DCF 与抽屉、实时区域拆成最多四个 PR，视改动量决定。

---

## 第 6 期：A 股文件级开关

规格 §6.3。画板 `Prov-CN`。

| # | 任务 | 主要文件 | 验证 |
|---|---|---|---|
| 1 | `evidenceEligible` 在 `FACTS_CN_FILE_GRADE=1` 且市场为 A 股时，对“只因缺 PDF 定位而被判 `citation_pending`”的事实放行，并标记级别为文件级；其他扣住原因不变 | `src/lib/company/evidence-gate.ts` 及其测试 | 见下方 |
| 2 | 公司接口的事实载荷带 `grade`；公司页事实表按级别渲染，页内加文件级说明条 | `/api/companies/*` 的装配函数、公司页事实表组件 | 组件测试；路由测试 |
| 3 | 助理 `financials` 工具在开关打开时返回文件级行 | `src/lib/agent/packs/facts.ts` | 单元测试 |
| 4 | 开关登记 | `.env.example`、部署文档里环境变量清单 | 文档检查 |

任务 1 的要点：

- 开关用一个函数 `cnFileGradeEnabled(): boolean` 读取，只认字符串 `'1'`，放在 `evidence-gate.ts`，测试里可注入。
- `Eligibility` 的 `ok: true` 分支增加可选字段 `grade?: 'file'`，未带时即值级。这个类型不在哈希闭包清单里；改完仍跑第 5 期列的三个哈希测试确认。
- 用例：开关关 → 与今天完全一致（现有测试不改且全部通过）；开关开、仅缺 PDF 定位 → 放行且 `grade='file'`；开关开、缺存档哈希 → 仍扣住，原因 `evidence_incomplete`；开关开、已有合法 PDF 定位 → 放行且为值级；美股不受开关影响；管理员行为不变。
- 命题 6 的行级策略和接口判定在这之外独立生效：开关打开但来源受众仍是 `admin` 时，普通用户依然看不到。两层都通过才显示。这一点写进 PR 描述。

收尾：通用约束第 8 条。PR 标题 `feat(company): file-grade release of CN facts behind FACTS_CN_FILE_GRADE (default off)`。合并后开关保持关闭。

---

## 第 7 期：覆盖率检查与 CI 门槛

规格 §7。

| # | 任务 | 主要文件 | 验证 |
|---|---|---|---|
| 1 | 页面扫描 | 新建 `scripts/provenance/scan-pages.ts`、`scripts/provenance/pages.ts`（固定页面清单）| 见下方 |
| 2 | 助理固定题集 | 新建 `scripts/provenance/assistant-fixtures/*.json`、`scripts/provenance/check-assistant.ts` | 见下方 |
| 3 | 汇总命令 `npm run provenance:check` | `package.json`、新建 `scripts/provenance/check.ts` | 见下方 |
| 4 | 生产只读汇总（可选开关 `--prod-readonly`）| `scripts/provenance/prod-aggregate.ts` | Fable 用只读凭据跑一次 |
| 5 | CI | `.github/workflows/ci.yml` | CI 通过 |

任务 1。用 Playwright 在本机数据库夹具上打开固定页面清单（`/macro`、`/intel`、`/intel/industries`、一个 SIC 详情页、一个美股公司页、`/intel/methods`、`/copilot` 的一条已存回答、`/watchlist`、组合页）。对每个页面：

- 取所有带 `data-prov` 的元素，按取值计数。
- 找“裸数字”：页面正文里的文本节点，命中第 4 期 `findNumbers` 的规则（把该函数做成浏览器端可用的纯函数，脚本里注入页面执行），且自身和祖先都没有 `data-prov`，也不在 `data-prov-scope` 容器内。导航、页脚、表单输入框排除。
- 对 `value`、`file`、`derived` 的元素抽样点击（每页最多 30 个，固定取前 30 个保证可重复），确认抽屉或面板在 3 秒内打开并且没有错误态。
- 每页输出 `{page, by_class, unmarked, openable_sampled, openable_ok}`。

任务 2。题集是录制好的“工具结果 + 模型最终文本”，不调用真实模型，保证可重复。每个文件含：编号登记表的行、最终文本、期望的 `summary` 与每个数字的 `class`、`check_result`。`check-assistant.ts` 对每个文件跑 `validateAnswer` 并与期望逐项比较。至少 12 个文件，覆盖第 4 期任务 4 的全部用例加中英文各两篇完整回答。夹具里的公司名、数值都是合成的。

任务 3。输出一份 JSON 到标准输出，并以退出码表示是否过门槛：

```json
{
  "generated_at": "…", "commit": "…",
  "pages": { "coverage": 0.0, "strict_coverage": 0.0, "openable": 0.0, "unmarked": 0, "by_class": { "value": 0, "file": 0, "derived": 0, "live": 0, "none": 0 }, "per_page": [] },
  "assistant": { "fixtures": 0, "passed": 0, "mismatch": 0.0, "by_class": { "sourced": 0, "derived": 0, "live": 0, "unsourced": 0, "mismatch": 0 } }
}
```

- `coverage` =（值级 + 文件级 + 推算）÷（全部带标记的数字 + 裸数字）；`strict_coverage` 的分子只算值级和推算；`openable` = 抽样打开成功数 ÷ 抽样数。
- 门槛（不过则退出码 1）：研究链页面（清单里除自选、组合外的页面）`unmarked = 0`、`openable = 1`；自选与组合页 `unmarked = 0`；助理题集全部与期望一致。

任务 4。只读查询最近 N 天 `ai_runs.provenance_summary` 的合计，输出无出处占比、不符率。只用 `select`，凭据走记忆 `alpha-production-deploy-and-hosted-db.md` 里的只读方式。这条命令不进 CI。它的读数就是规格 §9 解除公开页文案约束的依据（默认门槛：连续 7 天无出处占比 ≤ 5%、不符率 ≤ 1%、可打开率 ≥ 99%）。

任务 5。在现有跑端到端测试的 job 之后加一步 `npm run provenance:check`，把 JSON 作为构建产物上传。

收尾：通用约束第 8 条。PR 标题 `test(provenance): repeatable coverage check and CI gate`。合并后把 JSON 字段说明补进共享笔记，通知命题 3。

---

## 完成标准

1. 七期 PR 全部合并（合并须 owner 同意）。
2. `npm run provenance:check` 在 `main` 上退出码为 0，JSON 里研究链页面 `unmarked = 0`、`openable = 1`。
3. 生产迁移经 owner 同意后执行，助理回答带统计行和标注，`ai_run_steps`、`ai_run_citations` 有新行。
4. `FACTS_CN_FILE_GRADE` 保持关闭；公开页文案未改。
5. 向 owner 报告首周的线上读数（任务 7.4），由 owner 决定是否解除公开页文案约束。

## 规格与计划的对应

| 规格章节 | 计划 |
|---|---|
| §3 定义、§4 读取层 | 第 1 期 |
| §5.1–§5.2 证据包与可引用数据 | 第 3 期 |
| §5.3–§5.5 标记、校验、输出 | 第 4 期 |
| §5.6 留痕 | 第 2 期（表与写入）、第 4 期任务 6（引用行）|
| §6.1 页面裸数字、§6.2 实时 | 第 5 期 |
| §6.3 A 股文件级 | 第 6 期 |
| §7 度量 | 第 7 期 |
| §8 分工、§9 与命题 2 的关系 | “对其他命题的依赖”、通用约束第 6 条 |
| §10 界面设计 | 画布第 11 节，已完成 |
| §11 测试与验收 | 各期“验证”列与完成标准 |
| §13 D1–D5 | D1 → 第 6 期开关默认关；D2 → 任务 7.4；D3 → 第 4 期任务 4（不设“估计”类）；D4 → 第 2 期全文留痕，期限与删除归安全与运维加固；D5 → 通用约束第 7 条 |

与规格的两处差异，均已在本计划采用后者：命题 2 已合并进 `main`，各期直接从 `main` 切分支，不再叠在 #369 上；画布节号为 11。
