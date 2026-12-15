# 统一出处与数据源目录（本体第四期）实施计划

日期：2026-12-14（第 2 稿，按文档 PR 的复核意见修订）
状态：设计问题代答通过，待 owner 确认
规格：`docs/superpowers/specs/2026-12-14-provenance-and-source-catalogue-design.md`（下称"规格"）

**目标**：在不改变任何页面和接口行为的前提下，建立数据源目录表和别名表，把现有证据表登记进契约并经只读视图统一读出，立可得时间约定并接上已有真实时间戳的表，把来源与发布者的自由文本解析成对象引用，并用一个本地导出脚本证明"值 → 证据 → 取数 → 数据源"能走通。

**做法**：代码清单是事实来源，库表是它的投影，由生成脚本产出迁移里的行。现有数据表不加列，唯一例外是两张许可表（先核对再加，核对不过改旁表）。证据和可得时间都经只读视图给出，视图只授权服务角色。新代码全部放在哈希闸门之外的新目录。

**技术栈**：PostgreSQL 17（Supabase 迁移），TypeScript，vitest，现有本地库测试装置 `scripts/s4/local-db.ts` 与 `src/lib/documents/fresh-db`。

---

## 0. 执行约定

与第二期计划相同，由 owner 的工作规则决定，与通用的计划模板不同：

- **代码由 Codex 写并自己跑验证**，指挥会话不手写代码。每个任务一次 Codex 运行：

  ```bash
  ~/.local/bin/ssd-run codex exec -s workspace-write -c 'model="gpt-6.3-astra"' -c 'model_reasoning_effort="medium"' --skip-git-repo-check -o <输出文件> - < <提示文件>
  ```

  模型被拒时退回 `gpt-6.2-sol`。提示文件写明：本任务一节的全文、规格路径和相关章节号、只许改动的文件、必须通过的命令。
- 因此每个任务给出**文件、接口、约束、测试用例、验收命令**，不给出实现代码。测试先写：每个任务的第一步是让新测试失败，第二步才是实现。
- Codex 的沙箱不能提交，也连不上数据库。**提交、需要数据库的验证、推送和开 PR 由指挥会话执行**。数据库测试环境：`LC_ALL=C`，检出目录里不能有 `.env.local`，依赖用 `npm ci` 安装。
- 重任务一次只跑一个，都用 `~/.local/bin/ssd-run`。外置盘未挂载就停。机器只有 16 GB，全量 `test:db` 不与其他会话同时跑。
- `git commit` 单独一条命令执行。
- 每个任务结束时的固定验收：`npm run lint`、`npm run typecheck`、`npx vitest run <本任务的测试文件>`；涉及数据库的任务另加 `LC_ALL=C npm run test:db`；涉及迁移的任务另加 `LC_ALL=C npm run test:migrations`。
- **每个 PR 开之前另跑哈希闸门**（规格 §10.3），四条都要过：

  ```bash
  npx vitest run src/lib/judgments/methodologies/macro-regime.v2.test.ts src/lib/macro/display-registry.hash.test.ts src/lib/judgments/formula-hash.test.ts
  ```

  以及随 `test:db` 运行的 F6 冻结回放集成测试 `evals-facts.integration.test.ts`。只跑 `formula-hash.test.ts` 发现不了闭包被动到。把这条规则原样写进每个 Codex 提示文件。
- **不许改的文件**（写进每个 Codex 提示文件）：`src/lib/sources/catalog.ts`、`src/lib/sources/audience.ts`、`src/lib/sources/route.ts`、`src/lib/supabase/database.types.ts`、`src/lib/macro/**`、`src/lib/facts/**`、`src/lib/industry/types.ts`、`src/lib/judgments/**`、`src/lib/dq/raw-store.ts`、`src/lib/dq/reconcile/types.ts`、迁移 `20261222090000_source_audience.sql` 及任何已存在的迁移文件。
- 新表、新视图的类型手写在 `src/lib/provenance/db-types.ts`，不重新生成 `database.types.ts`。
- 迁移文件名里的时间戳用本体指挥会话分配给本期的号段 `20261230……`，按 PR 编号依次取整点：`<T2>` = `20261230090000`，`<T3>` = `20261230100000`，`<T4>` = `20261230110000`，`<T5>` = `20261230120000`，`<T6>` = `20261230130000`；同一个 PR 之后需要补一个小迁移时（例如任务 12 之后只含规则行的迁移）在同一小时内加分钟。每个新迁移要同步登记进 `supabase/migrations.lock.json`；锁文件的合并冲突按"后合并者重新生成锁"处理。
- **保密**：本仓库是公开的。任何文件、提交信息、PR 描述里不得出现其他产品的名称、表名、列名或客户信息；本体的来源仓库只称"本体来源仓库"；不写任何合同、许可条款、价格。每个 PR 开之前对 diff 做一次关键词扫描（关键词清单由指挥会话持有，不入库）。
- **需要 owner 本人同意的步骤**（代答不覆盖）：合并进 `main`；任何迁移在生产库执行；回填函数在生产库运行；打开 `PROVENANCE_DRIFT_CHECK`；删除任何表；本体来源仓库的合并。

## 1. 文件总览

| 路径 | 职责 | PR |
|---|---|---|
| `src/lib/provenance/normalize.ts` | 别名归一化的唯一实现 | 1 |
| `src/lib/provenance/source-facts.ts` | 每个采集来源的类别、运营方、主页、上游 | 1 |
| `src/lib/provenance/reference-sources.ts` | 资料来源清单（出版方、研报机构） | 1 |
| `src/lib/provenance/catalogue.ts` | 把两份清单合成"规范来源 + 别名"的纯函数，并算出摘要 | 1 |
| `src/lib/provenance/catalogue.test.ts` | 清单规则的单元测试 | 1 |
| `src/lib/provenance/no-second-gate.test.ts` | 规格 §5.4 的两条静态测试 | 1 |
| `scripts/provenance/gen-sources-sql.ts` | 由清单生成插入语句 | 1 |
| `supabase/migrations/<T2>_source_catalogue.sql` | `source_kinds`、`sources`、`source_aliases`、`sources_public_v`、`provenance_source_drift()` | 2 |
| `supabase/rollbacks/`（或演练脚本内的回退段，按仓库现有做法） | 各迁移的回退 | 2–6 |
| `src/lib/provenance/db-types.ts` | 新表、新视图、新函数的手写类型 | 2 起 |
| `src/lib/provenance/catalogue.integration.test.ts` | 库里的行与清单一致；受众一致性；权限；第三条放行测试 | 2 |
| `src/lib/ontology/table-map.json` | 加 `Source` 一个类 | 2 |
| `src/lib/provenance/provenance-map.json` | `Evidence`、可得时间、有效期、十四张表归类、休眠表的登记 | 3 起 |
| `supabase/migrations/<T3>_evidence_unified.sql` | `evidence_unified_v` | 3 |
| `src/lib/provenance/evidence-read.ts` | 服务端读取：三种带条件的用法 | 3 |
| `src/lib/provenance/conformance.integration.test.ts` | 规格 §10.1 第 3、5–8 条 | 3 起 |
| `docs/runbooks/provenance-catalogue.md` | 上线步骤、对账排查、待审清单流程、加列核对记录 | 3 起 |
| `supabase/migrations/<T4>_availability.sql` | `availability_bases`、`availability_rules`、`availability_unified_v`、`availability_usable()` | 4 |
| `scripts/provenance/gen-availability-sql.ts` | 由对应文件生成规则行 | 4 |
| `scripts/provenance/unassessed-report.ts` | 列出未认定依据的申报来源组合 | 4 |
| `supabase/migrations/<T5>_source_text_resolution.sql` | 两张许可表的新列（或旁表）、触发器、回填函数、待审清单 | 5 |
| `supabase/migrations/<T6>_vendor_observed_intervals.sql` | 行业厂商的观察区间视图 | 6 |
| `scripts/provenance/export-prov.ts` | 单条记录导出 PROV-JSON | 7 |
| `src/lib/provenance/prov-walk.ts`、`prov-walk.integration.test.ts` | 走链逻辑与两条走通测试 | 7 |
| `src/lib/provenance/drift-check.ts` | 开关后的对账入口 | 7 |

