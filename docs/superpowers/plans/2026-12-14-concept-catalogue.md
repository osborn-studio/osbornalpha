# 财务概念入库（本体第三期）实施计划

日期：2026-12-14（第 1 稿）
状态：代答通过，待 owner 确认
规格：`docs/superpowers/specs/2026-12-14-concept-catalogue-design.md`（下称"规格"）

**目标**：在不改变任何页面、接口和现有表的前提下，让财务概念和度量在数据库里各有一本目录，登记 9 张表的度量列与目录的对应，并能每天对账。

**做法**：概念目录由本体快照词表灌入，度量目录作为本地对象由迁移灌入；三方一致性测试（快照、代码常量、库表）保证目录不失真；一个对账函数报告使用方与目录的不一致；读名称、单位、格式的三个入口在开关后面并行两条路径。现有表、列、约束、哈希闸门内的文件一律不动。

**技术栈**：PostgreSQL 17（Supabase 迁移），TypeScript，vitest，现有本地库测试装置 `scripts/s4/local-db.ts`。

---

## 0. 执行约定

与第二期计划（`docs/superpowers/plans/2026-12-13-entity-master-rebuild.md` §0）相同，重复写在这里是因为执行者可能只读本文件：

- **代码由 Codex 写并自己跑验证**，指挥会话不手写代码。每个任务一次 Codex 运行：

  ```bash
  ~/.local/bin/ssd-run codex exec -s workspace-write -c 'model="gpt-6.3-astra"' -c 'model_reasoning_effort="medium"' --skip-git-repo-check -o <输出文件> - < <提示文件>
  ```

  模型被拒时退回 `gpt-6.2-sol`。提示文件写明：本任务一节的全文、规格路径和相关章节号、只许改动的文件、**不许改动的文件**（见下）、必须通过的命令。
- 因此每个任务给出**文件、接口、约束、测试用例、验收命令**，不给实现代码。测试先写：每个任务的第一步是让新测试失败，第二步才是实现。
- Codex 的沙箱不能提交，也连不上数据库。**提交、需要数据库的验证、推送和开 PR 由指挥会话执行**。数据库测试环境：`LC_ALL=C`，检出目录里不能有 `.env.local`，依赖用 `npm ci` 安装。
- 重任务一次只跑一个，都用 `~/.local/bin/ssd-run`。外置盘未挂载就停。机器内存 16 GB，全量数据库测试与其他会话错开。
- `git commit` 单独一条命令执行。
- 每个任务结束时的固定验收：`npm run lint`、`npm run typecheck`、`npm run ontology:verify`、`npx vitest run <本任务的测试文件>`、闸门测试（见下）；涉及数据库的任务另加 `LC_ALL=C npm run test:db`；涉及迁移的任务另加 `LC_ALL=C npm run test:migrations`。
- 迁移版本号段由本体指挥会话分配：第二期及其 PR 3–5 用 `20261228……`，本期用 `20261229……`，第四期用 `20261230……`。本期四个迁移的文件名已在 §1 写定。三期都会改迁移锁文件 `supabase/migrations.lock.json`：每个含迁移的 PR 按仓库现有方式更新锁；合并时冲突按"后合并者重新生成锁"处理，不手工合并锁文件。
- **不许改动的文件**（两类哈希闸门，任何字节改动都会触发）：
  - `src/lib/facts/concepts.ts`、`src/lib/facts/units.ts`、`src/lib/facts/rules.ts`（评测冻结回放的配置哈希）。
  - `src/lib/facts/types.ts`、`classify.ts`、`derive.ts`、`json-numbers.ts`、`src/lib/dq/raw-store.ts`、`src/lib/dq/reconcile/types.ts`、`src/lib/industry/types.ts`、`src/lib/industry/judgment-input.ts`、`src/lib/supabase/database.types.ts`，以及 `src/lib/judgments/methodologies/macro-regime.v2.test.ts` 里闭包清单列出的其他文件（判断方法的公式闭包）。
  - 这些文件可以被新测试**导入**，不可以被编辑；闭包内的文件也不得新增对本期新文件的导入。
- **闸门测试**（每个任务都跑）：

  ```bash
  npx vitest run src/lib/judgments/methodologies/macro-regime.v2.test.ts src/lib/macro/display-registry.hash.test.ts src/lib/judgments/formula-hash.test.ts
  ```

  评测冻结回放的配置哈希由 `evals-facts.integration.test.ts` 检查，随 `test:db` 运行。
- **保密**：本仓库是公开的。任何文件、提交信息、PR 描述里不得出现其他产品的名称、表名、列名或客户信息；本体的来源仓库只称"本体来源仓库"，不得把它的映射文件、结构快照、差距报告的原文搬进来。每个 PR 开之前对 diff 做一次关键词扫描。
- **需要产品指挥会话同意的步骤**：挂接 PR 的内容（改数据质量汇总任务的路由和数据集清单）。
- **需要 owner 本人同意的步骤**（代答不覆盖）：合并进 `main`；迁移在生产库执行；`CONCEPT_CATALOGUE_DRIFT` 设为 `daily`；`CONCEPT_CATALOGUE_READ` 设为 `catalogue`；确认同义关系；放开任何目录行的公开读取；两张待退役表是否删除；本体来源仓库的合并。

## 1. 文件总览

| 路径 | 职责 | PR |
|---|---|---|
| `supabase/migrations/20261229090000_concept_catalogue.sql` | `concepts`、`concept_mappings`：表、约束、权限、种子行 | 1 |
| `scripts/ontology/gen-concept-sql.ts` | 从快照词表和代码里的带条件映射生成种子语句 | 1 |
| `src/lib/ontology/catalogue/types.ts` | 七张新表的手写行类型和枚举 | 1、2 |
| `src/lib/ontology/catalogue/seed.ts` | 种子的纯函数：词表行到概念行、映射行的转换；被生成脚本和测试共用 | 1 |
| `src/lib/ontology/catalogue/seed.test.ts` | 三方一致性的单元测试层（不需要数据库） | 1 |
| `src/lib/ontology/catalogue/concepts.integration.test.ts` | 三方一致性的数据库层、适用条件、权限 | 1 |
| `src/lib/ontology/table-map.json` | 只在 `classes` 下增加 `Concept`、`ConceptMapping` 两项，格式不变 | 1 |
| `src/lib/ontology/catalogue/catalogue-map.json` | 本期自己的对应文件：`local_rows`、`local_objects`、`pending_retirement`、`known_differences` | 1、2 |
| `src/lib/ontology/catalogue/catalogue-map.integration.test.ts` | 读上面这份文件的断言 | 1、2 |
| `supabase/migrations.lock.json` | 迁移锁，每个含迁移的 PR 更新 | 1、2、3、5 |
| `supabase/migrations/20261229100000_measure_catalogue.sql` | 五张度量表：表、约束、权限、种子行 | 2 |
| `src/lib/ontology/catalogue/measure-seed.ts` | 度量、输入、绑定种子的数据定义（一个数据文件，不含逻辑） | 2 |
| `scripts/ontology/gen-measure-sql.ts` | 从数据定义生成种子语句 | 2 |
| `src/lib/ontology/catalogue/measure-seed.test.ts` | 种子与代码常量一致（不需要数据库） | 2 |
| `src/lib/ontology/catalogue/measures.integration.test.ts` | 种子与库里的 CHECK 一致、约束、权限 | 2 |
| `supabase/migrations/20261229110000_concept_catalogue_drift.sql` | 对账函数及其权限 | 3 |
| `src/lib/ontology/catalogue/drift.ts`、`drift.test.ts` | 调用对账函数、按频率跳过、写入新鲜度表 | 3 |
| `src/lib/ontology/catalogue/drift.integration.test.ts` | 对账能发现各类不一致 | 3 |
| `src/app/api/cron/dq-digest/route.ts`、`src/lib/dq/datasets.ts` | 挂接对账入口；登记两个数据集。产品线维护的文件，须产品指挥会话同意 | 挂接 |
| `src/lib/ontology/catalogue/vocab-seed.ts` | 六张本地词表表的数据定义 | 1、2 |
| `src/lib/ontology/catalogue/dq-wiring.ts`、`dq-wiring.test.ts` | 把对账入口和回落告警接到现有的新鲜度写入 | 挂接 |
| `src/lib/ontology/catalogue/read-mode.ts` | 读开关 | 4 |
| `src/lib/ontology/catalogue/read.ts`、`read.test.ts` | 从库里读目录、带时限的进程内缓存、失败回落与告警 | 4 |
| `src/lib/ontology/catalogue/format.ts`、`format.test.ts` | 由口径推出显示格式 | 4 |
| `src/lib/ontology/catalogue/parity.integration.test.ts` | 三个入口新旧路径一致 | 4 |
| 三个入口的使用方文件（任务 8–10 各自列出） | 增加新读取路径 | 4 |
| `supabase/migrations/20261229120000_measure_relations_seed.sql` | 经确认的同义关系行 | 5 |
| `docs/runbooks/concept-catalogue.md` | 运行手册：回退 SQL、对账、上线步骤、测量记录 | 1 起 |
| `scripts/ci/research-checks.ts` | 把新的集成测试加入不得跳过的清单 | 1、2、3、4 |