## 2. 顺序与依赖

### 2.1 本期内部

```
PR 1（清单，无迁移）
  └─ PR 2（目录表）
        ├─ PR 3（证据视图）───┐
        ├─ PR 4（可得时间）───┼─ PR 7（导出脚本、对账入口）
        ├─ PR 5（自由文本）   │
        └─ PR 6（观察区间）   │
```

PR 3、4、5、6 互不依赖，可按任意顺序合并；各自的迁移时间戳已在 §0 固定，合并顺序不影响它们。

迁移号段（本体指挥会话分配）：

| 期 | 号段 |
|---|---|
| 第二期及其 PR 3–5 | `20261228……` |
| 财务概念入库 | `20261229……` |
| 本期 | `20261230……` |PR 7 需要 PR 3 和 PR 4。每个 PR 合并后 `main` 都能通过全部测试，没有线上行为变化。

### 2.2 与第二期（主体主数据重建）

| 第二期的 PR | 关系 |
|---|---|
| PR 2（#399，新表与投影，未合并） | **本期 PR 2 的前提**。本期要往它引入的 `src/lib/ontology/table-map.json` 里加一个类，用它的一致性测试和生成脚本的做法，迁移时间戳要排在它之后。本期 PR 1 不依赖它，可以先合 |
| PR 3（历史回填脚本） | 无依赖。它不含迁移 |
| PR 4（读取入口，含一个新增函数的迁移） | 无功能依赖。号段已分开；只剩 `supabase/migrations.lock.json` 的合并冲突，后合并者重新生成锁 |
| PR 5（用户侧表的外键列，含迁移） | 同上。另外本期 PR 4 的 `index_memberships` 一行规则依赖 #399 的表，不依赖 PR 5 |

如果 #399 长时间不合并，本期 PR 2 可以改为把 `Source` 的登记暂放 `provenance-map.json`，等 #399 合并后再挪过去；这是备用方案，需要指挥会话同意才用。

### 2.3 与"财务概念入库"一期（另一会话同时在设计）

写本计划时没有读到那一期的设计，以下是按合理假设排的。两期的交点由本体指挥会话在那一期的规格出来后核对，本期的执行会话不去读它的分支：

| 可能的交点 | 约定 |
|---|---|
| 迁移时间戳与 `supabase/migrations.lock.json` | 号段已分开（概念一期 `20261229……`，本期 `20261230……`）；锁文件冲突由后合并者重新生成 |
| `src/lib/ontology/table-map.json` | 本期只加 `Source` 一个类；概念一期加它自己的类。冲突只会是相邻文本，手工合并 |
| 概念映射记录的来源 | 如果概念一期的表需要引用数据源，引用 `sources.id`，那么它排在本期 PR 2 之后。如果它不引用，两期没有先后 |
| F6 冻结回放的配置文件（`src/lib/facts/concepts.ts` 等） | 本期不碰。概念一期如果改它们，重录冻结回放是那一期的事，与本期无关；但两期不要在同一个 PR 窗口里都动 `src/lib/facts` |
| 财务事实的可得时间依据 | 本期 PR 4 给 `financial_facts`、`filings` 登记规则，不加列。概念一期如果给这两张表加列或改函数，要先看规格 §2.5 |

### 2.4 与数据权利线

- 生产库的迁移记录里必须已有 `20261222090000`，本期任何迁移才可以在生产执行（规格 §13.1 步骤 0）。合并不受此限制。
- 本期只读 `source_audience`，不改它、不改它的策略和函数。
- 本期 PR 1 新增的资料来源清单在公开仓库里；首个清单的内容由 owner 在 PR 里过目。

---

## PR 1：两份代码清单与生成脚本（无迁移）

分支：`claude/ontology-p4-1-catalogue-lists`。不依赖 #399。

### 任务 1：归一化与清单类型

**文件**

- 新建 `src/lib/provenance/normalize.ts`
- 新建 `src/lib/provenance/source-facts.ts`
- 新建 `src/lib/provenance/reference-sources.ts`
- 新建 `src/lib/provenance/catalogue.ts`
- 新建 `src/lib/provenance/catalogue.test.ts`

**接口**

```ts
// normalize.ts
export function normalizeAlias(text: string): string;
// 规则，按顺序：String.prototype.normalize('NFKC') → trim → toLowerCase → 把连续空白压成一个空格。

// source-facts.ts
import type { SourceId } from '@/lib/sources/catalog';
export type SourceKind = 'primary' | 'vendor' | 'derived';   // 快照 SourceKind 的取值，只给采集来源用
export const LOCAL_SOURCE_KINDS = ['unclassified'] as const;   // 本地过渡值，只给资料来源用，等 S3
export type CatalogueKind = SourceKind | (typeof LOCAL_SOURCE_KINDS)[number];
export interface SourceFacts { kind: SourceKind; operator: string | null; homepage: string | null; upstream: SourceId | null }
export const SOURCE_FACTS: Readonly<Record<SourceId, SourceFacts>>;

// reference-sources.ts
export interface ReferenceSource {
  code: string;                       // 小写字母、数字、连字符；以 "ref-" 开头
  name: { zh: string | null; en: string };
  // 没有 kind 字段：S3 有结论前资料来源一律是 'unclassified'，由 buildCatalogue 统一写入
  operator: string | null;
  homepage: string | null;
  aliases: readonly string[];
}
export const REFERENCE_SOURCES: readonly ReferenceSource[];

// catalogue.ts
export interface CanonicalSource {
  code: string; nameEn: string; nameZh: string | null; kind: CatalogueKind;
  operator: string | null; homepage: string | null; upstreamCode: string | null; ingested: boolean;
}
export interface Catalogue { sources: readonly CanonicalSource[]; aliases: ReadonlyMap<string, string> /* 归一化别名 → code */ }
export function buildCatalogue(): Catalogue;         // 任何规则被违反时抛错，错误信息指明哪条
export function catalogueDigest(c: Catalogue): string; // 规范化 JSON 的 sha256，十六进制
```

**约束**

- `SOURCE_FACTS` 用 `Record<SourceId, …>`，目录新增来源而这里没写时类型检查失败。只从 `catalog.ts` 导入类型和 `SOURCE_CATALOG`，不改它。
- `kind` 的认定原则写在文件头注释里：发布机构自己的官方途径为 `primary`；转述他人数据的商业或聚合服务为 `vendor`；`upstream` 只在该来源明确转述另一个目录内来源时填。每个来源的取值由实施者按公开事实填，指挥会话在 PR 里逐条过。
- `REFERENCE_SOURCES` 第一版可以是空数组。往里加条目时只放公开名称。资料来源的 `code` 一律以 `ref-` 开头，保证与目录 id 不撞。
- `buildCatalogue()` 生成的别名集合 = 每个来源的 `code`、目录的 `aliases`、资料来源的 `aliases`，全部归一化。
- 目录的 `name.en` 进 `nameEn`，`name.zh` 进 `nameZh`。

**测试用例**（`catalogue.test.ts`）

1. `normalizeAlias`：全角转半角；首尾空白；大小写；连续空白；`'Tushare:Stock_Basic '` → `'tushare:stock_basic'`。
2. 目录里每个 id 在 `SOURCE_FACTS` 里恰好一条；`SOURCE_FACTS` 没有多余的键。
3. `buildCatalogue()` 的来源数 = 目录条数 + 资料来源条数；`ingested` 为真的恰好是目录里的 id。
4. `code` 不重复：构造一个与目录 id 相同 `code` 的资料来源，`buildCatalogue` 抛错（用依赖注入的内部函数 `buildCatalogueFrom(catalog, facts, references)` 测，导出它）。
5. 别名归一化后唯一：两个来源声明同一别名时抛错。
6. `upstream` 指向不存在的 id 时抛错；指向自己时抛错。
7. 资料来源的 `code` 不以 `ref-` 开头时抛错。
8. 类别：`ingested` 为真的来源，`kind` 只在快照的三个取值里；`ingested` 为假的来源，`kind` 一律是 `unclassified`。`ReferenceSource` 类型上没有 `kind` 字段（用一条 `// @ts-expect-error` 的类型断言固定）。文件头注释写明：券商研报不是一手来源，正式取值等本体来源仓库的结论（规格 §13.4 的 S3），在那之前不得给资料来源写快照里的取值。
9. 迁移 `20261222090000_source_audience.sql` 里 `insert into public.source_audience` 的每个 `(source, audience)`（测试里用正则从该文件读出，只读）：`source` 归一化后在别名表里，解析到的来源 `ingested` 为真，且该来源在 `SOURCE_CATALOG` 里的 `audience` 等于这一行的 `audience`。任何一行解析不到即失败。
10. `catalogueDigest` 对同一清单稳定；改任一字段即变。

**验收**：`npm run lint`、`npm run typecheck`、`npx vitest run src/lib/provenance/catalogue.test.ts`。

### 任务 2：不得成为第二条放行路径（静态部分）

**文件**：新建 `src/lib/provenance/no-second-gate.test.ts`

**测试用例**

1. `src/lib/sources/audience.ts`、`src/lib/sources/route.ts` 的源码里不出现 `@/lib/provenance` 或相对路径 `../provenance`。
2. 遍历 `src/**/*.{ts,tsx}`，排除 `src/lib/provenance/**`：文件内容不出现下列名称（测试里以常量数组列出，这就是规格说的"名单"）：`source_aliases`、`sources_public_v`、`source_kinds`、`evidence_unified_v`、`availability_unified_v`、`availability_rules`、`availability_bases`、`source_resolution_queue`、`industry_vendor_observed_intervals_v`、`provenance_source_drift`，以及带 `from('sources')` 或 `from("sources")` 的调用。排除项只有一个：`src/lib/ontology/table-map.json` 不是 ts 文件，不在遍历范围内。
3. 测试文件头注释写明：要让产品代码使用这些对象，必须先改这里的名单，改动要经数据权利线的评审。

**验收**：`npx vitest run src/lib/provenance/no-second-gate.test.ts`。

### 任务 3：生成脚本

**文件**：新建 `scripts/provenance/gen-sources-sql.ts`

**接口**：`node --import tsx scripts/provenance/gen-sources-sql.ts` 向标准输出打印三段 SQL，按顺序：

1. `insert into public.source_kinds (code, is_local) values … on conflict (code) do nothing;` `is_local = false` 的取值来自快照 `src/lib/ontology/core/fin.schema.json` 的 `$defs.SourceKind.enum`，不在脚本里写死；`is_local = true` 的取值来自 `LOCAL_SOURCE_KINDS`。
2. `insert into public.sources (code, name_en, name_zh, kind, operator, homepage, ingested) values … on conflict (code) do update set …;` 之后用一条 `update` 按 `code` 设置 `upstream_source_id`。
3. `insert into public.source_aliases (alias, source_id) select … on conflict (alias) do update set source_id = excluded.source_id;`

脚本末尾打印一行注释 `-- catalogue digest: <sha256>`。

**约束**：字符串字面量的转义沿用第二期 `scripts/ontology/gen-vocab-sql.ts` 的写法（单引号加倍）。输出对同一清单逐字节稳定（按 `code`、`alias` 排序）。

**测试用例**（加在 `catalogue.test.ts`）：把脚本的生成函数导出为 `renderSourcesSql(c: Catalogue, kinds: string[]): string`，断言输出稳定、含全部 `code`、单引号被转义、类别取值等于快照枚举。

**验收**：固定三条，加闸门命令。然后指挥会话提交、做保密扫描、开 PR 1。

---

## PR 2：数据源目录表

分支：`claude/ontology-p4-2-source-catalogue`。前提：PR 1 已合并；第二期 #399 已合并。

### 任务 4：表、视图、权限

**文件**

- 新建 `supabase/migrations/<T2>_source_catalogue.sql`
- 修改 `supabase/migrations.lock.json`（登记新迁移）
- 新建 `src/lib/provenance/db-types.ts`
- 新建 `src/lib/provenance/catalogue.integration.test.ts`
- 修改 `src/lib/ontology/table-map.json`（加 `Source`）
- 修改 `scripts/ci/research-checks.ts`（把新集成测试加入关键套件，写法同 #399 的三行）

**DDL 要点**（规格 §5.2、§5.3）

```sql
create table public.source_kinds (code text primary key, is_local boolean not null default false);

create table public.sources (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name_en text not null,
  name_zh text,
  kind text not null references public.source_kinds(code),
  operator text,
  upstream_source_id uuid references public.sources(id),
  homepage text,
  ingested boolean not null,
  constraint sources_no_self_upstream check (upstream_source_id is null or upstream_source_id <> id)
);

create table public.source_aliases (
  alias text primary key,
  source_id uuid not null references public.sources(id)
);
create index source_aliases_source_idx on public.source_aliases (source_id);

create view public.sources_public_v with (security_invoker = false) as
  select code, name_en, name_zh, kind, operator, homepage from public.sources where ingested;
```

- 三张表都启用行级安全。`sources`、`source_aliases`：收回 `public`、`anon`、`authenticated` 的全部权限，只给 `service_role` 的 `select`。`source_kinds`：`anon`、`authenticated`、`service_role` 可 `select`。
- `sources_public_v` 的所有者要能读基表；它对 `anon`、`authenticated`、`service_role` 授 `select`。视图不用 `security_invoker`，因为调用者读不了基表；这一点在迁移注释里写明，并由权限测试覆盖"经视图读不到 `ingested = false` 的行、读不到六列以外的列"。
- 不在 `kind` 上写 CHECK（规格 §5.2）。
- 行由任务 3 的脚本生成后原样贴进迁移末尾。迁移文件头注释写明生成命令和清单摘要。
- 不建任何引用这些表的行级策略，不改任何现有策略或函数。

**`table-map.json` 新增**

```json
"Source": {
  "table": "sources",
  "slots": { "code": "code", "name": "name_en", "kind": "kind", "operator": "operator", "upstream": "upstream_source_id", "homepage": "homepage" },
  "not_implemented": {},
  "local_columns": ["id", "name_zh", "ingested"],
  "legacy_columns": []
}
```

`operator` 在快照里指向法人，本期是文本。#399 的一致性测试如果对"属性指向对象类时列必须是外键"有断言，就把 `operator` 从 `slots` 挪到 `not_implemented`（原因写"过渡期以运营方名称文本存放，待解析为法人"），并把列 `operator` 记入 `local_columns`。以 #399 合并时测试的实际行为为准，二选一，在 PR 描述里写明选了哪个。

**测试用例**（`catalogue.integration.test.ts`，用 `freshMigratedDatabase`）

1. 库里 `sources` 的行（按 `code` 排序，含 `upstream` 解析成 `code`）与 `buildCatalogue().sources` 完全相同；`source_aliases` 与 `buildCatalogue().aliases` 完全相同；`source_kinds` 里 `is_local = false` 的行与快照枚举完全相同，`is_local = true` 的行恰为 `LOCAL_SOURCE_KINDS`；`ingested = true` 的来源没有一条用本地取值，`ingested = false` 的来源全部用 `unclassified`。
2. `source_audience` 的每一行：`alias = normalizeAlias(source)` 能连接到 `sources`，`ingested` 为真。（受众相等已由 PR 1 的单元测试对着迁移文件断言；这里再对着库断言一次，读 `source_audience`，不写。）
3. 权限：`set role anon` 读 `sources`、`source_aliases` 被拒；读 `sources_public_v` 成功，行数等于目录条数，列集合恰为六列；`set role authenticated` 同样；`service_role` 读基表成功。
4. 手工插一条 `ingested = false` 的来源后，`anon` 经视图读不到它。
5. 第三条放行测试（规格 §5.4 第 3 条）：查询 `pg_policies` 的 `qual`、`with_check` 文本，不含本期新对象名；查询 `pg_proc` 中 `prosrc` 含本期新对象名的函数，结果必须是白名单的子集（本 PR 的白名单：`provenance_source_drift`）。后续 PR 往白名单里加自己的函数。
6. 自引用：`upstream_source_id = id` 的更新被约束拒绝。

**验收**：固定三条，加 `LC_ALL=C npm run test:db`、`LC_ALL=C npm run test:migrations`，加闸门命令。

### 任务 5：对账函数

**文件**：同一迁移；`db-types.ts`；测试加在 `catalogue.integration.test.ts`

**接口**