`src/lib/ontology/catalogue/` 是本期全部新代码的目录。它可以导入哈希闸门内的文件，反过来不行。

## 2. 顺序与依赖

### 2.1 本期内部

**PR 1 在第二期 PR 2（#399）合并进 `main` 之后才开工。** 例外只有任务 1（纯函数和单元测试，不碰 #399 引入的任何文件），它可以提前做，但不提前开 PR。

| PR | 依赖 | 原因 |
|---|---|---|
| 1 | #399 已合并 | 见 2.2 |
| 2 | PR 1 已合并 | `measure_inputs` 引用 `concepts` |
| 3 | PR 2 已合并 | 对账读绑定表 |
| 4 | PR 2 已合并 | 新路径读 `measures`；不依赖 PR 3 |
| 挂接 | PR 3、PR 4 已合并；产品指挥会话同意 | 接的是 PR 3 的入口，登记的是 PR 3、PR 4 的数据集 |
| 5 | PR 2 已合并；owner 确认附录 A | 只写数据 |

PR 2–4 之间：

- **PR 2 必须在 PR 3、PR 4 之前合并**，两者都读它建的表。
- **PR 3 与 PR 4 可并行**：PR 3 是一个迁移加 `drift*` 文件，PR 4 没有迁移、只有 `read*`、`format*`、`metric-text*` 和三个入口的调用点。共享的只有 `scripts/ci/research-checks.ts`（各追加一行）和运行手册（各加一节），靠变基解决。
- **可以提前写、不能提前合并的任务**：任务 4（度量种子的数据文件和单元测试，只需要 `CONCEPT_IDS`）可以与 PR 1 同时进行；任务 8（读开关、格式推导，纯函数）可以与 PR 2 同时进行。它们各自归属的 PR 仍按上表的顺序开出。
- 不做堆叠 PR：每个 PR 都以 `main` 为基。堆叠的 PR 在平台上合并会落到基分支而不是 `main`。
- PR 5 与 PR 3、PR 4、挂接 PR 无先后关系。
- 打开两个开关都排在挂接 PR 合并之后。

并行只指写代码。重验证（全量数据库测试、迁移演练）一次只跑一个。

### 2.2 与第二期（主体主数据重建）PR 3–5

| 第二期 PR | 与本期的关系 | 结论 |
|---|---|---|
| PR 2（#399，未合并） | 本期 PR 1 要往 `src/lib/ontology/table-map.json` 加两个类（第二期的一致性测试自动覆盖它们），要仿照 `scripts/ontology/gen-vocab-sql.ts`，要在 `scripts/ci/research-checks.ts` 的清单里追加。这些文件目前只在 #399 的分支上 | **必须等** #399 合并。此前只能做任务 1（不碰这些文件的纯函数和单元测试） |
| PR 3（历史回填脚本） | 无共享文件，无共享表 | 可并行 |
| PR 4（三个读取入口） | 无共享文件。它的读开关是 `ENTITY_MASTER_READ`，本期是 `CONCEPT_CATALOGUE_READ`，两个开关独立 | 可并行 |
| PR 5（用户侧外键列） | 它给 `financial_history`、`stock_signals` 等表加 `listing_id` 列。本期不改这些表，只在自己的对应文件里登记前两张为待退役 | 可并行，没有共享文件 |

共同的约束：

- 迁移版本号：按 §0 的号段，三期互不交叠；两边的迁移互不依赖，合并先后不影响重放顺序的正确性。
- 三期都会追加的文件只有 `scripts/ci/research-checks.ts`、`supabase/migrations.lock.json`，以及 `table-map.json` 的 `classes` 一节（本期加两项，第四期加一项）。前者靠变基解决，锁文件由后合并者重新生成。其余登记都在各期自己的文件里，不会互相冲突。
- 机器一次只跑一个重任务：全量数据库测试与第二期会话错开。
- 第二期的 `local_schemes` 清单留在 `table-map.json` 里，本期不动它。

### 2.3 与第四期（出处与数据源目录）

- **同一种本地行过渡机制**（规格 §8.3）。库表不设"来自快照还是本地"的列；本地行只登记在各期自己对应文件的本地清单里；来源仓库收录后的切换是同样的四步：引入新快照，生成脚本改为从快照读，一致性测试改为断言与快照相同，删除本地清单，表名和取值不变。两期各自在自己的测试文件里实现断言，不共用代码，也就没有先后依赖。
- **来源代码**。本期在 `concept_mappings.vendor`、`measures.source` 里存来源代码的文本，取值与 `source_audience.source` 相同，不加外键；对账的 `unknown_source` 类别检查它们存在。第四期建立来源表 `sources`（及别名表）后，把这两列改为引用它是第四期合并之后的一个独立迁移，用当时可用的号段。
- **先后**：两期互不阻塞，没有共享的表；共享的文件见 §2.2 的共同约束。
- 若第四期改变 `source_audience` 的表名或键，本期 PR 3 的对账函数需要跟着改一处，这一点写进第四期的依赖清单。

### 2.4 与本体来源仓库

规格 §14 的八条任务都不阻塞本期。来源仓库每完成一条，本仓库的后续动作是一个独立的小 PR（规格 §14 最后一列），不属于本计划的五个 PR。

---

## PR 1：概念目录

一个迁移文件加测试。分三个任务，各自提交。

### 任务 1：种子的纯函数与三方一致性的单元测试层