```sql
create function public.provenance_source_drift(p_catalogue_digest text default null)
returns table (kind text, record_table text, column_name text, raw_text text, row_count bigint, detail text)
language plpgsql stable security definer set search_path = '';
-- 只给 service_role 执行。
```

返回三类（规格 §5.5）：

- `unresolved_text`：对下列"表、来源文本表达式"逐个求 `distinct`，归一化后不在 `source_aliases` 里的，各返回一行并带行数：`filings.source`、`company_fact_evidence.source`、`macro_evidence_objects.adapter`、`macro_series.source->>'adapter'`、`vendor_evidence_objects.vendor`、`identifiers.source`。清单写在函数里并在注释里说明"新增带来源文本的表时在这里加一行"。`identifiers` 来自 #399。
- `audience_mismatch`：只返回 `source_audience` 里解析不到来源的行（库里没有代码目录的受众，所以"受众不同"只能在应用层比；见任务 20）。`detail` 写明这一限制。
- `catalogue_mismatch`：`p_catalogue_digest` 非空时，把库里 `sources` 与 `source_aliases` 的规范化内容算出的摘要与入参比较，不同则返回一行。库内摘要的算法必须与 `catalogueDigest` 逐字节一致：实施时先在测试里固定一份小清单的期望摘要，两边都对它断言。

SQL 里的归一化用一个不可变函数 `public.provenance_normalize(text)`，实现 `lower(btrim(regexp_replace(normalize($1, NFKC), '\s+', ' ', 'g')))`。

它与 TypeScript 的 `normalizeAlias` 是两个实现，必须逐一比对（规格 §5.1；本体指挥会话复核时的附加要求）。样本放在两边共用的文件 `src/lib/provenance/normalize.samples.json` 里，至少包含：全角字母与数字、全角空格、大小写混合、首尾空白、连续多个空白、制表符与换行、中文名称、带冒号和下划线的接口名、`source_audience` 迁移里的全部来源字符串、`buildCatalogue()` 的全部别名。单元测试对样本跑 `normalizeAlias`；集成测试对同一批样本逐个调用 `provenance_normalize`，断言与 `normalizeAlias` 的结果逐字节相同，任何一条不同即失败。JavaScript 的 `\s` 与 PostgreSQL 正则的 `\s` 覆盖的字符集不完全相同；出现差异时改 TypeScript 这一边去对齐 SQL，不得用缩小样本的办法让测试通过。

**测试用例**

1. 干净的库：函数返回零行。
2. 插入一条 `filings.source` 取值合法但别名表里删掉对应别名的场景（在事务里删别名再查）：返回一行 `unresolved_text`，行数正确。
3. 传入错误摘要：返回一行 `catalogue_mismatch`；传入 `catalogueDigest(buildCatalogue())`：零行。
4. `anon`、`authenticated` 执行被拒。
5. 在本地生产规模数据上（指挥会话执行，不进 CI）记录函数耗时，写进运行手册。函数对每张表只做一次 `distinct` 扫描；耗时超过 30 秒时把该表改为按来源列上的现有索引做松散扫描，并在 PR 里说明。

**验收**：同任务 4。

### 任务 6：回退、演练、开 PR 2

- 回退脚本按相反顺序删除：函数、视图、别名表、来源表、类别表。放在仓库现有的回退位置（看 #399 合并后的做法，照做），并纳入 `scripts/ci/migration-rehearsal.ts` 的"回退再重放"。
- 指挥会话在本地生产规模数据上演练一次，记录迁移耗时与锁；结果写进 `docs/runbooks/provenance-catalogue.md`（本任务新建该文件，先只写上线步骤 0–5 和对账排查）。
- 跑闸门命令，做保密扫描，开 PR 2。PR 描述写明：只新增对象；不改 `source_audience`；生产执行的前置检查是迁移记录里已有 `20261222090000`。

---

## PR 3：证据契约与统一视图

分支：`claude/ontology-p4-3-evidence-view`。前提：PR 2 已合并。

### 任务 7：核对未核实项并登记十四张表

**文件**

- 新建 `src/lib/provenance/provenance-map.json`
- 新建 `src/lib/provenance/provenance-map.test.ts`
- 修改 `docs/runbooks/provenance-catalogue.md`

**先做核对**（规格 §15.3，结果写进运行手册的"核对记录"一节）：

1. `document_citations.document_id` 指向哪张表，那张表的来源列、哈希列、取数时间列、存放路径列、媒体类型列各叫什么。
2. `broker_report_snippets.report_id` 到 `broker_report_documents` 的外键路径；`broker_report_documents.licence_id` 到 `broker_report_licences.source_label`。
3. 八张证据表在哈希列、主键、取数时间列上现有的索引（查迁移，列成表）。
4. `macro_retrievals`、`vendor_retrievals`、`company_fact_evidence` 各自到 `ingest_batches` 的路径。

5. **证据表清点**（规格 §15.3，不留作假定）。对本地迁移后的库查系统目录，列出 `public` 模式下所有带哈希列或存放路径列的表。判定条件写成一条可重跑的查询并放进运行手册：列名等于 `sha256`、`raw_hash`、`content_hash`、`object_path`、`storage_path`、`snapshot_path` 之一，或以 `_sha256`、`_hash` 结尾。把结果与规格 §6.1 的十四张表比较，对清单外的每一张表给一句结论，三选一：已符合本体（说明它对应哪个类）；应进统一视图；不是证据（说明它是什么）。结果写进运行手册的"核对记录"，并由指挥会话报本体指挥会话。发现"应进统一视图"的表时本期不擅自加进视图，等本体指挥会话定。

核对结果与规格 §6.2 的表不一致时，以核对结果为准改对应文件，并在 PR 描述里列出差异。

**文件格式**

```json
{
  "format": 1,
  "tables": {
    "<表名>": {
      "class": "evidence_artifact | evidence_retrieval | evidence_locator | evidence_reference | extracted_value | job_event | user_private | dormant",
      "reason": "一句话归类理由",
      "in_unified_view": true,
      "evidence": {
        "<Evidence 的属性名>": { "how": "column", "column": "sha256" }
          | { "how": "via", "path": "macro_retrievals.sha256 -> macro_retrievals.fetched_at", "note": "取最早一次" }
          | { "how": "unimplemented", "why": "absent_in_data", "note": "一句说明" }
          | { "how": "unimplemented", "why": "not_mapped", "note": "一句说明" }
      },
      "prov": { "role": "Entity | Activity", "note": "说明列，以快照日后的声明为准" }
    }
  },
  "availability": {},
  "validity": {},
  "dormant": {}
}
```

`availability`、`validity`、`dormant` 三段在本任务里建空对象，分别由任务 10、16、15 填。

**内容**：十四张表全部登记，归类与理由照规格 §6.1；前八张 `in_unified_view: true` 并填 `evidence` 的七个属性，逐一按规格 §6.2 和核对结果写。

**测试用例**（`provenance-map.test.ts`，纯静态）

1. 文件里恰好有规格 §6.1 的十四张表（测试里列出表名）。
2. `in_unified_view` 为真的表恰好八张，且每张的 `evidence` 恰好有快照 `Evidence` 的全部属性（从 `fin.schema.json` 的 `$defs.Evidence.properties` 读，去掉 `id`）。
3. 每个 `unimplemented` 都有 `why`，取值只有两种，且 `note` 非空。
4. `user_private` 类的表 `in_unified_view` 必为假。
5. 每张表都有非空的 `reason`。

**验收**：固定三条。

### 任务 8：统一视图

**文件**

- 新建 `supabase/migrations/<T3>_evidence_unified.sql`；登记进迁移锁
- 修改 `src/lib/provenance/db-types.ts`
- 新建 `src/lib/provenance/conformance.integration.test.ts`
- 修改 `scripts/ci/research-checks.ts`

**接口**（规格 §6.3）

```sql
create view public.evidence_unified_v with (security_invoker = true) as
  select
    'macro_evidence_objects'::text as evidence_table,
    e.sha256::text               as evidence_key,
    'artifact'::text             as grain,
    a.source_id, s.code as source_code, e.adapter as source_text,
    e.sha256 as content_hash,
    (select min(r.fetched_at) from public.macro_retrievals r where r.sha256 = e.sha256) as retrieved_at,
    null::text as locator, e.content_type as media_type, e.object_path as storage_ref,
    null::text as adapter_version,
    null::text as activity_table, null::text as activity_key,
    null::text as parent_table,   null::text as parent_key
  from public.macro_evidence_objects e
  left join public.source_aliases a on a.alias = public.provenance_normalize(e.adapter)
  left join public.sources s on s.id = a.source_id
  union all
  … 其余七个分支，列顺序与类型相同 …;

revoke all on public.evidence_unified_v from public, anon, authenticated;
grant select on public.evidence_unified_v to service_role;
```

每个分支的取值照 `provenance-map.json`。约束：

- 列类型在所有分支一致：`content_hash text`、`retrieved_at timestamptz`、`locator text`（定位用 `jsonb_build_object(...)::text` 序列化，键名固定为 `page`、`char_start`、`char_end`、`bbox`、`json_pointer`）、`adapter_version text`（`tool_versions` 是 jsonb 时取 `::text`）。
- `unimplemented` 的属性在该分支一律 `null`，不写默认值。
- 取数行的 `activity_table`、`activity_key` 指向自己所在的取数表和主键；原件行为空；`company_fact_evidence` 行指向它经事实运行到达的 `ingest_batches`。
- 定位行的 `parent_table`、`parent_key` 指向所属原件。
- 来源解析不到时 `source_id`、`source_code` 为空，行照常返回。

**测试用例**（`conformance.integration.test.ts`）

1. 视图的列名集合 = 快照 `Evidence` 的属性（去掉 `id`，`source` 对应 `source_id`）加登记过的本地列（`evidence_table`、`evidence_key`、`grain`、`source_code`、`source_text`、`activity_table`、`activity_key`、`parent_table`、`parent_key`）。
2. `provenance-map.json` 里 `how: column` 的列在库里存在；`how: via` 的路径两端的表和列在库里存在（解析 `path` 字符串里的 `表.列`）。
3. 每张 `in_unified_view` 的表各插一行合成数据后，视图里恰有对应的一行，`grain` 正确，`unimplemented` 的属性为空。
4. 来源文本解析不到（插一条别名表里没有的 `vendor` 做不到，因为有 CHECK；改用 `company_fact_evidence.source`，在事务里临时删掉别名）：该行仍在视图里，`source_id` 为空，`source_text` 是原文。
5. 权限：`anon`、`authenticated` 读视图被拒；`service_role` 成功。视图的 `reloptions` 含 `security_invoker=true`。
6. 第三条放行测试的白名单不变（视图不是函数）；`pg_policies` 里仍无新对象名。
7. 静态：迁移文件里不出现对 `absent_in_data` 属性所在列的 `update … set` 或 `alter … set default`。

**验收**：固定三条，加 `test:db`、`test:migrations`、闸门。

### 任务 9：服务端读取模块与执行计划

**文件**

- 新建 `src/lib/provenance/evidence-read.ts`
- 新建 `src/lib/provenance/evidence-read.integration.test.ts`

**接口**

```ts
import 'server-only';
export interface UnifiedEvidence {
  evidenceTable: string; evidenceKey: string; grain: 'artifact' | 'retrieval' | 'locator';
  sourceId: string | null; sourceCode: string | null; sourceText: string | null;
  contentHash: string | null; retrievedAt: string | null; locator: string | null;
  mediaType: string | null; storageRef: string | null; adapterVersion: string | null;
  activityTable: string | null; activityKey: string | null; parentTable: string | null; parentKey: string | null;
}
export function evidenceByHash(db: ServiceClient, contentHash: string, table?: string): Promise<UnifiedEvidence[]>;
export function evidenceByKey(db: ServiceClient, table: string, key: string): Promise<UnifiedEvidence | null>;
export function evidenceCountBySource(db: ServiceClient, table: string, sourceCode: string, from: string, to: string): Promise<number>;
```

`ServiceClient` 是服务角色的数据库客户端，类型在 `db-types.ts` 里手写。模块不导出任意查询。`evidenceCountBySource` 的 `table` 必填，只接受运行手册"核对记录"里确认过在取数时间列上有索引的表，其余抛 `unsupported_table`。

**测试用例**

1. 三个函数对合成数据返回正确结果。
2. `explain (format json)`：`evidenceByHash` 带 `table` 时、`evidenceByKey` 时，计划里没有 `Seq Scan` 节点落在八张证据表上（合成数据量要足以让规划器不选顺序扫描：每张表先灌 5000 行并 `analyze`）。
3. `evidenceCountBySource` 对不在允许清单里的表抛错。
4. 本模块没有被 `src/app/**` 导入（静态，补进 `no-second-gate.test.ts`：`src/app/**` 不出现 `@/lib/provenance/evidence-read`）。

**验收**：固定三条，加 `test:db`、闸门。指挥会话做保密扫描，开 PR 3。

---

## PR 4：可得时间

分支：`claude/ontology-p4-4-availability`。前提：PR 2 已合并。

### 任务 10：词表、规则表、登记

**文件**

- 新建 `supabase/migrations/<T4>_availability.sql`；登记进迁移锁
- 新建 `src/lib/provenance/availability-bases.ts`（本地词表清单：五个取值及中英文说明）
- 新建 `scripts/provenance/gen-availability-sql.ts`
- 修改 `src/lib/provenance/provenance-map.json`（填 `availability` 段）
- 修改 `src/lib/provenance/db-types.ts`、`provenance-map.test.ts`、`conformance.integration.test.ts`

**DDL 要点**（规格 §7.2）

```sql
create table public.availability_bases (code text primary key, name_en text not null, name_zh text not null);
create table public.availability_precisions (code text primary key);  -- 'instant'、'date'；同样不用 CHECK

create table public.availability_rules (
  record_table  text not null,
  discriminator text not null default '*',
  basis         text references public.availability_bases(code),   -- 空 = 未认定
  precision     text not null references public.availability_precisions(code),
  relayed_by_source_id uuid references public.sources(id),   -- 时间经哪个来源转述；直接取自发布方为空
  time_path     text not null,
  primary key (record_table, discriminator)
);
```

另有一张市场时区表：

```sql
create table public.availability_market_timezones (market text primary key, timezone text not null);
-- 行由代码清单生成：US → America/New_York；CN、A → Asia/Shanghai；HK → Asia/Hong_Kong。
```

四张表启用行级安全，只给 `service_role` 读。

市场到时区不从第二期的 `exchanges.timezone` 取：该列可空、词表生成时没有填，且记录上的市场代码到交易所是一对多（规格 §7.5）。时区清单放在新文件 `src/lib/provenance/market-timezones.ts`，测试断言每个时区名在 PostgreSQL 的 `pg_timezone_names` 里。

**`availability` 段的格式与内容**

```json
"availability": {
  "macro_observations":           { "time": "available_at", "precision": "instant", "rules": [{ "discriminator": "*", "basis": "first_seen" }], "note": "本表 availability_basis 列原样对应，不改名不改取值" },
  "filings":                      { "time": "accepted_at 非空取之，否则 available_date", "discriminate_by": "source || '/' || origin", "rules": [] },
  "financial_facts":              { "time": "经 filing_id 取申报", "inherits": "filings" },
  "industry_vendor_observations": { "time": "retrieval_id -> vendor_retrievals.fetched_at", "precision": "instant", "rules": [{ "discriminator": "*", "basis": "first_seen" }] },
  "broker_report_targets":        { "time": "report_id -> broker_research_reports.published_date", "precision": "date", "rules": [{ "discriminator": "*", "basis": "published" }] },
  "registered_only": {
    "decisions": { "time": "<该表的创建时间列>", "basis": "recorded" }
  }
}
```