**文件**：新建 `src/lib/ontology/catalogue/types.ts`、`seed.ts`、`seed.test.ts`、`vocab-seed.ts`。

**接口**（`seed.ts`，都是纯函数，不读文件系统以外的东西）：

- `conceptRows(vocab) → ConceptRow[]`：快照词表的每一项变成一行。`unit_kind` 到 `data_type` 的对应写死为 `money→monetary`、`per_share→per_share`、`shares→shares`，遇到其他取值抛错。`balance`、`definition` 为空。
- `coreMappingRows(vocab, mappingVersion) → MappingRow[]`：按规格 §5.3 的表生成普适映射。us-gaap 和 ifrs-full 的元素按词表里的顺序给 `priority`（从 1 起）。供应商字段：单字段写成 `接口.字段`，`vendor` 取词表里供应商键名对应的来源代码；求和的写一行，`derivation = 'sum'`，`components` 为各字段，`element` 为各字段用加号连接的稳定标签。`match`、`match_basis` 按规格 §5.3 的填法表。us-gaap 与 ifrs-full 的行 `served_publicly = true`，供应商行为 `false`。
- `localMappingRows(mappingVersion) → MappingRow[]`：银行营收的本地行。元素取自 `src/lib/facts/bank-revenue.ts` 的导出常量（导入，不复制字符串）；`applies_when` 的行业代码集合在本文件里列出，由测试与 `bankKind()` 核对。净额元素行 `derivation = 'element'`；推算行 `derivation = 'sum'`、`is_derived_value = true`、`priority` 排在净额元素之后。
- `types.ts` 导出 `ConceptRow`、`MappingRow` 及各枚举的字面量联合类型。枚举取值不手写第二份：测试断言它们等于快照 `fin.schema.json` 里的枚举。
- `vocab-seed.ts` 是数据文件，导出本地词表表的行（规格 §5.4）。本任务只放 `MAPPING_MATCH_BASES` 四行，每行带中英文名称和说明；任务 4 再加五张度量词表的行。

**开工前先核实**（规格 §15 的未核实项）：读 EDGAR 适配器里调用银行营收覆盖的代码，确定银行控股公司类别的完整适用条件。若除行业代码外还有别的条件（例如要求申报了净利息收入），`applies_when` 增加对应的结构化键（如 `requires_elements`），并在 PR 描述里写明。

**测试用例**（`seed.test.ts`）：

1. 三方第一档：`conceptRows(快照词表)` 的代码集合等于 `CONCEPT_IDS`；逐个概念，报表、期间类型、计量形式与 `FACT_CONCEPTS` 相同（计量形式经固定对应）。
2. 三方第一档：`coreMappingRows` 按概念和分类标准分组后的元素序列，等于 `FACT_CONCEPTS` 里对应的 us-gaap、ifrs-full 列表（含顺序）；供应商行与代码里的字段或求和项相同。
3. 填法：每个概念每个分类标准下只有第一顺位是 `exact`；求和行的 `match` 为空且 `match_basis = 'derived_sum'`；没有任何一行的 `match_basis` 为 `reviewed`。
4. 第二档：`localMappingRows` 的元素集合等于 `BANK_TAGS`；对 `applies_when.sic_in` 的每个代码，`bankKind()` 返回与 `issuer_kind` 对应的类别；集合之外抽几个行业代码，`bankKind()` 返回空。
5. 推算行与直接取元素的行分开：`is_derived_value` 为真的行都是 `derivation = 'sum'`，且都出自 `localMappingRows`。
6. 版本：行上的 `mapping_version` 等于代码的 `MAPPING_VERSION`；快照词表的版本标签与它不同这一事实，只有在本期对应文件的 `known_differences` 里登记时才允许（任务 2 加上这个文件后本条才完整；本任务先断言两者当前的取值）。
7. 反例：把词表的一项改掉报表组后传入，第 1 条的比较函数返回不一致。
8. 枚举：`types.ts` 的每个枚举等于快照 JSON Schema 里的同名枚举。

**验收**：固定验收命令（本任务不涉及数据库）。

- [ ] 1.1 Codex：写 `seed.test.ts` 和空的 `seed.ts`、`types.ts`，确认测试因函数未实现而失败
- [ ] 1.2 Codex：实现三个函数，测试通过；跑闸门测试
- [ ] 1.3 提交

### 任务 2：迁移、对应文件、三方一致性的数据库层

**前置**：第二期 PR 2（#399）已合并进 `main`，本分支已变基。

**文件**：新建 `supabase/migrations/20261229090000_concept_catalogue.sql`、`scripts/ontology/gen-concept-sql.ts`、`src/lib/ontology/catalogue/concepts.integration.test.ts`、`src/lib/ontology/catalogue/catalogue-map.json`、`src/lib/ontology/catalogue/catalogue-map.integration.test.ts`；修改 `src/lib/ontology/table-map.json`（只加两个类）、`scripts/ci/research-checks.ts`、`supabase/migrations.lock.json`。不改第二期的 `conformance.integration.test.ts`。

**表**（列和约束按规格 §5.2、§5.3）：

- `concepts`：主键 `code`；`statement`、`period_type`、`data_type`、`balance` 用 CHECK，取值与快照枚举相同。
- `mapping_match_bases`：词表表，列 `code`（主键）、`name_zh`、`name_en`、`description`，四行，只对服务角色可读写。行由 `vocab-seed.ts` 的数据定义生成。
- `concept_mappings`：外键 `concept`；`taxonomy`、`match` 用 CHECK，取值与快照枚举相同；`match_basis` 是指向 `mapping_match_bases(code)` 的外键，**不用 CHECK**；`derivation` CHECK `('element','sum')`（结构性取值，规格 §5.4 说明了理由）；`vendor` 在 `taxonomy = 'vendor'` 时非空、否则为空（CHECK）；`components` 在 `derivation = 'sum'` 时非空且至少两项、否则为空（CHECK）；`applies_key` 非空默认空串，`applies_when` 与它同空同非空（CHECK）；唯一索引 `(concept, taxonomy, coalesce(vendor,''), element, applies_key)`；索引 `(concept)`。
- 权限：两张表开启行级安全；先 `revoke all ... from public, anon, authenticated, service_role`；`concepts` 对匿名和登录角色只读全部行；`concept_mappings` 对匿名和登录角色只读 `served_publicly` 为真的行；服务角色可读写。写法沿用第二期迁移里 `identifiers` 的策略。
- 种子：`gen-concept-sql.ts` 调用任务 1 的三个函数，把结果打印成 insert 语句，直接写在迁移里，带 `on conflict do nothing` 以便重放。脚本不在迁移时运行。
- 迁移可重放：`create table if not exists`、先删后建策略。

**`table-map.json`**（只加两项，格式不变）：

- `classes.Concept`：`table: "concepts"`，属性一一对应；`local_columns` 为 `notes`、`created_at`、`updated_at`。
- `classes.ConceptMapping`：`table: "concept_mappings"`；`local_columns` 为 `derivation`、`components`、`is_derived_value`、`applies_key`、`applies_when`、`match_basis`、`served_publicly`、`created_at`、`updated_at`。
- 第二期的一致性测试对 `classes` 下的每一项都执行六条断言，所以新增的两项自动被覆盖，不需要改那个测试文件。若第二期测试里"词表行与快照相符"一条是按表名写死的，则本期的对应断言放在 `concepts.integration.test.ts` 里（下面的用例 1、2 已经覆盖）。