- 规则行的转述来源：时间经数据商转述的，`relayed_by` 写该数据商的来源代码（生成脚本把它解析成 `relayed_by_source_id`，解析不到即失败）；直接取自发布方的不写。依据不因转述而变：转述的公告日仍是 `published`（规格 §14 的 Q3）。
- `filings` 的 `rules` 第一版只有一类：凡 `accepted_at` 非空的行，依据 `accepted`、精度 `instant`，这由视图逻辑直接给出，不需要规则行。其余 `(source, origin)` 组合第一版**不写规则行**，即"未认定"。认定结果由任务 12 的清单经本体指挥会话定后，另开一个只含规则行的小迁移加入。
- `registered_only` 下七张表各一条，格式同上面 `decisions` 那条：`decisions`、`positions`、`trades`、`watchlist_items`、`recommendations`、`research_judgments`、`research_memos`。实施时逐张查建表语句，把 `time` 填成实际的创建时间列名（已知 `recommendations`、`research_judgments`、`research_memos` 有 `created_at`；其余四张本计划没有查）；没有创建时间列的把 `time` 写成 `null` 并加一句 `note`，不找别的列顶替。
- `index_memberships`：#399 已合并，则加一条，时间取本表 `available_at`，依据按第二期回填的认定方法；认定不了就不写规则行。

`gen-availability-sql.ts` 从 `availability-bases.ts` 和 `provenance-map.json` 生成三张表的行，贴进迁移。

**测试用例**

1. 静态：`availability` 段里出现的每个 `basis` 都在本地词表里；`precision` 只有两种。
2. 库：`availability_bases` 的行与本地清单相同；`availability_rules` 的行与对应文件生成的结果相同。
3. 库：视图里凡 `basis = 'unknown'` 的行，`available_at`、`available_date` 都为空（这条写在任务 11 的测试文件里，视图建好后才能跑）。
4. 权限：三张表 `anon`、`authenticated` 读被拒。

**验收**：固定三条，加 `test:db`、`test:migrations`。

### 任务 11：统一视图与可用性函数

**文件**：同一迁移；`db-types.ts`；新建 `src/lib/provenance/availability.integration.test.ts`

**接口**

```sql
create view public.availability_unified_v with (security_invoker = true) as …;
-- 列：record_table text, record_key text, available_at timestamptz, available_date date,
--     precision text, basis text, assessed boolean, relayed_by_source_code text, market text
-- 只授权 service_role。

create function public.availability_usable(
  p_available_at timestamptz, p_available_date date, p_precision text, p_basis text, p_market text, p_as_of timestamptz
) returns boolean language sql stable;
```

视图每张表一个分支：

- `macro_observations`：`available_at` 取本列，`basis` 取本表 `availability_basis`，`assessed = true`。
- `filings`：`accepted_at` 非空 → `available_at = accepted_at`、`precision = 'instant'`、`basis = 'accepted'`、`assessed = true`；否则 `available_date` 取本列、`precision = 'date'`，`basis` 取规则表里 `discriminator = source || '/' || origin` 的行，没有规则行则 `basis` 为空、`assessed = false`。
- `financial_facts`：连到所属申报，取申报那一行的结果。
- `industry_vendor_observations`、`broker_report_targets`：照对应文件。
- `market`：有市场列的取之，没有的为空。

`availability_usable` 的规则（规格 §7.5）：

- `p_basis` 为空（未认定）或为 `unknown`：假。
- `p_precision = 'instant'`：`p_available_at <= p_as_of`。
- `p_precision = 'date'`：`p_as_of >= ((p_available_date + 1)::timestamp at time zone <市场时区>)`。市场时区从 `availability_market_timezones` 取；市场为空或不在表里时用固定偏移 `UTC-12`（全球最晚进入次日的时区），保证不早于任何市场的次日零点。函数因此读一张表，声明为 `stable` 而不是 `immutable`（上面的签名相应改为 `stable`）。
- 规则标识：服务端读取函数（本任务在 `src/lib/provenance/availability-read.ts` 里提供一个 `usableAsOf(db, recordTable, asOf)`，返回可用行的主键、四个排除计数和 `rule: 'availability-usable/1'`）。任何返回可用性结论的读取都带这个标识。现有事实回放没有它，两者的结果不得直接比较或混用（规格 §7.5）。

另一个函数给出"排除计数"：

```sql
create function public.availability_exclusions(p_record_table text, p_as_of timestamptz)
returns table (excluded_unknown bigint, excluded_unassessed bigint, excluded_not_yet bigint, usable bigint)
language sql stable security invoker;   -- 只给 service_role
```

**测试用例**

1. 时刻精度：等于 `as_of` 可用，晚一微秒不可用。
2. 日期精度、美股：可得日期 `2026-03-02`，`as_of` 为纽约时间 `2026-03-02 23:59` 不可用，`2026-03-03 00:00` 可用。A 股、港股各一组。市场为空时用 `UTC-12` 的一组。
3. 夏令时切换日的一组（纽约 2026-03-08）。
4. 未认定：有可得日期但没有规则行的申报，视图里 `assessed = false`、`basis` 为空、`available_date` **仍是原值**；`availability_usable` 为假。
5. `unknown`：构造一条规则为 `unknown` 的表行，视图里两个时间列为空。
6. `availability_exclusions`：混合数据下四个计数之和等于该表总行数，且各自正确。
7. 事实继承申报：美股有 `accepted_at` 的事实为 `accepted`、`instant`。
8. 权限与 `security_invoker` 同任务 8 第 5 条。函数白名单加 `availability_usable`、`availability_exclusions`。
9. 转述来源：给一条规则写上 `relayed_by` 后，视图里对应行的 `relayed_by_source_code` 是该来源代码，`basis` 仍是 `published`；没有转述的行该列为空。
10. `usableAsOf` 的返回里有 `rule: 'availability-usable/1'`；四个计数与 `availability_exclusions` 一致。
11. 市场不在时区表里时按 `UTC-12` 处理的一组。
12. **不改现有回放**：静态断言本 PR 的 diff 不触及 `src/lib/evals/**`、`src/lib/facts/**`（由指挥会话在开 PR 前用 `git diff --stat` 核对，写进 PR 描述）。

**验收**：固定三条，加 `test:db`、`test:migrations`、闸门。

### 任务 12：未认定清单

**文件**：新建 `scripts/provenance/unassessed-report.ts`

**接口**：`node --import tsx scripts/provenance/unassessed-report.ts`（读本地库或由环境变量指定的只读连接）输出 Markdown 表：`filings` 里 `accepted_at` 为空的行，按 `(market, source, origin)` 分组的行数、最早与最晚 `available_date`；每组附一列"代码里 `available_date` 的赋值位置"，由脚本内一张静态表给出（实施者读 `src/lib/facts/providers/**` 后填写文件与行号，只读，不改那些文件）。

**流程**：指挥会话把清单发给本体指挥会话，由它逐组定依据（规格 §7.3）。转述的记法已定：数据商转述的公告日记 `published` 并写转述来源（规格 §14 的 Q3）；清单里每一组仍要逐个确认"这个日期确实是发布方的公告日"之后才写规则行。定了之后另开一个只含 `availability_rules` 插入语句和对应文件 `rules` 更新的小 PR。本任务不做认定。

**验收**：脚本在本地合成数据上输出正确分组（集成测试一条）。指挥会话做保密扫描，开 PR 4。

---

## PR 5：自由文本解析

分支：`claude/ontology-p4-5-text-resolution`。前提：PR 2 已合并。

### 任务 13：加列前的逐表核对

不写代码。指挥会话（或一个只读的 Codex 运行）对 `topic_source_licences`、`broker_report_licences` 各做四项检查，结果写进运行手册"核对记录"：

1. 迁移和 `src` 里有没有对这张表的 `to_jsonb(<别名>)`、`row_to_json`、`select *`、`.select('*')`、`.select()`。
2. 有没有函数或视图以整行或 `%rowtype` 返回这张表。
3. 有没有夹具、快照或哈希把这张表的列集合固定下来（检索测试目录里对该表的整行断言）。
4. 这张表的类型是否出现在闭包文件里。

判定：四项都没有 → 该表加列。任一项有 → 该表不加列，改用旁表 `source_text_links`。两张表各自判定。把判定结果和依据写进 PR 描述。

### 任务 14：新列或旁表、触发器、回填、待审清单

**文件**

- 新建 `supabase/migrations/<T5>_source_text_resolution.sql`；登记进迁移锁
- 修改 `src/lib/provenance/db-types.ts`
- 新建 `src/lib/provenance/text-resolution.integration.test.ts`
- 修改 `docs/runbooks/provenance-catalogue.md`（待审清单流程）

**DDL 要点**（规格 §9；下面写的是"加列"的情形）

```sql
alter table public.topic_source_licences  add column source_id uuid references public.sources(id);
alter table public.broker_report_licences add column source_id uuid references public.sources(id);
alter table public.broker_report_licences add column holder_institution_id uuid references public.research_institutions(institution_id);

create table public.source_resolution_queue (
  record_table text not null,
  column_name  text not null,
  normalized   text not null,
  raw_text     text not null,
  row_count    bigint not null,
  first_seen_at timestamptz not null default now(),
  status       text not null default 'pending' references public.source_resolution_statuses(code),
  decided_note text,
  primary key (record_table, column_name, normalized)
);
create table public.source_resolution_statuses (code text primary key);  -- pending、resolved、rejected

create function public.provenance_resolve_source(p_text text) returns uuid …;        -- 归一化后精确命中 source_aliases，否则 null
create function public.provenance_resolve_institution(p_text text) returns uuid …;   -- 归一化后精确命中 research_institutions 的名称或 aliases 元素，命中多于一个返回 null
create function public.provenance_text_backfill() returns table (record_table text, resolved bigint, queued bigint) …;  -- 只给 service_role
```

- 触发器（只在这两张许可表上，`before insert or update of <原文列>`）：按上面两个函数填新列；填不上时新列置空。触发器不抛错。
- 权限照第二期 PR #399 的做法（该迁移对 `identifiers_validate()` 等触发器函数的写法）：
  - 触发器函数：`language plpgsql security definer set search_path = ''`；`revoke execute … from public, anon, authenticated, service_role`。不需要任何角色能直接调用它。
  - `provenance_resolve_source`、`provenance_resolve_institution`、`provenance_text_backfill`：`security definer set search_path = ''`；`revoke execute … from public, anon, authenticated`；`grant execute … to service_role`。
  - 用 `security definer` 的原因写在迁移注释里：写许可表的角色读不了只给服务角色的 `source_aliases`。函数体内所有对象都写全限定名。
- 触发器和回填函数填不上的文本写入或更新 `source_resolution_queue`（`row_count` 重新统计）。之前 `pending` 而现在能解析的条目改为 `resolved`。`rejected` 的条目不再被改回 `pending`。
- `research_institutions.aliases` 的类型在实施时核对（建表语句里是 `aliases`，类型未查）；按实际类型展开比较。
- 待审清单和状态表只给 `service_role`。
- 两张许可表现有的行级策略、函数一律不改。新列不进任何现有函数的返回。
- "旁表"的情形：不 `alter` 原表，改建 `source_text_links(record_table text, record_key text, source_id uuid, holder_institution_id uuid, primary key (record_table, record_key))`，触发器写旁表。其余相同。

**测试用例**

1. 精确命中：`source_label` 等于某来源的别名（大小写、全角、首尾空白不同）时 `source_id` 被填上。
2. 不模糊：`'Tushare Pro'` 在别名只有 `tushare` 时不命中，进待审清单，`row_count = 1`。
3. 原文列不变：触发器前后 `publisher`、`source_label`、`holder` 逐字节相同。
4. `holder` 命中机构名称；命中机构别名；同时命中两个机构时不填并进清单。
5. 更新原文列后新列重算；更新其他列时不重算。
6. 回填函数幂等：连跑两次，第二次 `resolved`、`queued` 的变化为零。
7. 清单状态：加别名后重跑回填，对应条目变 `resolved`；手工标 `rejected` 的条目重跑后仍是 `rejected`。
8. 权限：`anon`、`authenticated` 读不到待审清单；读两张许可表的结果与本迁移之前相同（用现有的许可表测试作回归，它们必须不改就过）。
9. 函数白名单加本任务的三个函数和触发器函数。对系统目录断言这四个函数的执行权限：`has_function_privilege` 对 `anon`、`authenticated` 都为假；触发器函数对 `service_role` 也为假；另外三个对 `service_role` 为真；四个函数的 `prosecdef` 为真、`proconfig` 含空的 `search_path`。写法照第二期对函数权限的目录断言。
10. 现有的研报与专题集成测试全部不改就过（证明加列没有改变任何整行输出）。

**运行手册**补"待审清单流程"（规格 §9.3）：只读查询语句；谁确认（owner 或他指定的人）；确认后改 `src/lib/provenance/reference-sources.ts`、跑生成脚本、开只含清单和一个小迁移的 PR；迁移执行后重跑回填。

**验收**：固定三条，加 `test:db`、`test:migrations`、闸门。

### 任务 15：休眠表登记

**文件**：修改 `src/lib/provenance/provenance-map.json`（填 `dormant` 段）、`provenance-map.test.ts`

**内容**：`financial_history`、`news_items` 各一条：`status: "pending_retirement"`、不补列不解析的声明、规格 §9.4 的引用清单（文件与行号）、"待核实"事项。测试断言这两张表在 `dormant` 段里，并且重跑规格 §9.4 的三条检索命令（测试里用 `git grep` 的等价实现遍历受版本控制的文件），结果的文件集合与登记的一致；有新引用出现时测试失败，提醒重新评估。

**验收**：固定三条。指挥会话做保密扫描，开 PR 5。

---

## PR 6：行业厂商的观察区间

分支：`claude/ontology-p4-6-observed-intervals`。前提：PR 2 已合并（只为时间戳顺序和白名单测试；功能上独立）。

### 任务 16：折叠视图与有效期登记

**文件**

- 新建 `supabase/migrations/<T6>_vendor_observed_intervals.sql`；登记进迁移锁
- 修改 `src/lib/provenance/provenance-map.json`（填 `validity` 段）、`db-types.ts`
- 新建 `src/lib/provenance/observed-intervals.integration.test.ts`

**先核对**：`industry_vendor_classifications`、`industry_vendor_memberships` 的完整列（本计划只从迁移里读到部分列）、它们的运行表及"运行时间"列、运行的状态取值（只有成功完成的运行参与折叠）。结果写进运行手册。

**接口**

```sql
create view public.industry_vendor_observed_intervals_v with (security_invoker = true) as …;
-- 列：subject text（'classification' | 'membership'）, vendor text, key jsonb（该条的业务键）,
--     observed_from timestamptz, observed_to timestamptz（空 = 最新一次运行里仍在）,
--     first_run_id uuid, last_run_id uuid
-- 只授权 service_role。
```

折叠规则：把同一业务键在按时间排序的成功运行序列里连续出现的段合成一行；`observed_from` 是该段第一次运行的时间；`observed_to` 是该段之后第一次没有它的那次运行的时间；中间缺席过再出现的，是两行。视图注释第一句写明"这是我们观察到的区间，不是事实生效的区间"。

**`validity` 段**：三张行业厂商表各一条，写明 `kind: "observed_interval"`（两张）或 `kind: "end_known_start_unknown"`（退市表：终点 `delist_date`，起点未知，不推断），以及延后到其他期的六张表各归哪一期（规格 §8）。

**测试用例**

1. 三次运行里 A 出现在 1、2、3：一行，`observed_to` 为空。
2. B 出现在 1、2，不在 3：一行，`observed_to` = 第 3 次运行的时间。
3. C 出现在 1、3，不在 2：两行。
4. 失败的运行不参与：第 2 次运行失败时，A 仍是一行。
5. 权限与 `security_invoker`。
6. 静态：`validity` 段覆盖规格 §8 的九张表，每张有归属。

**验收**：固定三条，加 `test:db`、`test:migrations`、闸门。指挥会话做保密扫描，开 PR 6。

---

## PR 7：导出脚本与对账入口

分支：`claude/ontology-p4-7-prov-export`。前提：PR 3、PR 4 已合并。

### 任务 17：走链逻辑

**文件**

- 新建 `src/lib/provenance/prov-walk.ts`
- 新建 `src/lib/provenance/prov-walk.integration.test.ts`

**接口**

```ts
import 'server-only';
export type ProvStep = 'value' | 'evidence' | 'retrieval' | 'source';
export interface ProvWalk {
  record: { table: string; key: string };
  steps: Record<ProvStep, { reached: boolean; refs: { table: string; key: string }[]; missing?: string }>;
  availability: { availableAt: string | null; availableDate: string | null; precision: string | null; basis: string | null; assessed: boolean } | null;
  derivedFrom: { table: string; key: string }[];       // 直接输入，只一层
}
export function walkProvenance(db: ServiceClient, table: 'macro_observations' | 'financial_facts', key: string): Promise<ProvWalk>;
export function toProvJson(walk: ProvWalk, sources: Map<string, { code: string; nameEn: string }>): unknown;  // PROV-JSON
```