**`catalogue-map.json`**（本期自己的对应文件）：

- `format: 1`。
- `local_rows.concept_mappings`：银行营收的各行，键是 `(concept, taxonomy, element, applies_key)`，每行带先行登记的原因和对应的来源仓库任务编号（规格 §14 第 2 条）。
- `known_differences`：一条，快照概念词表的版本标签落后于代码，原因和对应的来源仓库任务编号（规格 §14 第 1 条）。
- `pending_retirement`：`financial_history`、`stock_signals`，各带核实日期 `2026-12-14`、规格 §2.4 的引用、"是否删除由 owner 决定；第二期 PR 5 计划为其增加一列"。
- `local_objects`：本任务登记 `mapping_match_bases`，其余由任务 5 填。

**`catalogue-map.integration.test.ts`**：

- 本地行：`concept_mappings` 里不在 `local_rows` 清单中的行，与 `coreMappingRows(快照词表)` 完全相同；清单里的每一行在库里存在，并且不在快照词表里（否则失败，提示"已被核心收录，按规格 §8.3 的四步切换"）。
- `pending_retirement` 里的表在库里存在。
- `known_differences` 里的每一条在测试运行时确实仍然成立（差异消失后必须从清单删除，否则失败）。
- 反例：在测试里往清单加一个快照词表里已有的键，断言失败并带上述提示。

**测试用例**（`concepts.integration.test.ts`）：

1. 迁移后的库里 `concepts` 35 行，逐行等于 `conceptRows(快照词表)`。
2. `concept_mappings` 的行集合等于 `coreMappingRows` 与 `localMappingRows` 的并集。
3. 迁移文件里的种子语句等于 `gen-concept-sql.ts` 的当前输出（防止手改迁移）。
4. 约束：`match_basis` 取词表表之外的值被拒绝；在测试事务里往 `mapping_match_bases` 插一行后，该取值立即可用（证明增补不改约束）；插入 `taxonomy = 'vendor'` 而 `vendor` 为空的行被拒绝；插入 `derivation = 'sum'` 而 `components` 为空的行被拒绝；重复的唯一键被拒绝；`data_type` 取值在枚举之外被拒绝。
5. 权限：匿名角色读 `concepts` 得到 35 行；读 `concept_mappings` 得不到任何供应商行，得到全部 us-gaap 和 ifrs-full 行；匿名和登录角色不能写；服务角色读得到全部。
6. 反例：在测试事务里改一行概念的 `statement`，三方比较报不一致。

**验收**：固定验收命令加 `test:db`、`test:migrations`。

- [ ] 2.1 Codex：写数据库测试和两份对应文件，确认因表不存在而失败
- [ ] 2.2 Codex：写生成脚本和迁移；跑不需要数据库的验收和闸门测试
- [ ] 2.3 指挥会话跑 `test:db`、`test:migrations`，失败则把输出交回 Codex 修
- [ ] 2.4 提交

### 任务 3：回退脚本、运行手册、开 PR 1

**文件**：新建 `docs/runbooks/concept-catalogue.md`；修改 `scripts/ci/migration-rehearsal.ts`（第二期在其中加了"回退再重放"的演练步骤，本迁移的回退 SQL 按同一方式登记）。

**内容**：

- 运行手册：本迁移的回退 SQL（删 `concept_mappings`、`concepts`）；重新生成种子的步骤；来源仓库收录本地行后的切换步骤（规格 §8.3）；上线步骤和上线后验收（规格 §18 末段）；写明哪些步骤须 owner 同意。
- 迁移演练里执行一次回退再重放。

**验收**：固定验收命令加 `test:migrations`；对 diff 做保密关键词扫描。

- [ ] 3.1 Codex：写运行手册和回退登记
- [ ] 3.2 指挥会话跑 `test:migrations`
- [ ] 3.3 提交，推送，开 PR 1。PR 描述写明：只新增两张没有读取方的表；须 owner 同意的步骤；任务 1 核实的银行控股公司适用条件
- [ ] 3.4 等 owner 同意后合并；生产库执行迁移另行征得同意

---

## PR 2：度量目录与绑定

### 任务 4：度量种子的数据定义与一致性测试

**文件**：新建 `src/lib/ontology/catalogue/measure-seed.ts`、`measure-seed.test.ts`；修改 `types.ts`、`vocab-seed.ts`（加五张度量词表的行：来源、单位类别、期间口径、公式形态、输入角色，取值见规格 §5.4）。

**`measure-seed.ts`** 是一个数据文件，导出四个常量数组，不含逻辑：

- `NAMESPACES`：规格 §6.1 的七行，含 `served_publicly`。
- `MEASURES`：每个度量一项，字段与规格 §6.2 的列相同。
- `MEASURE_INPUTS`：规格 §6.3。
- `BINDINGS`：规格 §6.4 的表。

各命名空间的内容和口径的取法：

| 命名空间 | 度量 | 口径字段的依据 |
|---|---|---|
| `company` | 19 个，键等于 `metricNames('US')` 与 `metricNames('CN')` 的并集 | 读 `src/lib/facts/derive.ts` 的公式；名称、说明、输入、口径代码取自 `src/lib/company/metric-catalog.ts`。`formula_ref` 指向 `derive.ts` 里的对应位置，`formula_version` 取 `FORMULA_VERSION` |
| `industry` | 8 个，键等于 `industry_metrics.metric` 的 CHECK | 读 `src/lib/industry/aggregate.ts`、`aggregate-us.ts`、`method.ts`、`method-us.ts`。`formula_kind` 用 `member_sum`、`member_ratio`、`count`；输入的 `basis` 取 `cn`、`us` |
| `vendor.gildata` | 12 个，键等于 `industry_vendor_observations.metric` 的 CHECK | 读 `src/lib/vendor/gildata/parse-financials.ts` 里每个度量的期间和单位。`origin_kind = 'vendor'`，`formula_kind = 'passthrough'`；百分数的 `is_percent = true`；万元的 `scale = '10000'`。分子分母不知道，不建输入行。名称用本库自己的叫法，不抄供应商的字段名 |
| `vendor.tushare` | 5 个，键等于 `industry_official_valuations.metric` 的 CHECK | 表没有单位列，文档写"保留来源的原生单位"：`scale` 为空，市值两项的 `unit_kind` 为 `monetary`，倍数两项为 `multiple`，收盘为 `price`。`status = 'disabled'` |
| `market` | 8 个：`security_close`、`security_total_share`、`security_free_share`、`security_market_cap`、`industry_pe_ttm`、`industry_pe_static`、`industry_pb`、`industry_market_cap` | 前三个是供应商给的值（`origin_kind = 'vendor'`，来源取 `security_marks.source` 的取值）；`security_market_cap` 是自算（收盘价乘总股本，`formula_ref` 指向建表迁移里的生成列）；后四个 `status = 'disabled'`，口径读 `src/lib/industry/VALUATION-PREPARATION.md` 和估值函数所在的迁移，读不出的字段标 `unknown` 并令 `definition_status = 'unknown'` |
| `scoring` | 6 个：`forward_5d_pct`、`forward_20d_pct`、`forward_60d_pct`、`hit`、`score`、`calibration_bucket` | 读 `src/lib/scoring/forward.ts`。`period_basis = 'forward_window'`（`hit` 的窗口是 5 个交易日）；`calibration_bucket` 的 `unit_kind = 'text'` |
| `broker_report` | 18 个，键等于 `broker_report_fields.field` 的 CHECK | `origin_kind = 'extracted'`，`formula_kind = 'extracted'`；数值字段的单位读 `value_unit` 的 CHECK 和 `src/lib/broker-research/extract/typed.ts` 的百分数字段清单；身份、日期、标题字段的 `unit_kind` 为 `text` 或 `date` |

硬性规则：

- 口径字段只填读代码或来源文档能确定的。确定不了的填 `unknown`，`definition_status = 'unknown'`，不猜。每个 `unknown` 在 PR 描述里列出。
- `served_publicly`：`company`、`industry`、`scoring` 的度量为真，其余为假（规格 §9.2）。
- `financial_history`、`stock_signals` 不出现在 `BINDINGS` 里。
- 不建任何同义关系。

**测试用例**（`measure-seed.test.ts`，不需要数据库；可以导入闸门内的文件）：

1. `company` 的键集合等于 `metricNames('US') ∪ metricNames('CN')`。
2. 对 `METRIC_CATALOG` 的每一项：`MEASURES` 里对应度量的中英文名称、说明相同；单位类别相符（文字目录的 `ratio`、`money` 分别对应 `ratio`、`monetary`）；`MEASURE_INPUTS` 按市场汇总的输入概念集合与文字目录的 `inputs` 相同；口径代码与 `basisByMarket` 相同。
3. `MEASURE_INPUTS` 里每个 `input_concept` 在 `CONCEPT_IDS` 里，每个 `input_measure` 在 `MEASURES` 里；每行恰有一个输入。
4. `company.gross_margin` 的输入行等于规格 §6.3 的例表。
5. `vendor.gildata` 的键集合等于 `parse-financials.ts` 导出清单的键集合；每个度量的期间口径、是否百分数、倍数与该清单一致。
6. `industry` 的键集合等于 `AGG_METRICS` 与美股清单的并集加 `member_count`。
7. 每个度量的 `code` 以它的命名空间加点号开头；命名空间都在 `NAMESPACES` 里。
8. 约束的镜像：`definition_status = 'specified'` 的度量没有 `unknown` 字段；`origin_kind = 'own'` 的度量 `formula_ref` 非空，且所指的文件存在。
9. 公开规则：`served_publicly` 为真的度量，其命名空间也为真，且 `origin_kind` 不是 `vendor`；代码以 `vendor.` 开头的度量一律为假。
10. 每个 `status = 'active'` 的度量至少有一条绑定。
11. `MEASURES`、`MEASURE_INPUTS` 里用到的来源、单位类别、期间口径、公式形态、输入角色，都在 `vocab-seed.ts` 对应的词表行里；词表里没有任何一行是没被用到又没写说明的。

**验收**：固定验收命令。

- [ ] 4.1 Codex：写测试和空的数据文件，确认失败
- [ ] 4.2 Codex：填数据文件，测试通过；把所有标为 `unknown` 的字段列成清单输出
- [ ] 4.3 指挥会话过目 `unknown` 清单和 `vendor.*` 的名称（不得出现供应商原始字段名）
- [ ] 4.4 提交

### 任务 5：度量表的迁移

**文件**：新建 `supabase/migrations/20261229100000_measure_catalogue.sql`、`scripts/ontology/gen-measure-sql.ts`、`src/lib/ontology/catalogue/measures.integration.test.ts`；修改 `src/lib/ontology/catalogue/catalogue-map.json`、`catalogue-map.integration.test.ts`、`scripts/ci/research-checks.ts`、`supabase/migrations.lock.json`、`docs/runbooks/concept-catalogue.md`。不改 `table-map.json`。

**表**（列和约束按规格 §6.1–§6.5）：

- `measure_namespaces`：主键 `code`。
- 五张词表表：`measure_origin_kinds`、`measure_unit_kinds`、`measure_period_bases`、`measure_formula_kinds`、`measure_input_roles`。列都是 `code`（主键）、`name_zh`、`name_en`、`description`，只对服务角色可读写。取值见规格 §5.4，行由 `vocab-seed.ts` 的数据定义生成。
- `measures`：主键 `code`；外键 `namespace`；CHECK `code like namespace || '.%'`；`origin_kind`、`unit_kind`、`period_basis`、`formula_kind` 各是指向对应词表表的外键，**不用 CHECK**；`definition_status`、`status` 用 CHECK（结构性取值，规格 §5.4）；规格 §6.2 的两条跨列约束；`source` 在 `origin_kind = 'vendor'` 时非空。
- `measure_inputs`：外键 `measure`、`input_concept`、`input_measure`；CHECK 恰有一个输入非空；`role` 是指向 `measure_input_roles(code)` 的外键；唯一索引 `(measure, basis, alternative, role, position)`。
- `measure_bindings`：`binding_kind`、`status` 用 CHECK（结构性取值，规格 §5.4）；`key_value` 在 `key_value` 形态时非空；`measure` 在 `concept_domain` 形态时为空、否则非空；唯一索引 `(table_name, column_name, coalesce(key_value,''))`。
- `measure_relations`：外键；CHECK 恰有一个目标非空；`match` 的 CHECK；`evidence`、`reviewed_by`、`reviewed_on` 非空；`status` CHECK `('confirmed','withdrawn')`。**不写入任何行**。
- 权限：五张表开启行级安全，先全部收回。`measure_namespaces`、`measures` 对匿名和登录角色只读 `served_publicly` 为真的行；`measure_inputs` 只读所属度量公开的行；`measure_bindings`、`measure_relations` 对匿名和登录角色不可读。服务角色可读写。
- 种子：`gen-measure-sql.ts` 从任务 4 的数据文件生成 insert 语句写进迁移。

**`catalogue-map.json`**：填 `local_objects`，列出五张度量表和五张词表表，原因为"本体暂无度量定义类，见规格 §14 第 3 条"。

**`catalogue-map.integration.test.ts` 的扩展**：`local_objects` 里的表在库里存在；快照的 JSON Schema 里没有与之对应的类（来源仓库补类后本条失败，提示改为由快照灌入）。

**测试用例**（`measures.integration.test.ts`）：

1. 库里四张种子表和五张词表表的行集合等于数据文件；迁移里的种子语句等于生成脚本的当前输出。
2. 对每个带 CHECK 的键列（`industry_metrics.metric`、`industry_vendor_observations.metric`、`industry_official_valuations.metric`、`industry_valuations.metric`、`broker_report_fields.field`）：从系统目录读出 CHECK 的取值集合，等于该列 `key_value` 绑定的集合。
3. 每条 `wide_column` 绑定指向的表和列在库里存在。
4. 约束：`unit_kind`、`period_basis`、`formula_kind`、`origin_kind`、`role` 取词表表之外的值被拒绝；往词表表插一行后该取值立即可用；词表表里的保留取值 `unknown` 存在；留 CHECK 的各列，CHECK 的取值等于 `types.ts` 里的字面量联合；度量代码不以命名空间开头被拒绝；`definition_status = 'specified'` 而带 `unknown` 字段被拒绝；输入行两个输入都填或都不填被拒绝；`measure_relations` 缺核对人或日期被拒绝。
5. 权限：匿名角色读 `measures` 只得到 `company.*`、`industry.*`、`scoring.*`；读不到任何 `vendor.*`、`market.*`、`broker_report.*`；读 `measure_namespaces` 只得到三行；读 `measure_bindings`、`measure_relations` 得到零行；匿名和登录角色不能写。
6. `measure_relations` 迁移后为空。