- 宏观观测：值 → `retrieval_id` 对应的取数 → 原件 → 来源；派生值列出 `derived_from` 的直接输入（只一层，不递归；递归由调用方对每个输入再调一次）。
- 公司事实：值 → `company_fact_evidence` → 来源；取数这一环经事实运行到 `ingest_batches`。
- 只经 `evidence-read.ts`、`availability_unified_v` 和记录本身读取。
- `toProvJson` 只用规格 §11 的四种关系和三种节点类型；键名用 PROV-JSON 的标准键（`entity`、`activity`、`agent`、`wasDerivedFrom`、`wasGeneratedBy`、`used`、`wasAttributedTo`）。

**测试用例**

1. 一条宏观直取观测：四个环节 `reached` 全为真。
2. 一条宏观派生观测：`derivedFrom` 列出直接输入；对每个输入再走，四个环节为真。
3. 一条公司事实：四个环节为真。
4. 走不通的环节与对应文件一致：对每张 `in_unified_view` 的表，凡 `provenance-map.json` 里把走链所需属性登记为 `unimplemented` 的，`walkProvenance` 在该环节给出 `reached: false` 和 `missing`；反之登记为已对应的必须 `reached: true`。测试从对应文件推导期望值，不手写。
5. `toProvJson` 的输出通过一个最小的结构校验（顶层键只在允许的七个之内；每条关系的两端都在节点表里）。

**验收**：固定三条，加 `test:db`、闸门。

### 任务 18：导出脚本

**文件**：新建 `scripts/provenance/export-prov.ts`

**接口**：`node --import tsx scripts/provenance/export-prov.ts <表> <主键>`，向标准输出打印 PROV-JSON。只接受本地库连接（读 `S4_TEST_STATE` 指向的本地库；连接串的主机不是本机时拒绝运行并说明原因）。脚本头注释写明：输出含仅限管理员的来源，不对外。

**测试用例**：对合成数据运行，输出等于 `toProvJson(walkProvenance(...))`；主机不是本机时退出码非零。

**验收**：固定三条。

### 任务 19：PROV 说明列的对比测试（待启用）

**文件**：修改 `src/lib/provenance/conformance.integration.test.ts`

加一条测试：从快照里读 `Source`、`Evidence`、`HasProvenance` 上到 PROV-O 的映射声明；快照里没有声明时 `it.skip`，并在跳过原因里写"等本体来源仓库的任务 S4"；有声明时，断言 `provenance-map.json` 各表的 `prov.role` 与声明一致。再加一条不跳过的测试：当快照里出现声明而本测试仍在跳过分支时失败（防止忘记启用）。

**验收**：固定三条。

### 任务 20：对账入口（开关后）

**文件**

- 新建 `src/lib/provenance/drift-check.ts`
- 新建 `src/lib/provenance/drift-check.test.ts`
- 修改 `docs/runbooks/provenance-catalogue.md`

**接口**

```ts
import 'server-only';
export interface DriftReport { ran: boolean; unresolvedText: number; aliasUnknown: number; audienceMismatch: number; catalogueMismatch: boolean; rows: unknown[] }
export function provenanceDriftEnabled(env?: NodeJS.ProcessEnv): boolean;   // 只有 PROVENANCE_DRIFT_CHECK === '1' 为真
export function runProvenanceDrift(db: ServiceClient): Promise<DriftReport>;
```

- `runProvenanceDrift` 调 `provenance_source_drift(catalogueDigest(buildCatalogue()))`，并在应用层补上库里做不了的那一项：读 `source_audience` 全表，对每一行比较库里的受众与 `SOURCE_CATALOG` 里解析到的来源的受众，不同的计入 `audienceMismatch`。只读。
- 本任务**不把它接进任何现有定时任务**。接入点（哪个同步任务结束后调用、结果写进新鲜度表的哪一行）要改现有的定时任务路由，那些文件由其他线维护；接入作为上线步骤 8 之前的一个单独小 PR，由本体指挥会话与产品指挥会话商定接入点后再写。本任务只交付函数、开关和运行手册里的手工运行方法。
- 开关关闭时 `runProvenanceDrift` 不被任何代码路径调用（静态测试：`src/app/**` 不出现 `runProvenanceDrift`）。

**测试用例**：开关取值（未设、`0`、`true`、`1`）只有 `1` 为真；用内存假客户端断言三类计数的汇总；受众不一致的一例。

**运行手册**在本任务补全：规格 §13.1 的九个步骤逐条写成可执行的命令与预期结果；每步标明谁做、是否需要 owner 本人同意；回滚顺序；各迁移在本地生产规模数据上的实测耗时。

**验收**：固定三条，加 `test:db`、闸门。指挥会话做保密扫描，开 PR 7。

---

## 3. 规格 §15.3 未核实项的去向

| 未核实项 | 在哪个任务解决 |
|---|---|
| 各表行数、实际出现的来源文本种类 | 上线步骤 5（生产只读运行对账函数）；任务 5 第 5 条在本地生产规模数据上先看一次 |
| 三列自由文本的取值种类 | 上线步骤 6 的回填结果与待审清单 |
| 宏观行映射函数是否忽略多余列 | 不解决，本期不依赖（不给宏观表加列） |
| `document_citations`、`broker_report_snippets` 的外键路径 | 任务 7 |
| 证据表的现有索引 | 任务 7、任务 9 |
| 两张许可表是否被整行输出 | 任务 13 |
| `available_date` 在各来源下的来历 | 任务 12，交本体指挥会话定 |
| 差距清单是否穷尽证据表 | 任务 7 第 5 步：对系统目录清点，清单外的表逐张给结论并报本体指挥会话；应进视图的不擅自加 |
| #399 合并时对应文件的最终格式 | 任务 4 开工时核对 |
| 概念入库一期的交点 | §2.3，由本体指挥会话在那一期规格出来后核对 |
| 迁移 `20260904090000` 在生产的实际情况 | 不在本期解决；登记在任务 15 的 `dormant` 段，由 owner 决定是否查 |

## 4. 规格条目与任务的对应

| 规格 | 任务 |
|---|---|
| §5.1 两份清单与规则 | 1、3 |
| §5.2 表 | 4 |
| §5.3 权限 | 4 |
| §5.4 不得成为第二条放行路径 | 2（静态两条）、4（数据库一条，后续任务维护白名单）、9、20 |
| §5.5 对账 | 5、20 |
| §6.1 十四张表归类 | 7 |
| §6.2 对应文件 | 4（`Source`）、7（`Evidence`） |
| §6.3 统一视图与三种用法 | 8、9 |
| §7.1–§7.2 约定、词表、规则表 | 10 |
| §7.3 接上的表 | 10、11、12 |
| §7.4 只登记的表 | 10 |
| §7.5 回放解释与排除计数 | 11 |
| §8 有效期 | 16 |
| §9.1–§9.3 自由文本 | 13、14 |
| §9.4 休眠表 | 15 |
| §10.1 一致性 | 4、8、10、16 |
| §10.2 PROV 对比测试 | 19 |
| §10.3 哈希闸门 | §0 的闸门命令，每个 PR |
| §11 PROV 对齐与导出 | 7（说明列）、17、18 |
| §12 读取路径不变 | 2、9、11 第 9 条、14 第 8、10 条、20 |
| §13.1–§13.2 上线与回滚 | 6、20（运行手册），各迁移任务的回退 |
| §13.4 需要来源仓库做的事 | 不在本仓库实施；S1 完成后的切换是一个后续小 PR（改 `gen-availability-sql.ts` 的数据来源、删 `availability-bases.ts`、改任务 10 的第 2 条测试） |

## 5. 不在本计划内

- 界面（规格 §12 的四项）。
- 认定申报可得日期的依据（任务 12 只出清单）。
- 把对账接进定时任务（任务 20 只交付函数与开关）。
- 把现有事实回放切到新的日期解释规则。
- 删除休眠表。
- 任何生产操作。