**验收**：固定验收命令加 `test:db`、`test:migrations`（含回退再重放）；保密关键词扫描。

- [ ] 5.1 Codex：写数据库测试，确认因表不存在而失败
- [ ] 5.2 Codex：写生成脚本、迁移、运行手册里的回退 SQL
- [ ] 5.3 指挥会话跑 `test:db`、`test:migrations`
- [ ] 5.4 提交，推送，开 PR 2。PR 描述列出全部 `unknown` 字段和 `disabled` 的度量
- [ ] 5.5 等 owner 同意后合并；生产库执行迁移另行征得同意

---

## PR 3：对账

### 任务 6：对账函数

**文件**：新建 `supabase/migrations/20261229110000_concept_catalogue_drift.sql`、`src/lib/ontology/catalogue/drift.integration.test.ts`；修改 `scripts/ci/research-checks.ts`、`supabase/migrations.lock.json`、`docs/runbooks/concept-catalogue.md`。

**接口**：`concept_catalogue_drift(p_scan_large boolean default false) returns table(category text, key text, detail jsonb)`，以及 `concept_catalogue_drift_summary(p_scan_large boolean default false) returns jsonb`（各类别的计数）。`language sql`（或 `plpgsql`）、`stable`、`security definer`、`set search_path = ''`。

**类别**（规格 §7）：

- 不扫大表的四类：`dangling_binding`（对照 `information_schema.columns`）、`check_mismatch`（从 `pg_constraint` 解析键列的 CHECK 取值，与绑定集合双向比较）、`unbound_measure`、`unknown_source`（`concept_mappings.vendor`、`measures.source` 不在 `source_audience` 里）。
- 扫大表的三类，只在 `p_scan_large` 为真时执行：`unknown_key`（`financial_metrics.metric` 的去重取值不在绑定里）、`unknown_basis`（`financial_metrics` 的去重（度量，口径）组合不在 `measure_inputs` 里；没有输入行的度量不查）、`unknown_concept`（每条 `concept_domain` 绑定的列的去重非空取值不在 `concepts` 里；表名和列名来自绑定表，用 `format('%I')` 拼接）。
- 函数只读，不写任何表，不取任何显式锁。

**权限**：两个函数先从 `public`、`anon`、`authenticated` 收回执行权限，只授予 `service_role`。把它们加入第二期的"函数执行权限"目录断言所用的清单。

**测试用例**：

1. 迁移后的本地库，两种参数下结果都为空。
2. 往 `financial_metrics` 写一行目录外的度量代码：不扫大表时结果为空，扫大表时 `unknown_key` 报出该代码。
3. 往 `financial_facts` 写一行目录外的概念（经测试装置的直写入口）：`unknown_concept` 报出。
4. 写一行已登记度量但口径代码未登记的 `financial_metrics`：`unknown_basis` 报出。
5. 在测试事务里删掉 `industry_metrics.metric` 的一条绑定：`check_mismatch` 报出该取值；再加一条 CHECK 里没有的绑定：`check_mismatch` 报出另一个方向。
6. 插入一条指向不存在的列的绑定：`dangling_binding` 报出。
7. 把一个度量的 `source` 改成不存在的来源代码：`unknown_source` 报出。
8. 匿名和登录角色调用两个函数都被拒绝；服务角色可以调用。
9. `summary` 的计数等于明细按类别分组的行数。

**测量**（规格 §15 未核实项）：指挥会话在本地库用生产规模的数据量（第二期演练用的只读导出方式）执行 `concept_catalogue_drift(true)` 并用 `explain (analyze, buffers)` 记录耗时，写进运行手册。若超过 30 秒，在 PR 描述里写明并把大表扫描拆成按表分别调用，不加索引。

**验收**：固定验收命令加 `test:db`、`test:migrations`。

- [ ] 6.1 Codex：写测试，确认因函数不存在而失败
- [ ] 6.2 Codex：写迁移和回退 SQL
- [ ] 6.3 指挥会话跑 `test:db`、`test:migrations`，做测量并写进运行手册
- [ ] 6.4 提交

### 任务 7：对账的服务端入口（不含挂接）

**文件**：新建 `src/lib/ontology/catalogue/drift.ts`、`drift.test.ts`。**不改** `src/app/api/cron/dq-digest/route.ts` 和 `src/lib/dq/datasets.ts`——它们是产品线（评测与数据质量）维护的文件，挂接在单独的 PR 里做（任务 13）。

**接口**（`drift.ts`）：

- `driftMode(env) → 'off' | 'daily'`：读 `CONCEPT_CATALOGUE_DRIFT`，缺省或取值非法都是 `off`。
- `runCatalogueDrift(deps, now) → {ran: boolean, ok: boolean, counts: Record<string, number>}`。`deps` 是注入的三个函数：读上次检查时间、调用 `concept_catalogue_drift_summary(true)`、记录一次检查结果。`off` 时直接返回 `ran: false`，三个函数一个都不调用；上次检查距 `now` 不足 20 小时返回 `ran: false`；否则调用汇总函数并记录结果（计数全为零记为正常，否则记为错误并带计数）。函数自己捕获异常并记为一次失败的尝试，不向调用方抛出。
- 数据集名常量 `CATALOGUE_DRIFT_DATASET = 'concept_catalogue.drift'` 定义在本文件里。把 `deps` 接到真实的新鲜度表写入、并在数据质量的数据集清单里登记这个名字，都在任务 13。
- 本 PR 合并后，这个入口没有任何调用方。

**测试用例**（`drift.test.ts`，用内存实现的依赖）：

1. 开关缺省：三个注入函数都不被调用。
2. 开关 `daily`、无上次记录：调用一次汇总函数，记录正常状态。
3. 上次检查在 19 小时前：跳过；21 小时前：执行。
4. 计数非零：记录错误状态，细节里有各类别计数。
5. 汇总函数抛错：返回 `ok: false`，记一次失败尝试，不抛出。
6. 仓库里没有任何文件导入 `runCatalogueDrift`（除测试外）——用一条检索断言证明本 PR 不改变线上行为。

**验收**：固定验收命令。

- [ ] 7.1 Codex：写测试，确认失败
- [ ] 7.2 Codex：实现
- [ ] 7.3 提交，推送，开 PR 3。PR 描述写明：只有函数和入口，没有调用方；测量结果；挂接是另一个 PR，须产品指挥会话同意；上线前须确认 `source_audience` 已在生产库（规格 §15）
- [ ] 7.4 等 owner 同意后合并

---

## PR 4：读取切换

不含迁移。三个入口各一个任务，前面一个公共任务。

### 任务 8：读开关、目录读取、格式推导

**文件**：新建 `src/lib/ontology/catalogue/read-mode.ts`、`read.ts`、`read.test.ts`、`format.ts`、`format.test.ts`。

**接口**：

- `catalogueReadMode(env) → 'legacy' | 'catalogue'`：读 `CONCEPT_CATALOGUE_READ`，缺省或非法取值都是 `legacy`。
- `loadCatalogue(client, now) → Promise<Catalogue | null>`：一次读出 `concepts`、公开的 `measures` 及其 `measure_inputs`。使用服务端的只读客户端；返回的结构只含名称、口径字段和输入，不含绑定和关系。缓存规则（规格 §11）：
  - 读取成功的结果在进程内缓存 10 分钟。目录只随迁移变化，但迁移执行不一定伴随重新部署，所以不缓存到进程结束。
  - 读取失败（抛错、超时、读到空的 `concepts`）返回 `null`，不缓存失败本身；60 秒内不再重试，其间直接返回 `null`。读取超时上限 2 秒。
  - 缓存过期时只有一个请求去读，其他并发调用继续拿旧缓存（没有旧缓存则拿 `null`），不排队等待。
  - 返回 `null` 时调用方必须走旧路径，不得自行放宽。
- `reportFallback(deps, reason, now)`：每次回落记一条日志；每个进程每 10 分钟至多调用一次注入的 `recordAttempt`，把回落作为一次失败的尝试记到数据集 `CATALOGUE_READ_DATASET = 'concept_catalogue.read'`。调用不等待结果，失败被吞掉。把 `recordAttempt` 接到真实的新鲜度表写入并登记数据集在任务 13；在那之前注入的是空实现，只有日志。
- `formatFor(measure, unit) → ValueFormat`：由 `unit_kind`、`is_percent`、`formula_kind` 和值的币种推出显示格式（规格 §11）。`ValueFormat` 的形状取自 `src/lib/industry/display.ts` 现有的导出类型（导入类型，不改那个文件的现有导出）。

**测试用例**：

1. 开关的三种输入（缺省、`catalogue`、乱写）。
2. `loadCatalogue`：正常读取；10 分钟内第二次调用不查库；过期后重查；查库抛错、超时、读到空表都返回 `null`；失败后 60 秒内不重试，之后重试；过期瞬间的两个并发调用只触发一次查库，另一个拿到旧缓存。
3. `reportFallback`：每次都记日志；10 分钟内多次回落只调用一次 `recordAttempt`；`recordAttempt` 抛错不影响调用方。
4. `formatFor`：比率且非百分数存储 → 百分比格式；`growth` → 带正负号的百分比；金额在人民币和美元下分别是现有的两种缩放；计数取整；`unit_kind = 'unknown'` 时抛错（调用方据此回落到旧路径）。

**验收**：固定验收命令。

- [ ] 8.1 Codex：写测试，确认失败
- [ ] 8.2 Codex：实现
- [ ] 8.3 提交

### 任务 9：公司页指标说明

**文件**：`catalogFor` 现在唯一的调用点是公司页的公式抽屉组件 `src/components/company/FormulaDrawer.tsx`。做法是由渲染公司页的服务端入口取出文字目录并作为属性传给该组件，组件收到时用它、没收到时照旧调用 `catalogFor`；新建 `src/lib/ontology/catalogue/metric-text.ts`；新建 `src/lib/ontology/catalogue/parity.integration.test.ts`。`src/lib/company/metric-catalog.ts` 本身不改。

**开工前先核对**：要改的文件不在哈希闸门清单里；传属性不改变任何公开接口的响应形状。组件的视觉和文案不变，所以不需要设计画布；若实施中发现需要改动界面，停下并报告。

**接口**：`metricTextFromCatalogue(catalogue, formulaVersion) → Record<string, MetricCatalogEntry> | null`，返回值的形状与 `catalogFor()` 相同。服务端入口：开关为 `catalogue` 且 `loadCatalogue` 和本函数都非空时把结果传给组件，否则不传。

**测试用例**（一致性）：对公式版本 `facts-derive/1.0`，新旧两条路径返回的对象深度相等——19 个度量、两个市场、中英文名称与说明、单位类别、输入概念列表（含顺序）、口径代码。另：未知公式版本两边都返回空；目录读取失败时回落到旧路径；开关为 `legacy` 时不查库。

**验收**：固定验收命令加 `test:db`。

- [ ] 9.1 Codex：写一致性测试，确认失败
- [ ] 9.2 Codex：实现
- [ ] 9.3 指挥会话跑 `test:db`
- [ ] 9.4 提交

### 任务 10：行业页指标格式

**文件**：`formatMetricValue` 现在的调用点在 `src/components/industries/` 下的四个模型文件里（`heatmap-model.ts`、`series-model.ts`、`source-drawer-adapter.ts`、`cell-text.ts`）。做法是在行业页的服务端读取层（`src/lib/industry/read.ts` 的使用方）把每个度量的格式随数据一起下发，模型文件在收到格式时用它、没收到时照旧调用 `formatMetricValue`；扩展 `parity.integration.test.ts`。`src/lib/industry/display.ts` 的现有导出不改，`src/lib/industry/types.ts` 不碰。

**开工前先核对**：要改的文件不在哈希闸门清单里（`src/lib/industry/types.ts`、`judgment-input.ts` 在清单里，下发格式所需的类型放在 `src/lib/ontology/catalogue/` 下）。若随数据下发格式要改变公开接口的响应形状，本入口本期不切换（规格的非目标：不改公开接口的行为），在 PR 描述里说明并把它列入"其余读取点"的后续期。

**测试用例**（一致性）：对 `industry` 的 8 个度量，各取一组样例值（零、正、负、很大、很小、多位小数），在人民币和美元、中文和英文下，新路径的格式化结果与 `formatMetricValue` 逐字符相同。任何一个度量推不出相同格式时：该度量保留旧路径，测试里把它列入一个显式的例外清单并附原因，PR 描述里写明；不为它往库里加界面字段。

**验收**：固定验收命令加 `test:db`。

- [ ] 10.1 Codex：写一致性测试，确认失败
- [ ] 10.2 Codex：实现
- [ ] 10.3 指挥会话跑 `test:db`
- [ ] 10.4 提交

### 任务 11：事实接口的概念校验与名称

**文件**：修改 `src/app/api/facts/[ticker]/route.ts` 里校验 `concepts` 参数的那一处（现在用 `src/lib/facts/concepts.ts` 导出的 `isConceptId` 和 `MAX_READ_CONCEPTS`，继续导入，不改那个文件）；扩展 `parity.integration.test.ts`。

**开工前先核对**：该路由文件不在哈希闸门清单里（清单里 `src/lib/facts` 下的是 `types.ts`、`classify.ts`、`derive.ts`、`json-numbers.ts` 和配置哈希的三个文件）。

**做法**：开关为 `catalogue` 且 `loadCatalogue` 返回非空时，合法概念集合和数量上限取自 `concepts` 表；否则（开关为 `legacy`，或返回 `null`）取自代码常量并调用 `reportFallback`（仅在开关为 `catalogue` 而回落时）。响应的形状不变。接口若在响应里带概念名称，名称取自目录；不带则不加。

这是公开接口的热路径：缓存命中时本改动不增加任何库读取；开关为 `legacy` 时完全不触碰目录读取代码。

**回落不得放宽校验**：回落后用的就是旧路径的常量，校验结果与旧路径逐项相同。

**测试用例**（一致性）：35 个概念代码逐个请求，两条路径的校验结果相同；一个非法代码、一个空串、超过上限数量的列表，两条路径返回相同的状态码和错误体。回落：模拟目录读取抛错、超时、读到空表三种情形，对上述同一批输入，响应的状态码和响应体与 `legacy` 路径逐字节相同，并且 `reportFallback` 被调用；非法代码在三种情形下都被拒绝。开关为 `legacy` 时断言目录读取函数没有被调用。

**验收**：固定验收命令加 `test:db`；对 diff 做保密关键词扫描。

- [ ] 11.1 Codex：写一致性测试，确认失败
- [ ] 11.2 Codex：实现
- [ ] 11.3 指挥会话跑 `test:db`
- [ ] 11.4 提交，推送，开 PR 4。PR 描述写明开关默认 `legacy`、三组一致性测试的覆盖、任何例外清单、回落的告警在挂接 PR 之前只有日志、打开开关排在挂接 PR 之后且须 owner 同意
- [ ] 11.5 等 owner 同意后合并

---

## PR 5：同义关系登记

### 任务 12：经确认的关系

**前置**：owner 或他指定的人逐行确认了规格附录 A（可以改、可以删、可以补依据）。没有确认就没有这个 PR。

**文件**：新建 `supabase/migrations/20261229120000_measure_relations_seed.sql`；修改 `src/lib/ontology/catalogue/measures.integration.test.ts`、`supabase/migrations.lock.json`、`docs/runbooks/concept-catalogue.md`。

**内容**：只把确认过的行写入 `measure_relations`。每行的 `reviewed_by` 是确认者，`reviewed_on` 是确认日期，`evidence` 写明对照的代码位置或来源文档。附录 A 里标为"待核对""不登记""推测"而未被确认的行不写。附录里的 `market.*` 名称按规格 §6.4 换成实际的度量代码。

**测试用例**：迁移后的行集合等于确认清单；每行的两端都存在；没有任何一端属于 `scoring` 或 `broker_report` 命名空间的行（范围决定）；把"迁移后为空"的旧断言改为"等于确认清单"。

**验收**：固定验收命令加 `test:db`、`test:migrations`。

- [ ] 12.1 指挥会话把确认清单整理成表，交 Codex
- [ ] 12.2 Codex：写迁移、回退 SQL、测试
- [ ] 12.3 指挥会话跑 `test:db`、`test:migrations`
- [ ] 12.4 提交，推送，开 PR 5；等 owner 同意后合并

---

## 挂接 PR：接到数据质量汇总任务

### 任务 13：挂接与数据集登记

**前置**：PR 3、PR 4 已合并；**产品指挥会话同意**本任务的改动范围。这两个文件由产品线（评测与数据质量）维护，本体线不单方面改。没有同意就不开这个 PR，两个开关也就保持关闭。

**文件**：修改 `src/app/api/cron/dq-digest/route.ts` 及其测试、`src/lib/dq/datasets.ts`；新建 `src/lib/ontology/catalogue/dq-wiring.ts`、`dq-wiring.test.ts`。

**开工前先核对**：这两个现有文件都不在哈希闸门清单里（对照 `macro-regime.v2.test.ts` 的闭包清单）。若有文件在内，停下并报告，不改它。

**内容**：

- `datasets.ts`：按该文件现有的登记方式加两个数据集 `concept_catalogue.drift`、`concept_catalogue.read`，名字取自 `drift.ts`、`read.ts` 的常量。两者的检查频率：前者每日，后者是事件型（只有回落时才有记录，没有记录不算过期）。
- `dq-wiring.ts`：用现有的新鲜度写入函数实现 `runCatalogueDrift` 和 `reportFallback` 需要的注入依赖。
- 汇总任务的路由在现有工作完成之后调用一次 `runCatalogueDrift`，把返回值放进响应体的一个新字段；路由自身的成功与否不受它影响。
- 三个读取入口把 `reportFallback` 的空实现换成 `dq-wiring.ts` 的真实实现。

**测试用例**：

1. 路由测试：两个开关都关闭时，响应体的新字段为 `ran: false`，其余字段与改动前逐字段相同；新鲜度表没有新增行。
2. 开关 `daily`：路由调用一次入口；结果写进 `concept_catalogue.drift`；其他数据集的行不变。
3. 入口抛错或数据库函数失败：路由仍然成功返回，原有字段不变。
4. 回落一次：`concept_catalogue.read` 记一次失败尝试；没有回落时该数据集没有行，数据质量页不把它显示为过期。
5. 数据质量的数据集清单里两个新名字与常量相同。

**验收**：固定验收命令加 `test:db`。

- [ ] 13.1 指挥会话把本任务的改动范围发给产品指挥会话，取得同意
- [ ] 13.2 Codex：写测试，确认失败
- [ ] 13.3 Codex：实现
- [ ] 13.4 指挥会话跑 `test:db`
- [ ] 13.5 提交，推送，开挂接 PR；等 owner 同意后合并
- [ ] 13.6 打开 `CONCEPT_CATALOGUE_DRIFT`、`CONCEPT_CATALOGUE_READ` 各自另行征得 owner 同意

---

## 3. 规格 §15 未核实项的去向

| 未核实项 | 在哪个任务处理 |
|---|---|
| 银行控股公司类别的完整适用条件 | 任务 1 开工前 |
| 附录 A 标为"推测"的各行 | 任务 12 的前置（owner 确认）；确认不了的不登记 |
| 供应商营收、净资产、行业指数市值的口径 | 任务 4 里如实标 `unknown`；需要供应商字段说明的由 owner 决定是否去查，本计划不替 owner 联系供应商 |
| 两张待退役表在生产库的行数 | 不在本计划内；owner 决定是否删除时再查 |
| 生产库里是否已有目录外的取值 | PR 3 上线后首次对账 |
| 大表扫描耗时 | 任务 6 的测量 |
| 现有的新鲜度写入是否要求数据集先登记、事件型数据集怎么登记 | 任务 13 开工前读 `src/lib/dq/datasets.ts` 和 `freshness.ts` |
| `source_audience` 是否已在生产库 | PR 3 上线前由执行会话只读确认 |
| 行业页格式能否由口径推出 | 任务 10 的一致性测试 |

## 4. 规格条目与任务的对应

| 规格 | 任务 |
|---|---|
| §5.2 `concepts` | 1、2 |
| §5.3 `concept_mappings`、适用条件、推算标记 | 1、2 |
| §6.1–§6.4 度量、输入、绑定 | 4、5 |
| §6.5 `measure_relations` | 5（表）、12（行） |
| §5.4 取值集合的约束 | 1、2、4、5 |
| §7 对账 | 6、7；挂接在 13 |
| §8.1 三方一致性 | 1、2 |
| §8.2 两份对应文件 | 2、5 |
| §8.3 本地行的过渡 | 2 |
| §8.4 手写类型 | 1、4 |
| §9 数据权利 | 2、5（权限与可见性测试） |
| §10 哈希闸门 | §0 的约定；每个任务的闸门测试 |
| §11 读取切换、缓存、回落与告警 | 8–11；告警接入在 13 |
| §12 分批与 owner 步骤 | 每个 PR 的最后一步 |
| §14 需要来源仓库做的事 | 不在本计划内，§2.4 |
| §17 回滚 | 3、5、6、12（回退 SQL 与演练） |
| §18 测试与验收 | 各任务的测试用例 |
